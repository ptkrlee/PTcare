import {recordedAssessmentKeys} from './assessment-history.js';
import {assessmentOrder,getAssessment,summarize} from './data.js';
import {formFor} from './records.js';
import {workflowProgress} from './assessment-workflow.js';
import {computedMeasurements,measurementValueValid} from './extra-assessments.js';
import {clinicalRows} from './musculoskeletal.js';
import {bbsTimed,criterionState} from './timed-criteria.js';
import {spinalSurveySections} from './spinal-surveys.js';
import {safePhoto} from './charting/service-record.js';
import {escape as e,icon} from './icons.js';
import {printWhenReady} from './one-page.js';
import {orderedVisits,visitLabel} from './patient-navigation.js';

const hasReading=value=>value!=null&&!['','skipped','미실시','미입력','미선택'].includes(value)&&
 (Array.isArray(value)?value.length>0:String(value).trim()!=='');

function reading(field,fields){
 const raw=fields[field.id],criterion=criterionState(field.id,fields);
 if(criterion.active&&!criterion.valid)return '입력 확인 필요';
 if(criterion.valid&&!hasReading(raw))return criterion.bandLabel;
 if(!hasReading(raw))return '';
 if(!measurementValueValid(field,raw))return '입력 확인 필요';
 return Array.isArray(raw)?raw.join(', '):String(raw)+(field.unit?' '+field.unit:'');
}

function clinicalResults(assessment,fields){
 const groups=new Map();
 const key=assessment.clinicalKey;
 for(const {group,move,id,sides} of clinicalRows(key)){
  const values=sides.flatMap(side=>{
   const sideId=id+'-'+side,raw=fields[sideId];
   if(!hasReading(raw))return [];
   const angle=raw==='Limited'&&hasReading(fields[sideId+'-degrees'])?' '+fields[sideId+'-degrees']+'°':'';
   const method=key==='rom'&&fields[sideId+'-method'];
   const label={left:'좌 ',right:'우 ',center:''}[side];
   return [label+raw+angle+(method?' · '+method:'')];
  });
  if(!values.length)continue;
  if(!groups.has(group.id))groups.set(group.id,{id:group.id,label:group.label.split(' (')[0],values:[]});
  groups.get(group.id).values.push(move.label.split(' (')[0]+' '+values.join(' / '));
 }
 const observation=fields['tone-rest'];
 if(key==='tone'&&hasReading(observation))groups.set('observation',{id:'observation',values:[observation]});
 return [...groups.values()];
}

const compactFields={
 tug:new Set(['tug-original','tug-cognitive','tug-manual','tug-distance','tug-pace','tug-assistance','tug-aid','tug-nmd-2','tug-nmd-3']),
 sts:new Set(['sts-count','sts-arms','sts-single-right','sts-single-left','sts-five-time','sts-five-endpoint','sts-minute-count']),
};
const setupFields=new Set(['tug-distance','tug-pace','tug-assistance','tug-aid','sppb-distance','sts-arms','sts-five-endpoint','asm-method']);
const compactLabels={
 'basic-falls':'낙상 (최근 3개월)','basic-before-pain':'운동 전 NRS','basic-pain-current':'현재 NRS',
 'basic-pain-activity':'동작 NRS','basic-pain-rest':'안정 NRS','basic-pain-night':'야간 NRS',
 'tug-original':'일반 과제','sppb-distance':'보행 거리','sts-five-time':'5회 일어서기','sts-count':'30초 일어서기',
 'ols-open-right':'눈 뜨고 우','ols-open-left':'눈 뜨고 좌','ols-closed-right':'눈 감고 우','ols-closed-left':'눈 감고 좌',
};

