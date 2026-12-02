import {getAssessment,summarize} from './data.js';
import {formFor} from './records.js';
import {recordedAssessmentKeys} from './assessment-history.js';
import {workflowProgress} from './assessment-workflow.js';
import {assessmentPrintSheet,bindAssessmentPrintSheet} from './assessment-result.js';
import {chartPrintSheet} from './charting/ui.js';
import {printWhenReady} from './one-page.js';
import {escape as e,icon} from './icons.js';

const captions={exercise:'운동기록지 회차 일괄 인쇄',assessment:'평가 결과 일괄 인쇄'};

function choicesFor(patient,kind,visitId=''){
 return [...patient.visits].sort((a,b)=>a.sequence-b.sequence).flatMap(visit=>{
  if(kind==='exercise')return [{visit,items:[{
   id:visit.id,label:visit.chart?'운동기록지':'운동기록지 · 입력 기록 없음',
  }]}];
  if(visitId&&visit.id!==visitId)return [];
  const items=recordedAssessmentKeys(visit).map(key=>({
   id:visit.id+'/'+key,key,label:getAssessment(key,formFor(visit,key).mobility).title,
  }));
  return items.length?[{visit,items}]:[];
 });
}

export function openBatchPrintPicker({patient,kind,visitId,modal,active,openPreview}){
 const groups=choicesFor(patient,kind,visitId);
 const exercise=kind==='exercise';
 const visitTitle=visit=>e(visit.sequence)+'회차 · '+e(visit.date);
 const input=(item,label,checked)=>`<label class="batch-print-option"><input type="checkbox" name="record" value="${e(item.id)}" ${checked?'checked':''}><span>${label}</span></label>`;
 const groupsHtml=groups.map(({visit,items})=>exercise
  ?input(items[0],`<strong>${visitTitle(visit)}</strong><small>${e(items[0].label)}</small>`,visit.id===visitId)
  :`<fieldset><legend>${visitTitle(visit)}</legend>${items.map(item=>input(item,e(item.label),true)).join('')}</fieldset>`).join('');
 modal(`<h2>${captions[kind]}</h2><p>${e(patient.identity.name)}</p>${groups.length?`<form id="batch-print-form">
  <div class="batch-print-picker"><label class="batch-print-option"><input type="checkbox" data-batch-all><strong>전체 선택</strong></label>
  <div class="batch-print-options">${groupsHtml}</div></div>
  <div class="dialog-actions"><span data-batch-count aria-live="polite"></span><button type="button" class="button secondary" data-close>취소</button><button type="submit" class="button primary">${icon('print')} 인쇄 미리보기</button></div>
 </form>`:`<p>${exercise?'선택할 회차가 없습니다.':'입력된 평가 결과가 없습니다.'}</p><div class="dialog-actions"><button type="button" class="button secondary" data-close>닫기</button></div>`}`);
 const form=document.querySelector('#batch-print-form');
 if(!form)return;
 const records=[...form.querySelectorAll('[name=record]')];
 const all=form.querySelector('[data-batch-all]');
 const updateCount=()=>{
  const count=records.filter(input=>input.checked).length;
  all.checked=count===records.length;
  all.indeterminate=count>0&&count<records.length;
  form.querySelector('[data-batch-count]').textContent=count+'개 선택';
  form.querySelector('[type=submit]').disabled=count===0;
 };
 form.onchange=event=>{
  if(event.target===all)records.forEach(input=>input.checked=all.checked);
  updateCount();
 };
 form.onsubmit=event=>{
  event.preventDefault();
  const ids=records.filter(input=>input.checked).map(input=>input.value);
  if(ids.length&&active())openPreview(ids);
 };
 updateCount();
}

export function renderBatchPrint({root,patient,batch,modal}){
 const patientHash='#/patients/'+patient.id;
 const returnHash=typeof batch.returnHash==='string'&&
  (batch.returnHash===patientHash||batch.returnHash.startsWith(patientHash+'/'))?batch.returnHash:patientHash;
 const selected=new Set(batch.ids);
 const sheets=choicesFor(patient,batch.kind,batch.visitId).flatMap(({visit,items})=>items.flatMap(item=>{
  if(!selected.has(item.id))return [];
  if(batch.kind==='exercise')return [{markup:chartPrintSheet(patient,visit,'print-service')}];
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
  ${sheets.length?'<p class="capture-note">인쇄 창에서 프린터 또는 PDF로 저장을 선택하세요.</p>':'<p class="empty-state">선택한 기록을 찾을 수 없습니다.</p>'}
  ${sheets.map(sheet=>`<div class="batch-print-item">${sheet.markup}</div>`).join('')}
 </main>`;
 const items=[...root.querySelectorAll('.batch-print-item')];
 const drawings=sheets.flatMap(({assessment,form},index)=>assessment?bindAssessmentPrintSheet(items[index],assessment,form,modal):[]);
 const button=root.querySelector('#batch-print-now');
 button.onclick=()=>printWhenReady(root,button,drawings);
}
