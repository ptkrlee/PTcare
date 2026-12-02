import {recordedAssessmentKeys} from './assessment-history.js';
import {assessmentOrder,getAssessment,summarize} from './data.js';
import {formFor} from './records.js';
import {workflowProgress} from './assessment-workflow.js';
import {computedMeasurements,measurementValueValid} from './extra-assessments.js';
import {clinicalRows,mmtGrades,masGrades} from './musculoskeletal.js';
import {bbsTimed,criterionState} from './timed-criteria.js';
import {spinalSurveySections} from './spinal-surveys.js';
import {safePhoto} from './charting/service-record.js';
import {escape as e,icon} from './icons.js';
import {printWhenReady} from './one-page.js';
import {orderedVisits,visitLabel} from './patient-navigation.js';
import {chosenComparisonRows,comparisonOutputTree,renderComparisonOutputTree} from './comparison-output-selection.js';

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

const item=(id,label,value)=>({id,label,value});

function clinicalResults(assessment,fields){
 const groups=new Map();
 const key=assessment.clinicalKey;
 const grades=key==='mmt'?mmtGrades:key==='tone'?masGrades:[];
 const specs=new Map(assessment.fields.map(field=>[field.id,field]));
 for(const {group,move,id,sides} of clinicalRows(key)){
  const entries=sides.flatMap(side=>{
   const sideId=id+'-'+side,raw=fields[sideId];
   if(!hasReading(raw))return [];
   const angleId=sideId+'-degrees',degrees=fields[angleId];
   const validAngle=key==='rom'&&raw==='Limited'&&hasReading(degrees)&&measurementValueValid(specs.get(angleId),degrees);
   const value=raw==='Limited'?(validAngle?degrees+'°':'제한'):raw;
   const rawMethod=key==='rom'?String(fields[sideId+'-method']||''):'';
   const mode=rawMethod.match(/\b[AP]ROM\b/i)?.[0].toUpperCase();
   const method=mode||rawMethod;
   const rank=grades.indexOf(String(raw));
   const rom=key==='rom'?{status:raw,mode,degrees:validAngle?Number(degrees):undefined}:undefined;
   return [{id:sideId,label:{left:'좌',right:'우',center:''}[side],value,method,rank,rom,direction:key==='mmt'?1:-1}];
  });
  if(!entries.length)continue;
  if(!groups.has(group.id))groups.set(group.id,{id:group.id,label:group.label.split(' (')[0],values:[]});
  groups.get(group.id).values.push({id,label:move.label.split(' (')[0],entries});
 }
 const observation=fields['tone-rest'];
 if(key==='tone'&&hasReading(observation))groups.set('observation',{id:'observation',label:'전반적인 근긴장도',values:[item('tone-rest','안정 시',observation)]});
 return [...groups.values()];
}

