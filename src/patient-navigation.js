import {escape as e,icon} from './icons.js';
import {recordedAssessmentKeys} from './assessment-history.js';
export const orderedVisits=patient=>[...patient.visits].sort((a,b)=>a.sequence-b.sequence);
export const visitLabel=visit=>visit.sequence+'회차 · '+visit.date;

export function servicePlanPath(patient,visitId,{print=false}={}){
 const visit=patient.visits.find(item=>item.id===visitId);
 return `/patients/${patient.id}/service-plan${print?'/print':''}${visit?'?visit='+encodeURIComponent(visit.id):''}`;
}

export function patientNavigation(patient,{visitId,assessmentKey='basic',active='assessments',temporary=false}={}){
 const visit=patient.visits.find(x=>x.id===visitId)||orderedVisits(patient).at(-1),base=`/patients/${patient.id}`;
 const links=[['assessments','balance','평가하기',base+(visit?`/visits/${visit.id}/assessments/${assessmentKey}`:'')],...(!temporary?[['plan','sheet','서비스 제공 계획서',servicePlanPath(patient,visitId)],['charting','activity','운동기록지',base+(visit?`/visits/${visit.id}/charting`:'')]]:[])];
 return `<nav class="patient-navigation" aria-label="대상자 관리 분야">${links.map(([key,symbol,label,path])=>`<a class="patient-area ${active===key?'active':''}" data-patient-area="${key}" href="#${path}" aria-current="${active===key?'page':'false'}">${icon(symbol)}<span>${e(label)}</span></a>`).join('')}</nav>`;
}

export function editVisitButton(visit){
 return `<button type="button" class="button secondary compact" data-edit-visit="${e(visit.id)}" aria-label="${e(visit.sequence)}회차 · 날짜 수정">회차 · 날짜 수정</button>`;
}

export function visitSelect(patient,visitId,id,{assessedOnly=false}={}){
 const visits=orderedVisits(patient).reverse().filter(visit=>!assessedOnly||recordedAssessmentKeys(visit).length);
 const current=patient.visits.find(visit=>visit.id===visitId);
 const draft=current&&!visits.includes(current)?`<option selected disabled>평가 작성 중 · ${e(visitLabel(current))}</option>`:'';
 return `<label for="${id}">회차 선택<select id="${id}">${draft}${visits.map(visit=>`<option value="${e(visit.id)}" ${visit.id===visitId?'selected':''}>${e(visitLabel(visit))}</option>`).join('')}</select></label>`;
}

export function patientPrintActions({temporary=false}={}){
 return `<section class="patient-print-actions" aria-label="결과 인쇄 · PDF"><h2>${icon('print')} 결과 인쇄 · PDF</h2><div class="patient-print-buttons">
  <button type="button" class="button secondary compact" data-batch-print="assessment">평가 결과 일괄 인쇄</button>
  ${temporary?'':'<button type="button" class="button secondary compact" data-batch-print="exercise">운동기록지 회차 일괄 인쇄</button>'}
 </div></section>`;
}
