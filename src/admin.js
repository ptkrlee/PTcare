import {mountAdminMember} from './admin-member.js';
import {collectSpinalExport,downloadSpinalWorkbook} from './admin-spinal-export.js';
import {servicePrintContent} from './charting/service-record.js';
import {chartFor,assessmentBasis} from './charting/engine.js';
import {criterionState,timedCriterion,bbsTimed} from './timed-criteria.js';
import {workflowProgress,completionDate} from './assessment-workflow.js';
import {mountAdminInbox} from './admin-inbox.js';
import {mountAdminPush} from './pwa.js';
import {memberLabel} from './member-account.js';
import {supabase} from './backend.js';
import {escape as e} from './icons.js';
import {clinicalResultTable} from './musculoskeletal.js';
import {computedMeasurements} from './extra-assessments.js';
import {formFor} from './records.js';
import {getAssessment,summarize} from './data.js';
async function rpc(name,args){const {data,error}=await supabase.rpc(name,args);if(error)throw error;return data;}
function assessmentReadout(visit,patient){const keys=new Set(Object.keys(visit.forms||{}));if(visit.forms?.sarcopenia?.fields?.['asm-chair-5']!==undefined)keys.add('sts');return [...keys].map(key=>{const form=formFor(visit,key);
 let a;try{a=getAssessment(key,form.mobility);}catch{return '';}if(!a)return '';
 const score=workflowProgress(a,form,summarize(a,form.answers,form.fields));
 const confirmations=(a.fields||[]).flatMap(field=>{const c=criterionState(field.id,form.fields);return c.active?[{label:field.label+' · 기준 확인',value:(c.bandLabel||(c.confirmed?timedCriterion(field.id,form.fields).pass:'기준 미충족'))+(c.valid?'':' · 입력 확인 필요')+(c.actual===undefined?' (실제 시간 미입력)':'')}]:[];});
 const durations=a.items.flatMap(item=>{const rule=bbsTimed[item.id];return rule?(rule.bilateral?['right','left']:['']).map(side=>({label:item.title+(side?' · '+(side==='right'?'우':'좌'):'')+' 실제 시간',value:form.fields[item.id+'-seconds'+(side?'-'+side:'')]})).filter(x=>x.value!==undefined&&x.value!==''):[];});
 return `<details class="admin-assessment"><summary>${e(a.title)} · ${a.max===null?'측정 기록':`${score.complete?'총점':'부분 점수'} ${score.total}/${a.max}점`}${score.complete?' · 완료 '+e(completionDate(score.completedAt)):''}</summary>${a.musculoskeletal?clinicalResultTable(a,form):''}${a.items.length?`<table class="result-table"><thead><tr><th>평가 항목</th><th>응답</th><th>점수</th></tr></thead><tbody>${score.selected.map(({item,option,skipped})=>`<tr><th>${e(item.title)}</th><td>${e(option?.label||(skipped?'미평가':'미선택'))}</td><td>${option?option.score:'—'}</td></tr>`).join('')}</tbody></table>`:''}${(a.fields||[]).filter(f=>form.fields?.[f.id]!==undefined&&form.fields[f.id]!=='').map(f=>`<p><strong>${e(f.label)}</strong>: ${e(Array.isArray(form.fields[f.id])?form.fields[f.id].join(', '):form.fields[f.id]==='skipped'?'미평가':form.fields[f.id])}</p>`).join('')}${[...confirmations,...durations].map(row=>`<p><strong>${e(row.label)}</strong>: ${e(row.value)}</p>`).join('')}${computedMeasurements(key,form.fields,{birth:patient.identity.birth,date:visit.date,visit}).map(row=>`<p><strong>${e(row.label)}</strong>: ${e(row.value)}</p>`).join('')}${form.comment||form.note?`<p>${e(form.comment||form.note)}</p>`:''}</details>`;
 }).join('');}