const compactFields={
 tug:new Set(['tug-original','tug-cognitive','tug-manual','tug-distance','tug-pace','tug-assistance','tug-aid','tug-nmd-2','tug-nmd-3']),
 sts:new Set(['sts-count','sts-arms','sts-single-right','sts-single-left','sts-five-time','sts-five-endpoint','sts-minute-count']),
};
const setupFields=new Set(['tug-distance','tug-pace','tug-assistance','tug-aid','sppb-distance','sts-arms','sts-five-endpoint','asm-method']);
const compactLabels={
 'basic-surgery':'입원·수술 경험','basic-surgery-details':'입원·수술 상세','basic-surgery-period':'수술 시기',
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

function metric(id,label,number,{max,unit='점',note='',eligible=true,basis=''}={}){
 return {id,label,number,max,unit,note,eligible,basis,value:number+(max===undefined?'':'/'+max)+unit};
}

function spinalResults(fields,readings,form){
 const values=[],highlights=[];
 const computed=computedMeasurements('spinal-asymmetry',fields);
 const [,ndi,rmdq]=spinalSurveySections;
 const neck=ndi.fields.map(field=>({id:field.id,label:field.label.replace(/^NDI · /,''),score:field.options.indexOf(fields[field.id])}))
  .filter(({score})=>score>=0);
 if(neck.length){
  const total=neck.reduce((sum,{score})=>sum+score,0),complete=neck.length===ndi.fields.length;
  highlights.push(metric('ndi','NDI',total,{max:50,eligible:complete,note:complete?'':'부분 '+neck.length+'/10문항'}));
  values.push(...neck.filter(x=>x.score>0).map(x=>item(x.id,'NDI · '+x.label,x.score+'점')));
 }
 const back=computed.find(row=>row.key==='rmdq');
 const checked=fields[rmdq.fields[0].id];
 if(back)highlights.push(metric('rmdq','RMDQ',back.numeric,{max:24}));
 else if(Array.isArray(checked)&&checked.length)values.push(item('rmdq','RMDQ',checked.length+'문항 선택 (확인 전)'));

 const results=new Map(readings.map(reading=>[reading.id,reading]));
 for(const [id,{label,value}] of results){
  if(id.endsWith('-direction')&&results.has(id.slice(0,-10)))continue;
  const direction=results.get(id+'-direction')?.value;
  const entry=item(id,label,[direction,value].filter(Boolean).join(' '));
  if(id.startsWith('sca-pain-')&&value!=='입력 확인 필요'){
   entry.rank=Number(fields[id]);entry.direction=-1;entry.unit='점';
  }
  values.push(entry);
 }
 const cv=computed.find(row=>row.key==='cv');
 if(cv)values.push(item('cv',cv.label,cv.value));
 const photos=Object.values(form.measurementPhotos||{}).filter(photo=>safePhoto(photo?.data)).length;
 if(photos)values.push(item('photos','측정 사진',photos+'장'));
 return {values,highlights};
}

const headlineFields={
 basic:{
  'basic-falls':'낙상','basic-pain-rest':'NRS 안정','basic-pain-activity':'NRS 동작',
  'basic-pain-current':'NRS 현재','basic-before-pain':'NRS 운동 전','basic-pain-night':'NRS 야간',
 },
 tug:{'tug-original':'TUG'},
 'one-leg':{'ols-open-right':'OLS 눈 뜸 · 우','ols-open-left':'OLS 눈 뜸 · 좌','ols-closed-right':'OLS 눈 감음 · 우','ols-closed-left':'OLS 눈 감음 · 좌'},
 sts:{'sts-count':'STS 30초','sts-minute-count':'STS 1분','sts-five-time':'STS 5회'},
};
const protocolFields={
 'tug-original':['tug-distance','tug-pace','tug-aid','tug-assistance'],
 'sts-count':['sts-arms'],
 'sts-minute-count':['sts-minute-protocol'],
 'sts-five-time':['sts-five-endpoint','sts-five-arms'],
};
const protocol=(fields,ids)=>JSON.stringify(ids.map(id=>String(fields[id]??'')));
const scoreLabels={mbi:'K-MBI','moca-k':'MoCA-K','moca-k2':'K-MoCA',satisfaction:'만족도'};
function readingHighlights(assessment,fields,readings,key){
 const headlines=headlineFields[key];
 if(!headlines)return [];
 return Object.entries(headlines).flatMap(([id,label])=>{
  const reading=readings.find(entry=>entry.id===id);
  if(!reading)return [];
  const spec=assessment.fields.find(field=>field.id===id),raw=fields[id];
  if(spec.type!=='number'||!measurementValueValid(spec,raw)||reading.value==='입력 확인 필요'){
   return [item(id,label,reading.value)];
  }
  const options=spec.nrs?{max:10}:{unit:spec.unit};
  if(protocolFields[id])options.basis=protocol(fields,protocolFields[id]);
  if(key==='tug'){
   options.note=[fields['tug-distance']?fields['tug-distance']+'m':'',fields['tug-aid']].filter(Boolean).join(' · ');
  }
  return [metric(id,label,Number(raw),options)];
 });
}

function comparisonResults(visit,key){
 const form=formFor(visit,key),fields=form.fields||{},assessment=getAssessment(key,form.mobility);
 if(assessment.musculoskeletal)return clinicalResults(assessment,fields);
 const summary=workflowProgress(assessment,form,summarize(assessment,form.answers,fields));
 let values=[],highlights=[];
 if(key==='fac'){
  if(summary.answered)highlights.push(metric(key,'FAC',summary.total,{unit:'등급'}));
 }else if(assessment.max!==null&&summary.answered){
  const mobility=key==='mbi'?(form.mobility==='wheelchair'?'의자차 대체':'보행'):'';
  const partial=summary.complete?'':'부분 '+summary.answered+'/'+assessment.items.length+'문항';
  const multipleDays=(assessment.reference||key==='sppb')&&new Set(Object.values(form.answeredAt||{})).size>1;
  highlights.push(metric(key,scoreLabels[key]||assessment.code,summary.total,{
   max:assessment.max,eligible:summary.complete&&!multipleDays,
   basis:key==='moca-k'?String(summary.adjustment):'',
   note:[partial,mobility,multipleDays?'여러 날짜에 걸쳐 기록':''].filter(Boolean).join(' · '),
  }));
 }
 if(assessment.max===null||key==='sppb'){
  const readings=fieldResults(assessment,fields,key);
  if(key==='spinal-asymmetry')({values,highlights}=spinalResults(fields,readings,form));
  else if(readings.some(({id})=>!setupFields.has(id))){
   highlights.push(...readingHighlights(assessment,fields,readings,key));
   const headlineIds=new Set(highlights.map(({id})=>id));
   values.push(...readings.filter(({id})=>!headlineIds.has(id)));
   if(key==='grip'){
    for(const side of ['right','left']){
     const trials=readings.filter(row=>row.id.startsWith('grip-'+side+'-')&&row.value!=='입력 확인 필요');
     if(trials.length)highlights.push(metric('grip-'+side,'악력 '+(side==='right'?'우':'좌'),Math.max(...trials.map(({id})=>Number(fields[id]))),{unit:'kg',basis:protocol(fields,['grip-protocol'])}));
    }
   }
   if(key==='circumference'){
    const derived=computedMeasurements(key,fields).filter(row=>row.value!=='계산 전');
    values.unshift(...derived.map(row=>item(row.label,row.label,row.value)));
   }
  }
 }
 if(key==='sppb'&&!summary.complete){
  const saved=[];
  for(const entry of assessment.items){
   const score=form.answers?.[entry.id];
   if(Number.isInteger(score)&&score>=0&&score<=4&&!summary.selected.find(x=>x.item===entry)?.option){
    saved.push(score);
    values.push(item(entry.id,entry.title,score+'점 (이전 수기 채점)'));
   }
  }
  if(saved.length&&!summary.answered){
   highlights.push(metric(key,'SPPB',saved.reduce((sum,score)=>sum+score,0),{
    max:assessment.max,eligible:false,note:'이전 수기 '+saved.length+'/3문항',
   }));
  }
 }
 if(key==='bbs'){
  for(const entry of assessment.items){
   const rule=bbsTimed[entry.id];
   if(!rule)continue;
   for(const side of rule.bilateral?['right','left']:['']){
    const id=entry.id+'-seconds'+(side?'-'+side:''),raw=fields[id];
    if(hasReading(raw))values.push(item(id,entry.title+(side==='right'?' 우':side==='left'?' 좌':''),raw+'초'));
   }
  }
 }
 if(assessment.reference&&Object.values(form.drawings||{}).some(strokes=>Array.isArray(strokes)&&strokes.some(stroke=>stroke?.length))){
  values.push(item('drawings','그리기','기록 있음'));
 }
 if(!values.length&&!highlights.length&&assessment.reference){
  values=fieldResults(assessment,fields,key).filter(({id})=>!/(examiner|education)$/.test(id));
 }
 return values.length||highlights.length?[{id:key,values,highlights}]:[];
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
    subrows.get(entry.id)[side]={visit,...entry};
   }
  }
  const title=assessment.short+(assessment.short.includes(assessment.code)||['만족도','기초·NRS'].includes(assessment.code)?'':' · '+assessment.code);
  return [...subrows].map(([id,{label,initial,final,between}])=>({
   key,id,title,label,initial,final,between:!initial&&!final?between:null,
  }));
 });
}

