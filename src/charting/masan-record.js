import {escape as e} from '../icons.js';
import {exerciseById,performedNarrative,doseText,doseErrors,chartReviewStatus,chartReviewLabel} from './engine.js';
import {safePhoto,serviceFor} from './service-record.js';
import {conversations} from './masan-questions.js';

const clean=x=>String(x??'').trim();
const join=(items,separator='\n')=>items.map(clean).filter(Boolean).join(separator);
const areas=['상지','하지','기타'];
const keys=['upper','lower','other'];
const field=(name,label,value,rows=2)=>`<label class="chart-field">${label}<textarea rows="${rows}" maxlength="5000" data-masan="${name}">${e(value)}</textarea></label>`;
const text=x=>e(clean(x)||'—');
const pain=x=>x!==''&&x!=null&&Number.isInteger(Number(x))&&Number(x)>=0&&Number(x)<=10?`${x}/10`:'';

// Previously imported files keep these sections in their original note.
function imported(c){
 if(!c.serviceRecord?.sourceExercise||!c.draft?.startsWith('원문 '))return {};
 const parts=new Map(c.draft.split(/\r?\n\r?\n/).map(block=>{
  const [label,...lines]=block.split(/\r?\n/);return [label,lines.join('\n')];
 }));
 const [diagnosis,disability]=String(parts.get('진단 및 장애')||'').split(' · ');
 return {diagnosis,disability,short:parts.get('단기 목표'),long:parts.get('장기 목표'),question:parts.get('질의사항'),answer:parts.get('답변')};
}
function defaults(p,v,c){
 const old=imported(c),basis=p.visits.find(row=>row.id===(c.context.assessmentVisitId||v.id));
 const fields=basis?.forms?.basic?.fields||{};
 const diagnoses=Array.isArray(fields['basic-diagnoses'])?fields['basic-diagnoses'].filter(x=>x!=='기타'&&x!=='skipped'):[];
 const diagnosis=join([...diagnoses,fields['basic-diagnoses-other']==='skipped'?'':fields['basic-diagnoses-other']],', ');
 return {diagnosis:old.diagnosis||diagnosis,disability:old.disability||'',short:old.short||join(c.context.goals||[],', '),long:old.long||p.servicePlan?.config?.lifeGoal||'',question:old.question||'',answer:old.answer||''};
}
function actualText(row){
 const ex=exerciseById(row.exerciseId);
 if(!ex?.masan||row.status!=='done')return performedNarrative(row);
 const narrative=performedNarrative(row);
 return `${narrative} (${ex.english} · 목표 — ${ex.purpose})`;
}
export function masanData(p,v,c){
 const s=serviceFor(c),m={...defaults(p,v,c),...s.masan};
 const details=join([
  join([s.status,s.location,s.areas?.join(', '),c.subjective,s.condition,c.context.precautions],' · '),
  c.performed.map((row,i)=>`${i+1}. ${actualText(row)}`).join('\n'),
  s.sourceExercise,c.noExerciseReason,m.details,
 ]);
 const adjustment=join([
  join([pain(c.beforePain)&&'운동 전 NRS '+pain(c.beforePain),pain(c.afterPain)&&'운동 후 NRS '+pain(c.afterPain)],' · '),
  c.response,s.observations,s.caregiver&&'보호자 전달 사항 · '+s.caregiver,c.nextPlan,m.adjustment,
  c.nextVisitDate&&'다음 방문 · '+join([c.nextVisitDate,c.nextVisitTime],' '),
 ]);
 const tasks=keys.map((key,i)=>({label:areas[i]+'운동',action:m[key],dose:m[key+'Dose']}));
 const homework=clean(c.homework);
 // Preserve unlabeled homework as free text. Never silently assign all performed exercises as homework.
 if(/^(상지|하지|기타)운동\r?\n/.test(homework)){
  for(const part of homework.split(/\r?\n(?=(?:상지|하지|기타)운동\r?\n)/)){
   const [label,...body]=part.split(/\r?\n/),task=tasks.find(x=>x.label===label);
   if(task)task.action=join([task.action,...body]);
  }
 }else tasks[2].action=join([tasks[2].action,homework]);
 return {...m,details,adjustment,tasks};
}

