import {printFormatPicker} from './masan-access.js';
import {getAssessment,summarize} from './data.js';
import {formFor} from './records.js';
import {recordedAssessmentKeys} from './assessment-history.js';
import {workflowProgress} from './assessment-workflow.js';
import {assessmentPrintSheet,bindAssessmentPrintSheet} from './assessment-result.js';
import {renderAssessmentComparison} from './assessment-comparison.js';
import {chartPrintSheet} from './charting/ui.js';
import {chartFor,chartReviewLabel,chartReviewStatus} from './charting/engine.js';
import {orderedVisits,visitLabel} from './patient-navigation.js';
import {printWhenReady} from './one-page.js';
import {escape as e,icon} from './icons.js';

const captions={exercise:'운동기록지 회차 일괄 인쇄',assessment:'평가 결과 일괄 인쇄'};

function choicesFor(patient,kind){
 return orderedVisits(patient).flatMap(visit=>{
  if(kind==='exercise')return [{visit,items:[{id:visit.id}]}];
  const items=recordedAssessmentKeys(visit).map(key=>({
   id:visit.id+'/'+key,key,label:getAssessment(key,formFor(visit,key).mobility).title,
  }));
  return items.length?[{visit,items}]:[];
 });
}

export function openBatchPrintPicker({patient,kind,visitId,modal,active,openPreview,openComparison}){
 const groups=choicesFor(patient,kind);
 const exercise=kind==='exercise';
 const currentVisit=patient.visits.find(visit=>visit.id===visitId);
 const changeScope=!exercise&&currentVisit&&groups.some(({visit})=>visit.id!==visitId);
 const choices=new Map();
 const comparison=exercise?'':`<div class="batch-print-comparison"><div><strong>초기·종료 평가 비교</strong><p>두 회차의 측정 결과를 나란히 확인합니다.</p></div><button type="button" class="button secondary" data-open-comparison>비교 결과 확인 / 인쇄</button></div>`;
 modal(`<h2>${captions[kind]}</h2><p>${e(patient.identity.name)}${currentVisit?' · '+e(visitLabel(currentVisit)):''}</p>${comparison}
  <form id="batch-print-form">
   ${changeScope?`<fieldset class="batch-print-scope"><legend>인쇄할 회차 범위</legend>
    <label><input type="radio" name="scope" value="current" checked> 현재 회차</label>
    <label><input type="radio" name="scope" value="all"> 전체 회차</label>
   </fieldset>`:''}
   <div class="batch-print-picker"><label class="batch-print-option"><input type="checkbox" data-batch-all><strong>전체 선택</strong></label>
   <div class="batch-print-options"></div></div>
   <div class="dialog-actions"><span data-batch-count aria-live="polite"></span><button type="button" class="button secondary" data-close>닫기</button><button type="submit" class="button primary">${icon('print')} 인쇄 미리보기</button></div>
  </form>`);
 const form=document.querySelector('#batch-print-form');
 const comparisonButton=document.querySelector('[data-open-comparison]');
 if(comparisonButton)comparisonButton.onclick=()=>{if(active())openComparison();};
 const all=form.querySelector('[data-batch-all]');
 const records=()=>[...form.querySelectorAll('[name=record]:enabled')];
 const input=(item,label,checked,disabled=false)=>`<label class="batch-print-option"><input type="checkbox" name="record" value="${e(item.id)}" ${checked?'checked':''} ${disabled?'disabled':''}><span>${label}</span></label>`;
 const updateCount=()=>{
  const visible=records();
  const count=visible.filter(item=>item.checked).length;
  all.checked=count>0&&count===visible.length;
  all.indeterminate=count>0&&count<visible.length;
  all.closest('label').hidden=!visible.length;
  form.querySelector('[data-batch-count]').textContent=count+'개 선택';
  form.querySelector('[type=submit]').disabled=count===0;
 };
 const showOptions=()=>{
  const currentOnly=changeScope&&form.elements.scope.value==='current';
  const available=currentOnly?groups.filter(({visit})=>visit.id===visitId):groups;
  const markup=available.map(({visit,items})=>{
   if(exercise){
    const label=visit.chart?chartReviewLabel(chartReviewStatus(patient,visit,chartFor(visit))):'운동기록지 미작성';
    return input(items[0],`<strong>${e(visitLabel(visit))}</strong><small>${e(label)}</small>`,!!visit.chart&&visit.id===visitId,!visit.chart);
   }
   return `<fieldset><legend>${e(visitLabel(visit))}</legend>${items.map(item=>input(item,e(item.label),choices.get(item.id)??true)).join('')}</fieldset>`;
  }).join('');
  form.querySelector('.batch-print-options').innerHTML=markup||`<p>${exercise?'선택할 회차가 없습니다.':'선택한 범위에 입력된 평가 결과가 없습니다.'}</p>`;
  updateCount();
 };
 form.onchange=event=>{
  if(event.target.name==='scope'){showOptions();return;}
  if(event.target===all)records().forEach(item=>item.checked=all.checked);
  records().forEach(item=>choices.set(item.value,item.checked));
  updateCount();
 };
 form.onsubmit=event=>{
  event.preventDefault();
  const ids=records().filter(item=>item.checked).map(item=>item.value);
  if(ids.length&&active())openPreview(ids);
 };
 showOptions();
}