function pairEntries(initial=[],final=[]){
 const pairs=new Map(initial.map(entry=>[entry.id,{label:entry.label,initial:entry}]));
 for(const entry of final){
  if(!pairs.has(entry.id))pairs.set(entry.id,{label:entry.label});
  pairs.get(entry.id).final=entry;
 }
 return [...pairs.values()];
}

const missing='<span class="comparison-empty">—</span>';
const column=(label,visit)=>label+'<small>'+e(visit?visitLabel(visit):'회차 미선택')+'</small>';
const scoreOrder=['basic','bbs','sppb','one-leg','fac','tug','sts','grip','mbi','sgds','spinal-asymmetry'];
const scoreRank=key=>scoreOrder.includes(key)?scoreOrder.indexOf(key):scoreOrder.length;
const lowerIsBetter=new Set(['sgds','ndi','rmdq','tug-original','basic-falls','sts-five-time']);
const higherIsBetter=new Set(['bbs','sppb','fac','mbi','moca-k','moca-k2','satisfaction','sts-count','sts-minute-count','grip-right','grip-left']);
const fallsRank={'없음':0,'1회':1,'2회 이상':2};

function favorableDirection(id){
 if(lowerIsBetter.has(id)||id.startsWith('basic-pain-')||id==='basic-before-pain')return -1;
 if(higherIsBetter.has(id)||id.startsWith('ols-'))return 1;
 return 0;
}

