import {escape as e} from './icons.js';
import {parsePatientImport,patientImportMaxBytes} from './patient-import.js';

export function openPatientImport({account,modal,closeModal,active,save,onSaved}){
 modal(`<form id="patient-import-form">
  <h2>기록 가져오기</h2>
  <p class="helper">PTcare 가져오기 파일에서 대상자와 회차를 확인한 뒤 현재 계정에 저장하세요.</p>
  <label>가져오기 파일<input name="record" type="file" accept=".json,application/json" required></label>
  <div data-import-summary aria-live="polite"></div>
  <p class="dialog-error" data-import-status role="status"></p>
  <div class="dialog-actions"><button type="button" class="button secondary" data-close>취소</button>
  <button type="submit" class="button primary" disabled>이 계정에 등록</button></div>
 </form>`);
 const form=document.querySelector('#patient-import-form'),dialog=form.closest('dialog');
 const input=form.elements.record,summary=form.querySelector('[data-import-summary]');
 const status=form.querySelector('[data-import-status]'),submit=form.querySelector('[type=submit]');
 const cancel=form.querySelector('[data-close]');
 const stillOpen=()=>form.isConnected&&active();
 let prepared=null,selection=0,saving=false;
 input.onchange=async()=>{
  const generation=++selection,file=input.files?.[0];
  prepared=null;submit.disabled=true;summary.replaceChildren();status.textContent='';
  if(!file)return;
  try{
   if(file.size>patientImportMaxBytes)throw new Error('가져오기 파일이 허용 용량을 초과합니다.');
   const patient=parsePatientImport(await file.text(),account);
   if(generation!==selection||!stillOpen())return;
   prepared=patient;
   const charts=patient.visits.filter(visit=>visit.chart);
   const assessments=patient.visits.filter(visit=>Object.keys(visit.forms).length);
   const photoCount=charts.reduce((count,visit)=>count+visit.chart.serviceRecord.photos.length,0);
   summary.innerHTML=`<div class="instruction"><div>
    <strong>${e(patient.identity.name)} · ${e(patient.identity.birth)}</strong>
    <div>저장 계정 ${e(account)}</div>
    <div>${patient.visits.length}회차 · 평가 ${assessments.length}일 · 운동기록 ${charts.length}건 · 사진 ${photoCount}장 · 원문 내용 ${patient.sourceNotes.length}건</div>
   </div></div>`;
   submit.disabled=false;
  }catch(error){if(generation===selection&&stillOpen())status.textContent=error.message;}
 };
 dialog.addEventListener('cancel',event=>{if(saving)event.preventDefault();});
 form.onsubmit=async event=>{
  event.preventDefault();
  if(!prepared||saving||!stillOpen())return;
  saving=true;submit.disabled=input.disabled=cancel.disabled=true;
  status.textContent='대상자와 이용 한도를 확인하고 서버에 저장하는 중입니다…';
  try{
   const id=await save(prepared,stillOpen);
   if(!stillOpen())return;
   closeModal();onSaved(id);
  }catch(error){
   if(stillOpen())status.textContent=error.code==='P0001'||error instanceof Error
    ?error.message:'서버 저장을 확인하지 못했습니다. 연결 상태를 확인한 뒤 다시 시도해 주세요.';
  }finally{
   saving=false;
   if(stillOpen())submit.disabled=input.disabled=cancel.disabled=false;
  }
 };
}

export function patientSourceNotes(patient){
 if(!patient.sourceNotes?.length)return '';
 return `<section class="identity-card" aria-label="가져온 원문 내용">
  <h2>가져온 원문 내용</h2>
  ${patient.sourceNotes.map(note=>`<details><summary>${e(note.title)}</summary><p class="imported-record-text">${e(note.text)}</p></details>`).join('')}
 </section>`;
}
