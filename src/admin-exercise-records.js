import {chartPrintSheet} from './charting/ui.js';
import {escape as e} from './icons.js';

const views=[
 ['print-service','운동기록지 보기'],
 ['print-program','운동 프로그램 · 계획'],
 ['print-note','경과기록 · 검토 이력'],
];
const reviewDate=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',dateStyle:'medium',timeStyle:'short'});

export function adminExerciseRecords(visit,patientIndex,visitIndex){
 return `<section class="admin-exercise-records" data-chart-patient="${patientIndex}" data-chart-visit="${visitIndex}">
  <h3>운동기록지 <span class="admin-read-only">읽기 전용</span></h3>
  ${visit.chart?views.map(([kind,label])=>`<details class="admin-chart-panel" data-chart-sheet="${kind}">
   <summary>${label}</summary><div class="admin-chart-sheet"></div>
  </details>`).join(''):'<p class="helper">이 회차에 저장된 운동기록지가 없습니다.</p>'}
 </section>`;
}

function reviewHistory(visit){
 const entries=Array.isArray(visit.chart.history)?visit.chart.history.filter(entry=>entry&&typeof entry==='object'):[];
 if(!entries.length)return '';
 return `<section class="admin-chart-history"><h4>저장된 검토 이력</h4>${entries.map(entry=>{
  const date=Date.parse(entry.at);
  return `<details><summary>${e(entry.serviceDate||'서비스 일자 미기록')} · ${e(entry.byName||'검토자 미기록')}${Number.isFinite(date)?' · '+e(reviewDate.format(date)):''}</summary>
   <p class="history-text">${e(entry.text||'저장된 문장이 없습니다.')}</p></details>`;
 }).join('')}</section>`;
}

export function mountAdminExerciseRecords(root,rows,formats={}){
 for(const section of root.querySelectorAll('.admin-exercise-records')){
  const {document:patient}=rows[Number(section.dataset.chartPatient)];
  const visit=patient.visits[Number(section.dataset.chartVisit)];
  for(const panel of section.querySelectorAll('[data-chart-sheet]')){
   panel.addEventListener('toggle',()=>{
    if(!panel.open||!panel.isConnected)return;
    const content=panel.querySelector('.admin-chart-sheet');
    if(content.hasChildNodes())return;
    const kind=panel.dataset.chartSheet;
    try{
     content.innerHTML=chartPrintSheet(patient,visit,kind,formats.masan)+(kind==='print-note'?reviewHistory(visit):'');
    }catch{
     content.textContent='이 회차의 기록지를 표시하지 못했습니다.';
    }
   });
  }
 }
}