const deltaText=(change,unit)=>`${change>0?'+':'−'}${Math.abs(change)}${unit}`;
function triangleChange(change,{unit='',favorable=false,label=''}={}){
 const triangle=change>0?'▲':'▼';
 return `<strong class="comparison-change${favorable?' comparison-favorable':''}"${label?` aria-label="${e(label)}"`:''}>${triangle}${unit?' '+e(deltaText(change,unit)):''}</strong>`;
}

function detailChange(initial,final){
 if(initial.rom&&final.rom){
  const a=initial.rom,b=final.rom;
  if(!a.mode||a.mode!==b.mode||!['Full','Limited'].includes(a.status)||!['Full','Limited'].includes(b.status))return '';
  if(a.status!==b.status){
   const full=b.status==='Full';
   return triangleChange(full?1:-1,{favorable:full,label:full?'제한에서 전범위로 변화':'전범위에서 제한으로 변화'});
  }
  if(a.degrees===undefined||b.degrees===undefined)return '';
  const change=Number((b.degrees-a.degrees).toFixed(1));
  return change?triangleChange(change,{unit:'°',favorable:change>0,label:'가동범위 '+deltaText(change,'°')}):'';
 }
 if(!(initial.rank>=0&&final.rank>=0)||initial.rank===final.rank)return '';
 const change=final.rank-initial.rank;
 const subject=final.unit?'통증 점수':final.direction>0?'근력 등급':'수동 저항 등급';
 return triangleChange(change,{unit:final.unit,favorable:change*final.direction>0,label:subject+(change>0?' 상승':' 하락')});
}

