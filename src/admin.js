import {mountMasanAccess} from './masan-access.js';
import {adminMemberDirectory,adminMemberOverview,memberUsageDetails,mountAdminMembers} from './admin-members.js';
import {mountAdminMember} from './admin-member.js';
import {collectSpinalExport,downloadSpinalWorkbook} from './admin-spinal-export.js';
import {adminExerciseRecords,mountAdminExerciseRecords} from './admin-exercise-records.js';
import {criterionState,timedCriterion,bbsTimed} from './timed-criteria.js';
import {workflowProgress,completionDate} from './assessment-workflow.js';
import {mountAdminInbox} from './admin-inbox.js';
import {mountAdminPush} from './pwa.js';
import {supabase} from './backend.js';
import {escape as e} from './icons.js';
import {clinicalResultTable} from './musculoskeletal.js';
import {computedMeasurements} from './extra-assessments.js';
import {formFor} from './records.js';
import {getAssessment,summarize} from './data.js';
async function rpc(name,args){const {data,error}=await supabase.rpc(name,args);if(error)throw error;return data;}
function assessmentReadout(visit,patient){const keys=new Set(Object.keys(visit.forms||{}));if(visit.forms?.sarcopenia?.fields?.['asm-chair-5']!==undefined)keys.add('sts');return [...keys].map(key=>{const saved=formFor(visit,key),form={...saved,fields:saved.fields||{},answers:saved.answers||{}};
 let a;try{a=getAssessment(key,form.mobility);}catch{return '';}if(!a)return '';
 const score=workflowProgress(a,form,summarize(a,form.answers,form.fields));
 const confirmations=(a.fields||[]).flatMap(field=>{const c=criterionState(field.id,form.fields);return c.active?[{label:field.label+' · 기준 확인',value:(c.bandLabel||(c.confirmed?timedCriterion(field.id,form.fields).pass:'기준 미충족'))+(c.valid?'':' · 입력 확인 필요')+(c.actual===undefined?' (실제 시간 미입력)':'')}]:[];});
 const durations=a.items.flatMap(item=>{const rule=bbsTimed[item.id];return rule?(rule.bilateral?['right','left']:['']).map(side=>({label:item.title+(side?' · '+(side==='right'?'우':'좌'):'')+' 실제 시간',value:form.fields[item.id+'-seconds'+(side?'-'+side:'')]})).filter(x=>x.value!==undefined&&x.value!==''):[];});
 return `<details class="admin-assessment"><summary>${e(a.title)} · ${a.max===null?'측정 기록':`${score.complete?'총점':'부분 점수'} ${score.total}/${a.max}점`}${score.complete?' · 완료 '+e(completionDate(score.completedAt)):''}</summary>${a.musculoskeletal?clinicalResultTable(a,form):''}${a.items.length?`<table class="result-table"><thead><tr><th>평가 항목</th><th>응답</th><th>점수</th></tr></thead><tbody>${score.selected.map(({item,option,skipped})=>`<tr><th>${e(item.title)}</th><td>${e(option?.label||(skipped?'미평가':'미선택'))}</td><td>${option?option.score:'—'}</td></tr>`).join('')}</tbody></table>`:''}${(a.fields||[]).filter(f=>form.fields?.[f.id]!==undefined&&form.fields[f.id]!=='').map(f=>`<p><strong>${e(f.label)}</strong>: ${e(Array.isArray(form.fields[f.id])?form.fields[f.id].join(', '):form.fields[f.id]==='skipped'?'미평가':form.fields[f.id])}</p>`).join('')}${[...confirmations,...durations].map(row=>`<p><strong>${e(row.label)}</strong>: ${e(row.value)}</p>`).join('')}${computedMeasurements(key,form.fields,{birth:patient.identity.birth,date:visit.date,visit}).map(row=>`<p><strong>${e(row.label)}</strong>: ${e(row.value)}</p>`).join('')}${form.comment||form.note?`<p>${e(form.comment||form.note)}</p>`:''}</details>`;
 }).join('');}

function patientRecordList(rows){
 if(!rows.length)return '<p>서버에 저장된 대상자가 없습니다.</p>';
 return rows.map(({document:patient},patientIndex)=>`<details class="admin-record">
  <summary>${e(patient.identity.name)} · ${e(patient.identity.birth)} · ${patient.visits.length}회차</summary>
  ${patient.visits.map((visit,visitIndex)=>`<details>
   <summary>${e(visit.sequence)}회차 · ${e(visit.date)}</summary>
   ${assessmentReadout(visit,patient)}
   ${typeof visit.note==='string'&&visit.note.trim()?`<p class="history-text">${e(visit.note)}</p>`:''}
   ${adminExerciseRecords(visit,patientIndex,visitIndex)}
  </details>`).join('')}
  <details><summary>대상자 기본 정보</summary><dl class="result-person">
   <div><dt>대상자</dt><dd>${e(patient.identity.name||'미기록')}</dd></div>
   <div><dt>생년월일</dt><dd>${e(patient.identity.birth||'미기록')}</dd></div>
   <div><dt>성별</dt><dd>${e(patient.identity.sex||'미기록')}</dd></div>
  </dl></details>
 </details>`).join('');
}