export function renderBatchPrint({root,patient,batch,modal,masan=false},useMasan=masan){
 const choose=masan&&batch.kind==='exercise';
 const patientHash='#/patients/'+patient.id;
 const returnHash=typeof batch.returnHash==='string'&&
  (batch.returnHash===patientHash||batch.returnHash.startsWith(patientHash+'/'))?batch.returnHash:patientHash;
 if(batch.kind==='assessment'&&batch.mode==='comparison'){
  renderAssessmentComparison({root,patient,returnHash,selection:batch.comparison,onSelection:comparison=>{
   history.replaceState({...history.state,ptcareBatch:{...batch,comparison}},'');
  }});
  return;
 }
 const selected=new Set(batch.ids);
 const sheets=choicesFor(patient,batch.kind).flatMap(({visit,items})=>items.flatMap(item=>{
  if(!selected.has(item.id))return [];
  if(batch.kind==='exercise')return visit.chart?[{markup:chartPrintSheet(patient,visit,'print-service',choose&&useMasan)}]:[];
  const form=formFor(visit,item.key);
  const assessment=getAssessment(item.key,form.mobility);
  const summary=workflowProgress(assessment,form,summarize(assessment,form.answers,form.fields));
  const markup=assessmentPrintSheet(assessment,form,summary,{patient,visit,key:item.key});
  return [{markup,assessment,form}];
 }));
 root.innerHTML=`<main class="result-page batch-print">
  <div class="result-toolbar batch-print-toolbar">
   <a class="button secondary" href="${e(returnHash)}">${icon('back')} 돌아가기</a>
   <span>${captions[batch.kind]} · ${sheets.length}개</span>
   <button class="button primary" id="batch-print-now" type="button" data-inline-action ${sheets.length?'':'disabled'}>${icon('print')} 인쇄 / PDF 저장</button>
  </div>
  ${choose?printFormatPicker(useMasan):''}
  ${sheets.length?'<p class="capture-note">인쇄 창에서 프린터 또는 PDF로 저장을 선택하세요.</p>':'<p class="empty-state">선택한 기록을 찾을 수 없습니다.</p>'}
  ${sheets.map(sheet=>`<div class="batch-print-item">${sheet.markup}</div>`).join('')}
 </main>`;
 const items=[...root.querySelectorAll('.batch-print-item')];
 const drawings=sheets.flatMap(({assessment,form},index)=>assessment?bindAssessmentPrintSheet(items[index],assessment,form,modal):[]);
 if(choose)root.querySelector('.print-format-choice').onchange=event=>renderBatchPrint({root,patient,batch,modal,masan},event.target.value==='masan');
 const button=root.querySelector('#batch-print-now');
 button.onclick=()=>printWhenReady(root,button,drawings);
}