// Clinical records are read through dedicated SELECT-only RPCs, never the therapist RecordStore.
export async function renderAdmin({root,header,footer,bindHeader,active,getAccessToken}){
 root.innerHTML=header()+`<main class="workspace admin-workspace"><div class="breadcrumbs"><a href="#/patients">← 내 대상자 목록</a></div><h1 class="admin-page-title">관리자</h1><section class="identity-card" id="admin-inbox" data-panel-tone="mint"></section><section class="identity-card" id="admin-push-settings" data-panel-tone="silver"></section><section class="identity-card" data-panel-tone="gold"><h2>척추비대칭평가 결과 내보내기</h2><p>전체 치료사회원의 회차별 평가 결과와 입력된 검사자·대상자 이름을 Excel로 내려받습니다. 생년월일, 이메일, 사진과 평가 메모는 제외합니다.</p><button type="button" class="button secondary" id="export-spinal-results">척추비대칭평가 Excel 다운로드</button><p role="status" id="spinal-export-status"></p></section><section class="identity-card" data-panel-tone="navy"><h2>회원 인증 및 이용권 관리</h2><p>승인, 대상자 총 한도, 대상자별 회차 총 한도를 관리합니다. 임상 기록은 읽기 전용입니다.</p><p role="status" id="admin-status">불러오는 중…</p><label>회원 검색<input id="admin-search" placeholder="이메일로 검색"></label><div id="admin-therapists"></div></section><div id="admin-detail"></div>${footer()}</main>`;bindHeader();
 const status=document.querySelector('#admin-status'),list=document.querySelector('#admin-therapists'),detail=document.querySelector('#admin-detail');
 const alive=()=>active()&&document.querySelector('#admin-status')===status;
 let therapists=[],selectedUserId=null;
 function message(text){if(alive())status.textContent=text;}
 function showList(){const query=document.querySelector('#admin-search').value.trim().toLowerCase();list.innerHTML=therapists.filter(t=>(t.email||'').toLowerCase().includes(query)).map(t=>`<article class="admin-account"><div><strong>${e(t.email)}</strong><p>${e(memberLabel(t))} · ${t.deleted_at?'탈퇴 처리됨':t.approved?'승인됨':'승인 대기'} · 대상자 ${t.patient_count}/${t.patient_limit}명 · 총 ${t.visit_count}회차 · 대상자별 최대 ${t.visit_limit}회차</p></div><button class="button secondary" data-admin-user="${e(t.user_id)}">이용권 관리 · 기록 열람</button></article>`).join('');list.querySelectorAll('[data-admin-user]').forEach(button=>button.onclick=()=>open(therapists.find(t=>t.user_id===button.dataset.adminUser)));}
 async function reload(){therapists=await rpc('admin_therapists');if(!alive())return;showList();message(`치료사 ${therapists.length}명`);}
 async function open(t){
  if(!t)return;selectedUserId=t.user_id;
  message('회원 기록을 불러오는 중…');const token=crypto.randomUUID();detail.dataset.request=token;detail.innerHTML=`<section class="identity-card" data-panel-tone="mint"><h2>${e(t.email)}</h2><p>선택한 회원 정보를 불러오는 중…</p></section>`;
  try{const [rows,history]=await Promise.all([rpc('admin_patient_records',{p_owner_id:t.user_id}),rpc('admin_access_history',{p_owner_id:t.user_id})]);if(!alive()||detail.dataset.request!==token)return;
   detail.innerHTML=`<section class="identity-card" data-panel-tone="mint"><h2>${e(t.email)}</h2><p role="status" data-member-login-status></p><form id="access-form"><label>회원 구분<select name="member_type"><option value="general" ${t.member_type==='general'?'selected':''}>일반회원 · 평가 전용</option><option value="therapist" ${(t.member_type||'therapist')==='therapist'?'selected':''}>치료사회원</option></select></label><label class="chart-checkbox"><input type="checkbox" name="approved" ${t.approved?'checked':''}>치료사회원 인증 승인</label><div class="chart-two-columns"><label>대상자 총 한도 (명)<input name="patients" type="number" min="0" max="100000" step="1" required value="${t.patient_limit}"></label><label>대상자별 회차 총 한도<input name="visits" type="number" min="0" max="100000" step="1" required value="${t.visit_limit}"></label></div><p class="helper">추가 2회 부여: 현재 한도가 3회면 5회로 변경하세요. 한도를 낮춰도 기존 기록은 보존되며 이어서 수정할 수 있습니다. 0은 신규 추가를 막습니다.</p><label>변경 사유<input name="reason" maxlength="1000" required placeholder="예: 이용권 2회 추가 / 치료사 승인"></label><button class="button primary">이용권 설정 저장</button><p role="status" id="access-result"></p></form></section><section class="identity-card" id="admin-member-auth" data-panel-tone="rose"></section><section class="identity-card" data-panel-tone="silver"><h2>대상자 기록 · 읽기 전용</h2><p>평가 응답, 운동 계획, 수행 기록, 초안과 검토 이력을 열람합니다.</p>${rows.length?rows.map(row=>`<details class="admin-record"><summary>${e(row.document.identity.name)} · ${e(row.document.identity.birth)} · ${row.document.visits.length}회차</summary>${row.document.visits.map(v=>`<details><summary>${e(v.sequence)}회차 · ${e(v.date)}</summary>${v.chart?.draft?`<h3>경과기록</h3><pre class="history-text">${e(v.chart.draft)}</pre>`:''}${assessmentReadout(v,row.document)}${v.chart?.serviceRecord?`<h3>운동서비스 기록 · 사진 (읽기 전용)</h3>${servicePrintContent(row.document,v,chartFor(v),assessmentBasis(row.document,v.id))}`:''}<h3>운동 · 전체 원본 기록</h3><pre class="admin-json">${e(JSON.stringify(v,(key,value)=>key==='data'&&typeof value==='string'&&value.startsWith('data:image/')?'[사진: 위 보기]':value,2))}</pre></details>`).join('')}<details><summary>대상자 기본 정보와 전체 원본</summary><pre class="admin-json">${e(JSON.stringify(row.document,(key,value)=>key==='data'&&typeof value==='string'&&value.startsWith('data:image/')?'[사진: 위 보기]':value,2))}</pre></details></details>`).join(''):'<p>서버에 저장된 대상자가 없습니다.</p>'}</section><section class="identity-card" data-panel-tone="gold"><h2>이용권 변경 이력</h2>${history.length?history.map(h=>`<p>${e(new Date(h.created_at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}))} · ${e(h.reason)}<br>대상자 ${h.before_access.patient_limit} → ${h.after_access.patient_limit}명 / 회차 ${h.before_access.visit_limit} → ${h.after_access.visit_limit}회 / ${h.after_access.approved?'승인':'승인 해제'}</p>`).join(''):'<p>변경 이력이 없습니다.</p>'}</section>`;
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
   message('임상 기록은 읽기 전용입니다.');detail.scrollIntoView({block:'start'});
  }catch{message('기록을 불러오지 못했습니다. 관리자 권한과 서버 연결을 확인하세요.');}
 }
 document.querySelector('#admin-search').oninput=showList;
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
 try{await reload();}catch{message('관리자 정보를 불러오지 못했습니다. 관리자 권한과 데이터베이스 설정을 확인하세요.');}
}