// Clinical records are read through dedicated SELECT-only RPCs, never the therapist RecordStore.
export async function renderAdmin({root,header,footer,bindHeader,active,getAccessToken}){
 root.innerHTML=header()+`<main class="workspace admin-workspace"><div class="breadcrumbs"><a href="#/patients">← 내 대상자 목록</a></div><h1 class="admin-page-title">관리자</h1>${adminMemberOverview}<section class="identity-card" id="admin-inbox" data-panel-tone="mint"></section><section class="identity-card" id="admin-push-settings" data-panel-tone="silver"></section><section class="identity-card" data-panel-tone="gold"><h2>척추비대칭평가 결과 내보내기</h2><p>전체 치료사회원의 회차별 평가 결과와 입력된 검사자·대상자 이름을 Excel로 내려받습니다. 생년월일, 이메일, 사진과 평가 메모는 제외합니다.</p><button type="button" class="button secondary" id="export-spinal-results">척추비대칭평가 Excel 다운로드</button><p role="status" id="spinal-export-status"></p></section>${adminMemberDirectory}<div id="admin-detail"></div>${footer()}</main>`;bindHeader();
 const status=root.querySelector('#admin-status'),detail=root.querySelector('#admin-detail');
 const alive=()=>active()&&status.isConnected;
 let therapists=[],selectedUserId=null,reloadGeneration=0;
 const directory=mountAdminMembers(root,{
  active:alive,getAccessToken,
  openMember:(id,formatOnly)=>open(therapists.find(member=>member.user_id===id),formatOnly),
  refresh:async()=>{
   message('회원 목록을 불러오는 중…');
   try{await reload();}catch{message('회원 목록을 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요.');}
  },
 });
 function message(text){if(alive())status.textContent=text;}
 async function reload(){
  const generation=++reloadGeneration;
  const latest=await rpc('admin_therapists');
  if(!alive()||generation!==reloadGeneration)return;
  therapists=latest;
  directory.setMembers(therapists);
  message('');
 }
 async function open(t,formatOnly=false){
  if(!t)return;
  const token=crypto.randomUUID();
  detail.dataset.request=token;
  selectedUserId=formatOnly?null:t.user_id;
  const quick=root.querySelector('#admin-format-panel'),host=formatOnly?quick:detail;
  if(formatOnly)detail.replaceChildren();
  else quick.replaceChildren();
  host.innerHTML=`<section class="identity-card admin-format-editor" tabindex="-1">
   <h2>${e(t.email)}</h2>
   ${t.deleted_at?'<p class="helper">탈퇴한 회원입니다.</p>':'<div id="masan-access"></div>'}
  </section>`;
  const formats={masan:false};
  if(!t.deleted_at){
   mountMasanAccess(host.querySelector('#masan-access'),t,getAccessToken,masan=>{
    formats.masan=masan;
    if(formatOnly)return;
    for(const panel of detail.querySelectorAll('[data-chart-sheet="print-service"]')){
     panel.querySelector('.admin-chart-sheet').replaceChildren();
     if(panel.open)panel.dispatchEvent(new Event('toggle'));
    }
   },args=>supabase.rpc('admin_masan_access',args).abortSignal(AbortSignal.timeout(10000)));
  }
  host.firstElementChild.focus({preventScroll:true});
  host.scrollIntoView({block:'start'});
  if(formatOnly){message('');return;}
  const content=document.createElement('div');
  detail.append(content);
  content.innerHTML='<p data-admin-detail-status role="status">선택한 회원 정보를 불러오는 중…</p>';
  message('회원 기록을 불러오는 중…');
  try{const [rows,history]=await Promise.all([rpc('admin_patient_records',{p_owner_id:t.user_id}),rpc('admin_access_history',{p_owner_id:t.user_id})]);if(!alive()||detail.dataset.request!==token)return;
   content.innerHTML=`<section class="identity-card" data-panel-tone="mint"><h2>이용권 관리 · ${e(t.email)}</h2><p role="status" data-member-login-status></p><form id="access-form"><label>회원 구분<select name="member_type"><option value="general" ${t.member_type==='general'?'selected':''}>일반회원 · 평가 전용</option><option value="therapist" ${(t.member_type||'therapist')==='therapist'?'selected':''}>치료사회원</option></select></label><label class="chart-checkbox"><input type="checkbox" name="approved" ${t.approved?'checked':''}>치료사회원 인증 승인</label><div class="chart-two-columns"><label>대상자 총 한도 (명)<input name="patients" type="number" min="0" max="100000" step="1" required value="${t.patient_limit}"></label><label>대상자별 회차 총 한도<input name="visits" type="number" min="0" max="100000" step="1" required value="${t.visit_limit}"></label></div><p class="helper">추가 2회 부여: 현재 한도가 3회면 5회로 변경하세요. 한도를 낮춰도 기존 기록은 보존되며 이어서 수정할 수 있습니다. 0은 신규 추가를 막습니다.</p><label>변경 사유<input name="reason" maxlength="1000" required placeholder="예: 이용권 2회 추가 / 치료사 승인"></label><button class="button primary">이용권 설정 저장</button><p role="status" id="access-result"></p></form></section><section class="identity-card" id="admin-member-auth" data-panel-tone="rose"></section>${memberUsageDetails(rows)}<section class="identity-card" data-panel-tone="silver"><h2>대상자 기록 · 읽기 전용</h2><p>평가 응답, 운동 계획, 수행 기록, 초안과 검토 이력을 열람합니다.</p>${patientRecordList(rows)}</section><section class="identity-card" data-panel-tone="gold"><h2>이용권 변경 이력</h2>${history.length?history.map(h=>`<p>${e(new Date(h.created_at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}))} · ${e(h.reason)}<br>대상자 ${h.before_access.patient_limit} → ${h.after_access.patient_limit}명 / 회차 ${h.before_access.visit_limit} → ${h.after_access.visit_limit}회 / ${h.after_access.approved?'승인':'승인 해제'}</p>`).join(''):'<p>변경 이력이 없습니다.</p>'}</section>`;
   mountAdminExerciseRecords(detail,rows,formats);
   const membershipForm=document.querySelector('#access-form');const updateApproval=()=>{const general=membershipForm.elements.member_type.value==='general';membershipForm.elements.approved.disabled=general;if(general)membershipForm.elements.approved.checked=false;};membershipForm.elements.member_type.onchange=updateApproval;updateApproval();
   document.querySelector('#access-form').onsubmit=async event=>{event.preventDefault();const form=event.target,button=form.querySelector('button'),result=form.querySelector('#access-result');button.disabled=true;try{await rpc('admin_set_access',{p_user_id:t.user_id,p_approved:form.elements.approved.checked,p_patient_limit:Number(form.elements.patients.value),p_visit_limit:Number(form.elements.visits.value),p_reason:form.elements.reason.value.trim(),p_member_type:form.elements.member_type.value,p_expected_updated_at:t.updated_at||null});if(!alive())return;await reload();if(selectedUserId===t.user_id)await open(therapists.find(a=>a.user_id===t.user_id));message('이용권 설정을 저장했습니다.');}catch{result.textContent='변경하지 못했습니다. 권한·한도·변경 사유와 연결을 확인하세요.';button.disabled=false;}};
   if(t.deleted_at)membershipForm.querySelectorAll('input,select,button').forEach(input=>input.disabled=true);
   mountAdminMember(detail.querySelector('#admin-member-auth'),{
    member:t,getAccessToken,
    loginStatus:detail.querySelector('[data-member-login-status]'),
    loadLoginStatus:signal=>supabase.rpc('admin_member_login_status',{p_user_id:t.user_id}).abortSignal(signal),
    active:()=>alive()&&detail.dataset.request===token,
    onRetired:async()=>{
     await reload();
     if(alive()&&detail.dataset.request===token)await open(therapists.find(member=>member.user_id===t.user_id));
    },
   });
   message('임상 기록은 읽기 전용입니다.');
  }catch{
   if(!alive()||detail.dataset.request!==token)return;
   const error='기록을 불러오지 못했습니다. 관리자 권한과 서버 연결을 확인하세요.';
   const feedback=detail.querySelector('[data-admin-detail-status]');
   if(feedback)feedback.textContent=error;
   message(error);
  }
 }
 const spinalExport=document.querySelector('#export-spinal-results');
 const exportStatus=document.querySelector('#spinal-export-status');
 spinalExport.onclick=async()=>{
  spinalExport.disabled=true;
  exportStatus.textContent='척추비대칭평가 결과를 불러오는 중…';
  try{
   const rows=await collectSpinalExport(rpc,{active:alive,progress:(current,total)=>{
    exportStatus.textContent=`치료사 기록 확인 중 (${current}/${total})…`;
   }});
   if(!alive())return;
   if(!rows.length){
    exportStatus.textContent='다운로드할 척추비대칭평가 결과가 없습니다.';
    return;
   }
   await downloadSpinalWorkbook(rows,alive);
   if(alive())exportStatus.textContent=`${rows.length}회차 결과를 다운로드했습니다.`;
  }catch{
   if(alive())exportStatus.textContent='다운로드하지 못했습니다. 관리자 권한과 서버 연결을 확인하고 다시 시도해 주세요.';
  }finally{
   if(alive())spinalExport.disabled=false;
  }
 };
 mountAdminPush(document.querySelector('#admin-push-settings'),alive);
 mountAdminInbox(document.querySelector('#admin-inbox'),{active:alive,openMember:async id=>{await reload();await open(therapists.find(t=>t.user_id===id));},changed:async()=>{await reload();if(selectedUserId)await open(therapists.find(t=>t.user_id===selectedUserId));}});
 try{await reload();}catch{
  if(alive())root.querySelector('#admin-overview-metrics').setAttribute('aria-busy','false');
  if(alive())root.querySelector('#admin-format-member').replaceChildren(new Option('치료사 목록 조회 실패 · 회원 목록에서 새로고침해 주세요',''));
  message('관리자 정보를 불러오지 못했습니다. 관리자 권한과 데이터베이스 설정을 확인하세요.');
 }
}