// Snapshot generated defaults so a later change to the service plan cannot rewrite a reviewed sheet.
export function generateMasanNote(p,v,c){
 c.serviceRecord=serviceFor(c);
 c.serviceRecord.masan={...defaults(p,v,c),...c.serviceRecord.masan};
 c.draft=masanNote(p,v,c);
}
export function masanNote(p,v,c){
 const m=masanData(p,v,c);
 return join(['운동 기록지',join([p.identity.name,c.serviceDate,v.sequence+'회기',c.therapist],' · '),
  ...[['질병명',m.diagnosis],['장애명',m.disability],['단기 목표',m.short],['장기 목표',m.long],['운동내용',m.details],['조정계획',m.adjustment],
   ...m.tasks.map(t=>[t.label,join([t.action,t.dose],' · ')]),['질의사항',m.question],['답변',m.answer]].map(([label,value])=>clean(value)&&`[${label}]\n${value}`)],'\n\n');
}

export function masanEditor(p,v,c){
 const m={...defaults(p,v,c),...c.serviceRecord?.masan};
 return `<section class="masan-editor">
  <div class="masan-head"><h3>마산의료원 · 운동 기록지</h3><span>회차별 자동저장</span></div>
  <p class="helper">기초평가의 진단명, 이번 회차 목표, 계획서의 생활 목표를 불러옵니다. 직접 수정한 항목은 유지됩니다.</p>
  <div class="chart-two-columns">${field('diagnosis','질병명',m.diagnosis)}${field('disability','장애명',m.disability)}
  ${field('short','단기 목표',m.short)}${field('long','장기 목표',m.long)}</div>
  <h3>운동내용 · 자동 작성</h3><div class="masan-auto" data-ms-details></div>
  ${field('details','운동내용 추가 기록 · 평가 및 교육 등',m.details)}
  <h3>조정계획 · 자동 작성</h3><div class="masan-auto" data-ms-adjustment></div>
  ${field('adjustment','조정계획 추가 기록',m.adjustment)}
  <h3>운동 과제</h3><p class="helper">가정에서 별도로 안내한 과제만 선택하세요. 실제 수행량을 불러온 뒤 가정용으로 수정할 수 있습니다. 03단계에 쓴 운동숙제도 함께 인쇄됩니다.</p>
  ${keys.map((key,i)=>`<div class="masan-task">${field(key,areas[i]+'운동',m[key])}${field(key+'Dose','운동량',m[key+'Dose'])}<label class="chart-field">실시한 운동에서 가져오기<select data-ms-task="${key}"></select></label></div>`).join('')}
  <h3>대상자 · 보호자 질문과 답변</h3>
  <p class="helper">실제로 주고받은 내용만 남겨 주세요. 예시를 선택하면 질문과 답변 초안을 수정할 수 있습니다.</p>
  <label class="chart-field">질문 예시<select data-ms-prompt><option value="">직접 작성 또는 예시 선택</option>${conversations.map(([q],i)=>`<option value="${i}">${e(q)}</option>`).join('')}</select></label>
  ${field('question','질의사항',m.question)}${field('answer','답변',m.answer,3)}
  <details class="masan-preview"><summary>인쇄 전 전체 문안 확인</summary><div data-ms-note></div></details>
 </section>`;
}
export function refreshMasan(p,v,c){
 const panel=document.querySelector('.masan-editor');if(!panel)return;
 const m=masanData(p,v,c);
 panel.querySelector('[data-ms-details]').textContent=m.details||'03단계에 기록한 실제 수행 내용이 여기에 표시됩니다.';
 panel.querySelector('[data-ms-adjustment]').textContent=m.adjustment||'통증, 반응, 관찰 사항과 다음 방문 메모가 여기에 표시됩니다.';
 panel.querySelector('[data-ms-note]').textContent=masanNote(p,v,c);
 for(const [key,value] of Object.entries(defaults(p,v,c))){
  const input=panel.querySelector(`[data-masan="${key}"]`);
  if(!Object.hasOwn(c.serviceRecord?.masan||{},key)&&input!==document.activeElement)input.value=value;
 }
 const options=c.performed.filter(x=>x.status==='done'&&!doseErrors(x).length&&exerciseById(x.exerciseId));
 const markup='<option value="">'+(options.length?'운동 선택':'실시 기록 없음')+'</option>'+options.map(row=>`<option value="${e(row.id)}">${e(exerciseById(row.exerciseId).title)} · ${e(doseText(row))}</option>`).join('');
 for(const select of panel.querySelectorAll('[data-ms-task]')){
  if(select.innerHTML!==markup)select.innerHTML=markup;
  select.disabled=!options.length;
 }
}

