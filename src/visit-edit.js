import {escape as e} from './icons.js';
import {visitLabel} from './patient-navigation.js';
import {validDate} from './charting/engine.js';
import {deriveServicePlan} from './service-plan.js';

const serviceDay=visit=>visit.chart?.serviceDate??visit.date;
const validDay=value=>validDate(value)&&value>='1900-01-01'&&value<='2100-12-31';
const occupied=(patient,id,sequence)=>patient.visits.find(v=>v.id!==id&&Number(v.sequence)===sequence);
const sameVisit=(a,b)=>a&&b&&a.id===b.id&&a.sequence===b.sequence&&a.date===b.date&&
 !!a.chart===!!b.chart&&serviceDay(a)===serviceDay(b);
const changed='회차 정보가 변경되었습니다. 창을 닫고 최신 기록을 다시 확인해 주세요.';

// Called inside RecordStore.update against the latest patient. Never move clinical data between IDs.
export function editVisit(patient,original,{sequence,date,serviceDate,swap},now=new Date().toISOString()){
 const visit=patient.visits.find(v=>v.id===original.id);
 if(!sameVisit(visit,original))throw new Error(changed);
 if(!Number.isSafeInteger(sequence)||sequence<1||sequence>100000)throw new Error('회차 번호는 1부터 100000 사이의 정수로 입력해 주세요.');
 if(!validDay(date))throw new Error('방문일을 확인해 주세요.');
 if(visit.chart&&serviceDate!==serviceDay(visit)&&!validDay(serviceDate))throw new Error('실제 서비스 날짜를 확인해 주세요.');
 const other=occupied(patient,visit.id,sequence);
 if(other&&!swap)throw new Error('이미 있는 회차입니다. 두 회차의 번호를 맞바꾸려면 확인란을 선택해 주세요.');
 if(swap&&!sameVisit(other,swap))throw new Error(changed);

 if(sequence===visit.sequence&&date===visit.date&&(!visit.chart||serviceDate===serviceDay(visit)))return;
 const relabeled=new Map();
 function update(row,number,day,actual){
  if(row.sequence!==number||row.date!==day)relabeled.set(row.id,row);
  Object.assign(row,{sequence:number,date:day,updatedAt:now});
  if(row.chart){
   // A generated note may contain the old number even when it had no reference assessment.
   Object.assign(row.chart,{serviceDate:actual,updatedAt:now,reviewed:null,draftSource:''});
  }
 }
 const previous=visit.sequence;
 update(visit,sequence,date,serviceDate);
 if(other)update(other,previous,other.date,serviceDay(other));
 if(sequence!==previous)patient.visits.sort((a,b)=>a.sequence-b.sequence);
 if(!relabeled.size)return;
 for(const row of patient.visits){
  const source=row.chart?.basicImport,origin=relabeled.get(source?.sourceVisitId);
  if(origin){
   row.chart.basicImport={...source,sourceSequence:origin.sequence,sourceDate:origin.date};
   row.chart.updatedAt=row.updatedAt=now;
  }
 }
 // Refresh only a plan using the edited assessment. Keep signed snapshots intact.
 if(patient.servicePlan?.current?.sources?.some(item=>item.sequence===previous||other&&item.sequence===sequence)){
  patient.servicePlan.current=deriveServicePlan(patient,now);
 }
}

export function openVisitEditor({patient,visit,modal,save}){
 const actual=serviceDay(visit);
 const limits='min="1900-01-01" max="2100-12-31"';
 modal(`<form id="edit-visit-form">
  <h2>회차 · 날짜 수정</h2>
  <p><strong>${e(patient.identity.name)} · ${e(visitLabel(visit))}</strong></p>
  <p class="helper">회차 번호와 방문일은 평가와 운동기록지에 함께 반영됩니다. 평가 완료일과 입력 내용은 유지됩니다.</p>
  <div class="dialog-fields">
   <label>회차 번호<input type="number" inputmode="numeric" name="sequence" min="1" max="100000" step="1" value="${e(visit.sequence)}" required></label>
   <div data-swap-row hidden><label class="visit-check"><input type="checkbox" name="swap"><span></span></label></div>
   <label>방문일<input type="date" name="date" value="${e(visit.date)}" ${limits} required></label>
   ${visit.chart?`<label class="visit-check"><input type="checkbox" name="linked" ${actual===visit.date?'checked':''}>운동기록지 서비스 날짜를 방문일과 맞추기</label>
   <div data-service-row><label>실제 서비스 날짜<input type="date" name="serviceDate" value="${e(actual)}" ${limits}></label></div>`:''}
  </div>
  <p class="helper" data-review-hint hidden>기존 경과기록 초안은 그대로 남습니다. 변경한 회차와 날짜를 반영하려면 초안을 다시 생성하고 검토해 주세요.</p>
  <p class="dialog-error" role="alert"></p>
  <div class="dialog-actions"><button class="button secondary" type="button" data-close>취소</button><button class="button primary" type="submit">저장</button></div>
 </form>`);
 const form=document.querySelector('#edit-visit-form');
 const {sequence,date,linked,serviceDate,swap}=form.elements;
 const error=form.querySelector('[role=alert]'),swapRow=form.querySelector('[data-swap-row]');
 const selectedServiceDay=()=>linked&&!linked.checked?serviceDate.value:date.value;
 let other;
 function refresh(){
  error.textContent='';
  const match=occupied(patient,visit.id,sequence.valueAsNumber);
  if(match!==other)swap.checked=false;
  other=match;
  swapRow.hidden=!other;
  form.querySelector('[data-review-hint]').hidden=!(visit.chart?.draft||other?.chart?.draft);
  if(other)swapRow.querySelector('span').textContent=`${visitLabel(other)} 기록이 있습니다. 기존 ${other.sequence}회차를 ${visit.sequence}회차로 바꾸고, 지금 수정하는 기록을 ${other.sequence}회차로 저장합니다.`;
  if(linked){
   form.querySelector('[data-service-row]').hidden=linked.checked;
   serviceDate.disabled=linked.checked;
   serviceDate.required=!linked.checked&&!!actual;
  }
  form.querySelector('[type=submit]').disabled=sequence.valueAsNumber===visit.sequence&&date.value===visit.date&&(!linked||selectedServiceDay()===actual);
 }
 form.oninput=refresh;
 refresh();
 form.onsubmit=event=>{
  event.preventDefault();
  try{
   save({sequence:sequence.valueAsNumber,date:date.value,serviceDate:selectedServiceDay(),swap:swap.checked?other:null});
  }catch(err){error.textContent=err.message;}
 };
}