function fieldResults(assessment,fields,key){
 return (assessment.fields||[]).flatMap(field=>{
  const {id}=field;
  if(compactFields[key]&&!compactFields[key].has(id))return [];
  if(id==='basic-confirmations')return [];
  if(id==='basic-pain-night'&&!fields['basic-pain-patterns']?.includes('야간 통증'))return [];
  if(key==='spinal-asymmetry'&&!/^sca-(pain|cca|tca|fhp|cover-height|cover-weight)/.test(id))return [];
  if(key==='grip'||key==='circumference'||key==='sarcopenia'){
   if(field.type!=='number'&&!/^(body-finger-|asm-(method|clinical-suspicion|walk400-status))/.test(id))return [];
  }
  const value=reading(field,fields);
  return value?[{id,label:compactLabels[id]||field.label,value:field.nrs&&value!=='입력 확인 필요'?fields[id]+'/10':value}]:[];
 });
}

function spinalResults(fields,readings,form){
 const values=[];
 const computed=computedMeasurements('spinal-asymmetry',fields);
 const [,ndi,rmdq]=spinalSurveySections;
 const neck=ndi.fields.map(field=>({label:field.label.replace(/^NDI · /,''),score:field.options.indexOf(fields[field.id])}))
  .filter(({score})=>score>=0);
 if(neck.length){
  const total=computed.find(row=>row.key==='ndi')?.value||'부분 점수 '+neck.reduce((sum,x)=>sum+x.score,0)+'점 ('+neck.length+'/10 응답)';
  values.push('NDI '+total);
  values.push(...neck.filter(x=>x.score>0).map(x=>x.label+' '+x.score+'점'));
 }
 const back=computed.find(row=>row.key==='rmdq');
 const checked=fields[rmdq.fields[0].id];
 if(back)values.push('RMDQ '+back.value);
 else if(Array.isArray(checked)&&checked.length)values.push('RMDQ '+checked.length+'문항 선택 (확인 전)');

 const results=new Map(readings.map(({id,label,value})=>[id,{label,value}]));
 for(const [id,{label,value}] of results){
  if(id.endsWith('-direction')&&results.has(id.slice(0,-10)))continue;
  const direction=results.get(id+'-direction')?.value;
  values.push(label+' '+[direction,value].filter(Boolean).join(' '));
 }
 const cv=computed.find(row=>row.key==='cv');
 if(cv)values.push(cv.label+' '+cv.value);
 const photos=Object.values(form.measurementPhotos||{}).filter(photo=>safePhoto(photo?.data)).length;
 if(photos)values.push('측정 사진 '+photos+'장');
 return values;
}

function comparisonResults(visit,key){
 const form=formFor(visit,key),fields=form.fields||{},assessment=getAssessment(key,form.mobility);
 if(assessment.musculoskeletal)return clinicalResults(assessment,fields);
 const summary=workflowProgress(assessment,form,summarize(assessment,form.answers,fields));
 let values=[];
 if(key==='fac'){
  if(summary.answered)values.push(summary.total+'등급');
 }else if(assessment.max!==null&&summary.answered){
  const mobility=key==='mbi'?(form.mobility==='wheelchair'?' · 의자차 대체':' · 보행'):'';
  values.push(summary.total+'/'+assessment.max+'점'+mobility+(summary.complete?'':' · 부분 점수 ('+summary.answered+'/'+assessment.items.length+' 항목)'));
  if((assessment.reference||key==='sppb')&&new Set(Object.values(form.answeredAt||{})).size>1)values.push('여러 날짜에 걸쳐 기록');
 }
 if(assessment.max===null||key==='sppb'){
  const readings=fieldResults(assessment,fields,key);
  if(key==='spinal-asymmetry')values=spinalResults(fields,readings,form);
  else if(readings.some(({id})=>!setupFields.has(id))){
   values.push(...readings.map(({label,value})=>label+' '+value));
   if(['grip','circumference'].includes(key)){
    const derived=computedMeasurements(key,fields).filter(row=>!['미측정','계산 전'].includes(row.value)&&!row.label.startsWith('근감소증'));
    values.unshift(...derived.map(row=>row.label+' '+row.value));
   }
  }
 }
 if(key==='sppb'&&!summary.complete){
  for(const item of assessment.items){
   const score=form.answers?.[item.id];
   if(Number.isInteger(score)&&score>=0&&score<=4&&!summary.selected.find(x=>x.item===item)?.option){
    values.push(item.title+' '+score+'점 (이전 수기 채점)');
   }
  }
 }
 if(key==='bbs'){
  for(const item of assessment.items){
   const rule=bbsTimed[item.id];
   if(!rule)continue;
   for(const side of rule.bilateral?['right','left']:['']){
    const raw=fields[item.id+'-seconds'+(side?'-'+side:'')];
    if(hasReading(raw))values.push(item.title+(side==='right'?' 우':side==='left'?' 좌':'')+' '+raw+'초');
   }
  }
 }
 if(assessment.reference&&Object.values(form.drawings||{}).some(strokes=>Array.isArray(strokes)&&strokes.some(stroke=>stroke?.length))){
  values.push('그리기 기록 있음');
 }
 if(!values.length&&assessment.reference){
  values.push(...fieldResults(assessment,fields,key).filter(({id})=>!/(examiner|education)$/.test(id)).map(({label,value})=>label+' '+value));
 }
 return values.length?[{id:key,values}]:[];
}