export function bindMasan({latest,change,confirm}){
 const panel=document.querySelector('.masan-editor');
 function store(values){
  change(c=>{
   c.serviceRecord=serviceFor(c);
   c.serviceRecord.masan={...imported(c),...c.serviceRecord.masan,...values};
  });
 }
 function fill(values){
  const fields=Object.entries(values).map(([key,value])=>[panel.querySelector(`[data-masan="${key}"]`),value]);
  const apply=()=>{if(panel.isConnected){store(values);for(const [input,value] of fields)input.value=value;}};
  if(fields.some(([input])=>input.value.trim()))confirm('입력한 내용을 바꿀까요?','선택한 항목의 기존 문구를 새 내용으로 바꿉니다.',apply);
  else apply();
 }
 for(const input of panel.querySelectorAll('[data-masan]'))input.oninput=()=>store({[input.dataset.masan]:input.value});
 panel.querySelector('[data-ms-prompt]').onchange=event=>{
  const pair=conversations[event.target.value];event.target.value='';
  if(pair)fill({question:pair[0],answer:pair[1]});
 };
 for(const select of panel.querySelectorAll('[data-ms-task]'))select.onchange=()=>{
  const row=latest().chart.performed.find(x=>x.id===select.value&&x.status==='done');
  select.value='';
  if(row&&!doseErrors(row).length)fill({[select.dataset.msTask]:exerciseById(row.exerciseId).title,[select.dataset.msTask+'Dose']:doseText(row)});
 };
}

export function masanSheet(p,v,c){
 const s=serviceFor(c),m=masanData(p,v,c),id=p.identity;
 const review=chartReviewStatus(p,v,c);
 const reviewText=review==='reviewed'&&(!s.masan||c.draft!==masanNote(p,v,c))?'경과기록 검토 완료 · 운동기록지 별도 확인 필요':chartReviewLabel(review);
 const row=(label,value)=>`<tr><th>${label}</th><td colspan="5" class="ms-prose">${text(value)}</td></tr>`;
 return `<article class="result-sheet chart-print service-print one-page-sheet masan-sheet">
  <h1>운동 기록지</h1>
  <table aria-label="마산의료원 운동 기록지"><colgroup>${[12,15,24,14,16,19].map(width=>`<col style="width:${width}%">`).join('')}</colgroup><tbody>
   <tr><th>성 명</th><td>${text(id.name)}</td><th>생년월일</th><td>${text(id.birth)}</td><th>성 별</th><td>${text(({남성:'M',여성:'F'})[id.sex]||id.sex)}</td></tr>
   <tr><th>운동일자</th><td colspan="2">${text(join([c.serviceDate,c.startTime,c.duration&&c.duration+'분'],' · '))}</td><th>회 기</th><td colspan="2">${text(v.sequence)} 회기</td></tr>
   <tr><th>질 병 명</th><td colspan="2">${text(m.diagnosis)}</td><th>장 애 명</th><td colspan="2">${text(m.disability)}</td></tr>
   <tr><th rowspan="2">운동목표</th><th>단기 목표</th><td colspan="4" class="ms-prose">${text(m.short)}</td></tr>
   <tr><th>장기 목표</th><td colspan="4" class="ms-prose">${text(m.long)}</td></tr>
   ${row('운동내용',m.details)}${row('조정계획',m.adjustment)}
   <tr><th colspan="6">운동 과제</th></tr>
   ${m.tasks.map(t=>`<tr><th>${t.label}</th><td colspan="3" class="ms-prose">${text(t.action)}</td><td colspan="2">${text(t.dose)}</td></tr>`).join('')}
   <tr><th rowspan="2">Q &amp; A</th><th>질의사항</th><td colspan="4" class="ms-prose">${text(m.question)}</td></tr>
   <tr><th>답 변</th><td colspan="4" class="ms-prose">${text(m.answer)}</td></tr>
   <tr><th>첨부사진</th>${s.photos.map((photo,i)=>`<td colspan="${i?3:2}">${safePhoto(photo?.data)?`<img src="${safePhoto(photo.data)}" alt="운동 사진 ${i+1}">${e(photo.caption)}`:'<div class="ms-blank"></div>'}</td>`).join('')}</tr>
   <tr><th colspan="2">담당자(수행자)</th><td colspan="4">${text(c.therapist)}　 (인)</td></tr>
  </tbody></table>
  <footer>${e(reviewText)} · 마산의료원 ver.</footer>
 </article>`;
}