function scoreChange(initial,final){
 if(!initial||!final)return missing;
 if(initial.eligible===false||final.eligible===false)return '<small>차이 산출 보류</small>';
 if(initial.max!==final.max||initial.basis!==final.basis)return '<small>조건 다름</small>';
 const direction=favorableDirection(final.id);
 if(initial.number===undefined||final.number===undefined){
  if(final.id!=='basic-falls'||initial.value===final.value)return missing;
  const favorable=fallsRank[final.value]<fallsRank[initial.value];
  return `<strong class="comparison-change comparison-fall-change${favorable?' comparison-favorable':''}">${favorable?'▼ 낙상 빈도 감소':'변경'}</strong>`;
 }
 const change=Number((final.number-initial.number).toFixed(2));
 if(!change)return '<span class="comparison-unchanged">0'+e(final.unit)+'</span>';
 const favorable=direction*change>0;
 return triangleChange(change,{unit:final.unit,favorable,label:favorable?'긍정 방향 변화 '+deltaText(change,final.unit):''});
}

function highlightTable(rows,initial,final){
 const highlights=rows.slice().sort((a,b)=>scoreRank(a.key)-scoreRank(b.key)).flatMap(row=>{
  if(row.between)return (row.between.highlights||[]).map(entry=>({label:entry.label,between:entry,visit:row.between.visit}));
  return pairEntries(row.initial?.highlights,row.final?.highlights);
 });
 if(!highlights.length)return '';
 const score=entry=>entry?'<strong class="comparison-score">'+e(entry.value)+'</strong>'+(entry.note?'<small>'+e(entry.note)+'</small>':''):missing;
 const label=row=>{
  const id=(row.initial||row.final||row.between).id,direction=favorableDirection(id);
  const guide=id==='basic-falls'?'적을수록 양호':['tug-original','sts-five-time'].includes(id)?'짧을수록 양호':id.startsWith('ols-')?'길수록 양호':direction>0?'높을수록 양호':direction<0?'낮을수록 양호':'';
  return e(row.label)+(guide?'<small class="comparison-direction">'+guide+'</small>':'');
 };
 return `<section class="comparison-summary" aria-label="총점 및 주요 측정값">
  <h2>총점 및 주요 측정값</h2>
  <table class="comparison-table comparison-score-table">
   <colgroup><col class="comparison-score-name"><col><col><col class="comparison-score-change"></colgroup>
   <thead><tr><th scope="col">평가 항목</th><th scope="col">${column('초기평가',initial)}</th><th scope="col">${column('종료평가',final)}</th><th scope="col">차이</th></tr></thead>
   <tbody>${highlights.map(row=>`<tr><th scope="row">${label(row)}</th>
    ${row.between?`<td colspan="3" class="comparison-interim">${score(row.between)} <small>중간 기록 · ${e(visitLabel(row.visit))}</small></td>`:`<td>${score(row.initial)}</td><td>${score(row.final)}</td><td>${scoreChange(row.initial,row.final)}</td>`}
   </tr>`).join('')}</tbody>
  </table>
  <p class="comparison-legend"><strong class="comparison-favorable">빨간 ▲·▼</strong>는 지표상 양호한 방향의 변화입니다. 차이 = 종료 − 초기. —는 기록 또는 비교 가능한 값이 없는 경우입니다.</p>
 </section>`;
}

function detailReadings(pairs,side){
 if(!pairs.length||!pairs.some(pair=>pair[side]))return missing;
 const changed=(initial,final)=>initial&&final&&(initial.value!==final.value||initial.method!==final.method);
 const entryValue=(pair)=>{
  const entry=pair[side];
  if(!entry)return missing;
  const different=side==='final'&&changed(pair.initial,pair.final);
  const marker=different?detailChange(pair.initial,pair.final):'';
  return `<span class="${different?'comparison-changed-value':''}">${e(entry.value)}${entry.method?' <small>'+e(entry.method)+'</small>':''}</span>${marker?' '+marker:''}`;
 };
 return `<ul class="comparison-readings">${pairs.map(pair=>{
  const {initial,final,label}=pair;
  const entries=pairEntries(initial?.entries,final?.entries);
  const reading=entries.length?entries.map(entry=>`<span class="comparison-side">${e(entry.label)} ${entryValue(entry)}</span>`).join(' / '):entryValue(pair);
  return `<li>${label?'<b>'+e(label)+'</b> ':''}${reading}</li>`;
 }).join('')}</ul>`;
}