function measuredVisits(patient){
 return orderedVisits(patient).flatMap(visit=>{
  const results=new Map(recordedAssessmentKeys(visit).flatMap(key=>{
   const entries=comparisonResults(visit,key);
   return entries.length?[[key,entries]]:[];
  }));
  return results.size?[{...visit,results}]:[];
 });
}

function comparisonRows(initial,final,between){
 return assessmentOrder.flatMap(key=>{
  const assessment=getAssessment(key);
  const subrows=new Map();
  for(const [visit,side] of [[initial,'initial'],[final,'final'],...between.map(visit=>[visit,'between'])]){
   for(const entry of visit?.results.get(key)||[]){
    if(!subrows.has(entry.id))subrows.set(entry.id,{label:entry.label});
    subrows.get(entry.id)[side]=side==='between'?{visit,values:entry.values}:entry.values;
   }
  }
  return [...subrows.values()].map(({label,initial,final,between},index)=>({
   title:assessment.short+(assessment.short.includes(assessment.code)||['만족도','기초·NRS'].includes(assessment.code)?'':' · '+assessment.code),
   label,initial,final,between:!initial&&!final?between:null,first:index===0,
  }));
 });
}

function comparisonTable(initial,final,between){
 const rows=comparisonRows(initial,final,between);
 const readings=values=>values?.length?values.map(value=>'<span>'+e(value)+'</span>').join(''):'<span class="comparison-empty">—</span>';
 const column=(label,visit)=>label+'<small>'+e(visit?visitLabel(visit):'회차 미선택')+'</small>';
 return `<table class="comparison-table">
  <colgroup><col class="comparison-item-col"><col><col></colgroup>
  <thead><tr><th scope="col">평가 항목</th><th scope="col">${column('초기평가',initial)}</th><th scope="col">${column('종료평가',final)}</th></tr></thead>
  <tbody>${rows.map(row=>`<tr class="${row.first?'comparison-group-start':''}">
   <th scope="row">${row.first?e(row.title):''}${row.label?'<small>'+e(row.label)+'</small>':''}</th>
   ${row.between?`<td colspan="2" class="comparison-interim"><strong>중간 기록 · ${e(visitLabel(row.between.visit))}</strong>${readings(row.between.values)}</td>`:`<td>${readings(row.initial)}</td><td>${readings(row.final)}</td>`}
  </tr>`).join('')}</tbody>
 </table><p class="comparison-legend">— 해당 회차에 측정 기록 없음 · 중간 기록은 두 회차 사이의 가장 최근 결과</p>`;
}