function detailTable(rows,initial,final){
 const withDetails=rows.filter(({initial,final,between})=>initial?.values.length||final?.values.length||between?.values.length);
 if(!withDetails.length)return '';
 return `<section class="comparison-detail" aria-label="항목별 측정 기록">
  <h2>항목별 측정 기록</h2>
  <table class="comparison-table">
   <colgroup><col class="comparison-item-col"><col><col></colgroup>
   <thead><tr><th scope="col">평가 항목</th><th scope="col">${column('초기평가',initial)}</th><th scope="col">${column('종료평가',final)}</th></tr></thead>
   <tbody>${withDetails.map((row,index)=>{
    const first=withDetails[index-1]?.key!==row.key;
    const pairs=pairEntries(row.initial?.values,row.final?.values);
    return `<tr class="${first?'comparison-group-start':''}">
     <th scope="row">${first?e(row.title):''}${row.label?'<small>'+e(row.label)+'</small>':''}</th>
     ${row.between?`<td colspan="2" class="comparison-interim"><strong>중간 기록 · ${e(visitLabel(row.between.visit))}</strong>${detailReadings(pairEntries(row.between.values),'initial')}</td>`:`<td>${detailReadings(pairs,'initial')}</td><td>${detailReadings(pairs,'final')}</td>`}
    </tr>`;
   }).join('')}</tbody>
  </table>
  <p class="comparison-legend">밑줄은 달라진 종료 기록입니다. ROM은 같은 동작·측정 방식에서 ▲·▼로 표시합니다. AROM은 능동, PROM은 수동 가동범위입니다. —는 미기록입니다.</p>
 </section>`;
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
 const samePatient=previous?.dataset.comparisonPatient===patient.id;
 const goals=samePatient?[...previous.querySelectorAll(goalInputs)].map(input=>input.value):[];
 const excluded=new Set(samePatient?[...previous.querySelectorAll('[data-report-leaf]:not(:checked)')].map(input=>input.value):[]);
 const initialIndex=Math.max(0,visits.findIndex(visit=>visit.id===selection?.initialId));
 const options=(list,selectedId)=>list.map(visit=>`<option value="${e(visit.id)}" ${visit.id===selectedId?'selected':''}>${e(visitLabel(visit))}</option>`).join('');
 root.innerHTML=`<main class="result-page assessment-comparison">
  <div class="result-toolbar batch-print-toolbar">
   <a class="button secondary" href="${e(returnHash)}">${icon('back')} 돌아가기</a>
   <button class="button primary" type="button" data-comparison-print data-inline-action disabled>${icon('print')} 인쇄 / PDF 저장</button>
  </div>
  <p class="comparison-print-locked">출력할 항목을 선택한 뒤 치료사 검토를 완료해 주세요.</p>
  <article class="result-sheet comparison-sheet" data-comparison-patient="${e(patient.id)}">
   <header class="comparison-header"><span>PTcare</span><h1>초기·종료 평가 비교 결과</h1><p>${e(patient.identity.name)} · ${e(patient.identity.birth)}</p></header>
   ${visits.length?`<div class="comparison-controls comparison-selects">
    <label>초기평가 회차<select data-comparison-initial>${options(visits,visits[initialIndex].id)}</select></label>
    <label>종료평가 회차<select data-comparison-final></select></label>
   </div><section class="comparison-review comparison-controls" aria-label="출력 전 치료사 검토">
    <h2>출력 전 치료사 검토</h2>
    <details><summary>출력 항목 선택 <span data-report-count aria-live="polite"></span></summary><div data-report-checklist></div></details>
    <label class="comparison-review-confirm"><input type="checkbox" data-report-reviewed> <strong>선택한 결과를 검토했습니다</strong></label>
    <p class="comparison-review-status" data-report-status aria-live="polite"></p>
   </section><p class="comparison-review-mark" hidden>치료사 출력 검토 완료</p>
   <div data-comparison-results><div data-comparison-summary></div><div data-comparison-details></div>${goalTable()}<p data-report-empty class="empty-state" hidden>출력할 평가 항목을 선택해 주세요.</p></div>`:'<p class="empty-state">비교할 측정 기록이 없습니다.</p>'}
  </article>
 </main>`;
 if(!visits.length)return;
 const initialSelect=root.querySelector('[data-comparison-initial]');
 const finalSelect=root.querySelector('[data-comparison-final]');
 const summaryArea=root.querySelector('[data-comparison-summary]');
 const detailsArea=root.querySelector('[data-comparison-details]');
 const goalArea=root.querySelector('.comparison-goals');
 const checklist=root.querySelector('[data-report-checklist]');
 const reviewed=root.querySelector('[data-report-reviewed]');
 const button=root.querySelector('[data-comparison-print]');
 const page=root.querySelector('.assessment-comparison');
 const mark=root.querySelector('.comparison-review-mark');
 const status=root.querySelector('[data-report-status]');
 let rows=[],selectedCount=0;
 const reflectReview=()=>{
  const approved=reviewed.checked&&selectedCount>0;
  page.toggleAttribute('data-reviewed',approved);
  mark.hidden=!approved;
  status.textContent=approved?'검토 완료 · 인쇄 및 PDF 저장 가능':selectedCount?'검토 대기 · 출력할 결과를 확인하고 체크해 주세요.':'출력할 평가 항목을 선택해 주세요.';
  button.disabled=!approved;
 };
 const invalidateReview=()=>{reviewed.checked=false;reflectReview();};
 function renderChosen(initial,final){
  const chosen=chosenComparisonRows(rows,excluded);
  selectedCount=new Set(chosen.map(row=>row.key)).size;
  summaryArea.innerHTML=highlightTable(chosen,initial,final);
  detailsArea.innerHTML=detailTable(chosen,initial,final);
  (summaryArea.firstElementChild?summaryArea:detailsArea).after(goalArea);
  goalArea.hidden=excluded.has('goals');
  root.querySelector('[data-report-empty]').hidden=!!selectedCount;
  root.querySelector('[data-report-count]').textContent=`${selectedCount}개 평가 선택`;
  reviewed.disabled=!selectedCount;
  invalidateReview();
 }
 const updateFinal=(selectedId)=>{
  const remaining=visits.slice(initialSelect.selectedIndex+1);
  const target=remaining.find(visit=>visit.id===selectedId)||(selectedId===''?null:remaining.at(-1));
  finalSelect.innerHTML=`<option value="">회차 미선택</option>${options(remaining,target?.id)}`;
  finalSelect.disabled=!remaining.length;
 };
 const updateTable=()=>{
  const initial=visits[initialSelect.selectedIndex],finalIndex=visits.findIndex(visit=>visit.id===finalSelect.value);
  const final=visits[finalIndex],between=final?visits.slice(initialSelect.selectedIndex+1,finalIndex):[];
  rows=comparisonRows(initial,final,between);
  renderComparisonOutputTree(checklist,comparisonOutputTree(rows),excluded,()=>renderChosen(initial,final));
  renderChosen(initial,final);
  onSelection({initialId:initial.id,finalId:final?.id||''});
 };
 initialSelect.onchange=()=>{updateFinal(finalSelect.value);updateTable();};
 finalSelect.onchange=updateTable;
 updateFinal(selection?.finalId);
 updateTable();
 [...root.querySelectorAll(goalInputs)].forEach((input,index)=>{
  if(goals[index]!==undefined)input.value=goals[index];
  const updateGoal=()=>{input.nextElementSibling.textContent=input.value.trim()||'—';invalidateReview();};
  input.addEventListener('input',updateGoal);
  input.addEventListener('change',updateGoal);
  updateGoal();
 });
 reviewed.onchange=reflectReview;
 button.onclick=async()=>{await printWhenReady(root,button);reflectReview();};
}