function goalTable(){
 const goals=['통증·관절','근력·균형·보행','일상생활·자신감'];
 return `<section class="comparison-goals"><h2>목표 달성 및 기능 변화</h2>
  <p class="comparison-controls">이 인쇄물에 넣을 기능 변화와 달성 여부를 입력할 수 있습니다.</p>
  <table class="comparison-table"><colgroup><col class="comparison-item-col"><col><col class="comparison-goal-status"></colgroup>
   <thead><tr><th scope="col">영역</th><th scope="col">기능 변화</th><th scope="col">달성 여부</th></tr></thead>
   <tbody>${goals.map(goal=>`<tr><th scope="row">${goal}</th>
    <td><textarea rows="2" maxlength="300" aria-label="${goal} 기능 변화"></textarea><span class="comparison-printed-goal">—</span></td>
    <td><select aria-label="${goal} 달성 여부"><option value="">미기록</option><option>달성</option><option>부분</option><option>미달</option></select><span class="comparison-printed-goal">—</span></td>
   </tr>`).join('')}</tbody>
  </table>
 </section>`;
}

export function renderAssessmentComparison({root,patient,returnHash,selection,onSelection}){
 const visits=measuredVisits(patient);
 const previous=root.querySelector('[data-comparison-patient]');
 const goalInputs='.comparison-goals textarea, .comparison-goals select';
 const goals=previous?.dataset.comparisonPatient===patient.id?[...previous.querySelectorAll(goalInputs)].map(input=>input.value):[];
 const initialIndex=Math.max(0,visits.findIndex(visit=>visit.id===selection?.initialId));
 const options=(list,selectedId)=>list.map(visit=>`<option value="${e(visit.id)}" ${visit.id===selectedId?'selected':''}>${e(visitLabel(visit))}</option>`).join('');
 root.innerHTML=`<main class="result-page assessment-comparison">
  <div class="result-toolbar batch-print-toolbar">
   <a class="button secondary" href="${e(returnHash)}">${icon('back')} 돌아가기</a>
   <button class="button primary" type="button" data-comparison-print data-inline-action ${visits.length?'':'disabled'}>${icon('print')} 인쇄 / PDF 저장</button>
  </div>
  <article class="result-sheet comparison-sheet" data-comparison-patient="${e(patient.id)}">
   <header class="comparison-header"><span>PTcare</span><h1>초기·종료 평가 비교 결과</h1><p>${e(patient.identity.name)} · ${e(patient.identity.birth)}</p></header>
   ${visits.length?`<div class="comparison-controls comparison-selects">
    <label>초기평가 회차<select data-comparison-initial>${options(visits,visits[initialIndex].id)}</select></label>
    <label>종료평가 회차<select data-comparison-final></select></label>
   </div><div data-comparison-results></div>${goalTable()}`:'<p class="empty-state">비교할 측정 기록이 없습니다.</p>'}
  </article>
 </main>`;
 if(!visits.length)return;
 const initialSelect=root.querySelector('[data-comparison-initial]');
 const finalSelect=root.querySelector('[data-comparison-final]');
 const updateFinal=(selectedId)=>{
  const remaining=visits.slice(initialSelect.selectedIndex+1);
  const target=remaining.find(visit=>visit.id===selectedId)||(selectedId===''?null:remaining.at(-1));
  finalSelect.innerHTML=`<option value="">회차 미선택</option>${options(remaining,target?.id)}`;
  finalSelect.disabled=!remaining.length;
 };
 const updateTable=()=>{
  const initial=visits[initialSelect.selectedIndex],finalIndex=visits.findIndex(visit=>visit.id===finalSelect.value);
  const final=visits[finalIndex],between=final?visits.slice(initialSelect.selectedIndex+1,finalIndex):[];
  root.querySelector('[data-comparison-results]').innerHTML=comparisonTable(initial,final,between);
  onSelection({initialId:initial.id,finalId:final?.id||''});
 };
 initialSelect.onchange=()=>{updateFinal(finalSelect.value);updateTable();};
 finalSelect.onchange=updateTable;
 updateFinal(selection?.finalId);
 updateTable();
 [...root.querySelectorAll(goalInputs)].forEach((input,index)=>{
  if(goals[index]!==undefined)input.value=goals[index];
  const updateGoal=()=>{input.nextElementSibling.textContent=input.value.trim()||'—';};
  input.addEventListener('input',updateGoal);
  input.addEventListener('change',updateGoal);
  updateGoal();
 });
 const button=root.querySelector('[data-comparison-print]');
 button.onclick=()=>printWhenReady(root,button);
}
