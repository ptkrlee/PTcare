import {getAssessment} from './data.js';
import {escape as e,icon} from './icons.js';
import {summarizeMemberUsage} from './admin-usage.js';

const numberFormat=new Intl.NumberFormat('ko-KR');
const savedDateFormat=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',dateStyle:'medium'});
const count=value=>numberFormat.format(Number(value)||0);
const memberType=member=>member.member_type==='general'?'general':'therapist';
const memberState=member=>member.deleted_at?'retired':memberType(member)==='general'?'general':member.approved?'approved':'pending';
const states={approved:'인증 완료',pending:'인증 대기',general:'평가 전용',retired:'탈퇴'};
const typeLabels={therapist:'치료사회원',general:'일반회원'};
const sortFields={patients:'patient_count',visits:'visit_count'};

export const adminMemberOverview=`<section class="admin-overview identity-card" aria-labelledby="admin-overview-title">
 <div class="admin-section-heading">
  <h2 id="admin-overview-title">회원·이용 현황</h2>
  <button class="button secondary compact" type="button" id="admin-go-members" data-inline-action>회원 목록 보기 ${icon('arrow')}</button>
 </div>
 <dl id="admin-overview-metrics" class="admin-overview-metrics" aria-busy="true">
  <div><dt>현재 회원</dt><dd>—</dd></div><div><dt>치료사회원</dt><dd>—</dd></div>
  <div><dt>일반회원</dt><dd>—</dd></div><div><dt>저장된 방문 회차</dt><dd>—</dd></div>
 </dl>
 <section class="admin-format-picker" aria-labelledby="admin-format-title">
  <h3 id="admin-format-title">마산의료원 양식 설정</h3>
  <p class="helper">인증이 완료된 치료사의 운동기록지 양식과 운동 추천을 변경합니다.</p>
  <div class="admin-format-actions">
   <select id="admin-format-member" aria-label="마산의료원 양식을 설정할 치료사" disabled><option value="">치료사 목록 불러오는 중…</option></select>
   <button type="button" id="admin-open-format" class="button primary compact" data-inline-action disabled>양식 설정 열기</button>
  </div>
  <div id="admin-format-panel"></div>
 </section>
 </section>`;

export const adminMemberDirectory=`<section class="identity-card admin-member-directory" id="admin-members" tabindex="-1" aria-labelledby="admin-members-title">
 <div class="admin-section-heading">
  <h2 id="admin-members-title">회원 인증 및 이용권 관리</h2>
  <button class="button secondary compact" type="button" id="admin-members-refresh" data-inline-action>새로고침</button>
 </div>
 <p class="helper">회원별 인증 상태와 이용권, 서버에 저장된 평가·운동기록을 확인합니다. 임시 평가는 서버 집계에 포함되지 않습니다.</p>
 <p role="status" id="admin-status">불러오는 중…</p>
 <div class="admin-member-filters">
  <label class="admin-member-search">회원 검색<input id="admin-search" type="search" placeholder="이메일로 검색" autocomplete="off"></label>
  <label>회원 유형<select id="admin-member-type"><option value="">전체 유형</option><option value="therapist">치료사회원</option><option value="general">일반회원</option></select></label>
  <label>회원 상태<select id="admin-member-state"><option value="">전체 상태</option><option value="approved">인증 완료</option><option value="pending">인증 대기</option><option value="general">평가 전용</option><option value="retired">탈퇴</option></select></label>
  <label>저장 사용<select id="admin-member-storage"><option value="">전체 사용 현황</option><option value="saved">저장 기록 있음</option><option value="empty">저장 기록 없음</option></select></label>
  <label>정렬<select id="admin-member-sort"><option value="email">이메일순</option><option value="patients">대상자 많은 순</option><option value="visits">회차 많은 순</option></select></label>
 </div>
 <div class="admin-member-list-toolbar">
  <p id="admin-member-range" role="status"></p>
  <label>페이지당 표시<select id="admin-member-page-size"><option value="5">5개씩</option><option value="10">10개씩</option></select></label>
 </div>
 <ul id="admin-therapists" class="admin-member-list" aria-label="회원 목록"></ul>
 <p id="admin-member-usage-status" class="helper" role="status"></p>
 <nav class="admin-member-pagination" aria-label="회원 목록 페이지" hidden>
  <button class="button secondary compact" type="button" id="admin-members-prev" data-inline-action>이전</button>
  <span id="admin-member-page" aria-live="polite"></span>
  <button class="button secondary compact" type="button" id="admin-members-next" data-inline-action>다음</button>
 </nav>
 </section>`;

function overviewMarkup(members){
 const current=members.filter(member=>!member.deleted_at);
 const therapists=current.filter(member=>memberType(member)==='therapist');
 const approved=therapists.filter(member=>member.approved).length;
 const patients=members.reduce((total,member)=>total+(Number(member.patient_count)||0),0);
 const visits=members.reduce((total,member)=>total+(Number(member.visit_count)||0),0);
 const cards=[
  ['현재 회원',count(current.length)+'명','탈퇴 회원 '+count(members.length-current.length)+'명 별도'],
  ['치료사회원',count(therapists.length)+'명','인증 완료 '+count(approved)+'명 · 대기 '+count(therapists.length-approved)+'명'],
  ['일반회원',count(current.length-therapists.length)+'명','임시 평가 이용 가능'],
  ['저장된 방문 회차',count(visits)+'회','대상자 '+count(patients)+'명 · 보존 기록 포함'],
 ];
 return cards.map(([label,value,note])=>`<div><dt>${label}</dt><dd>${value}<small>${note}</small></dd></div>`).join('');
}

function activityMarkup(usage){
 if(!usage)return '<p class="helper">사용 현황 확인 중…</p>';
 const saved=usage.lastSavedAt&&Date.parse(usage.lastSavedAt);
 return `<dl class="admin-member-metrics">
  <div><dt>평가 기록</dt><dd>${count(usage.assessments)}건</dd></div>
  <div><dt>운동기록지</dt><dd>${count(usage.exerciseRecords)}건</dd></div>
 </dl>${saved?`<small>최근 기록 저장 <time datetime="${e(usage.lastSavedAt)}">${savedDateFormat.format(saved)}</time></small>`:''}`;
}

function memberMarkup(member,usage){
 const state=memberState(member);
 return `<li class="admin-account">
  <div class="admin-member-identity"><strong>${e(member.email||'이메일 정보 없음')}</strong>
   <div class="admin-member-badges"><span>${typeLabels[memberType(member)]}</span><span data-member-state="${state}">${states[state]}</span></div>
  </div>
  <dl class="admin-member-metrics">
   <div><dt>대상자 / 한도</dt><dd>${count(member.patient_count)} / ${count(member.patient_limit)}명</dd></div>
   <div><dt>저장 회차</dt><dd>${count(member.visit_count)}회</dd></div>
  </dl>
  <div data-member-usage="${e(member.user_id)}">${activityMarkup(usage)}</div>
  <div class="admin-row-actions">
   ${state==='approved'?`<button type="button" class="button secondary compact" data-admin-masan="${e(member.user_id)}">마산의료원 양식 설정</button>`:''}
   <button type="button" class="button secondary compact" data-admin-user="${e(member.user_id)}">이용권 관리 · 기록 열람</button>
  </div>
 </li>`;
}

export function memberUsageDetails(rows){
 const usage=summarizeMemberUsage(rows);
 const breakdown=Object.entries(usage.byAssessment)
  .sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))
  .map(([key,total])=>`<li><span>${e(getAssessment(key)?.title||key)}</span><strong>${count(total)}건</strong></li>`).join('');
 return `<section class="identity-card admin-member-usage" data-panel-tone="silver" aria-labelledby="admin-usage-title">
  <h2 id="admin-usage-title">회원별 저장 사용 현황</h2>
  <dl class="admin-overview-metrics">
   <div><dt>저장 대상자</dt><dd>${count(usage.patients)}명</dd></div>
   <div><dt>저장 방문 회차</dt><dd>${count(usage.visits)}회</dd></div>
   <div><dt>평가 기록</dt><dd>${count(usage.assessments)}건<small>평가가 기록된 회차 ${count(usage.assessmentVisits)}회</small></dd></div>
   <div><dt>운동기록지</dt><dd>${count(usage.exerciseRecords)}건<small>운동기록지가 저장된 회차 기준</small></dd></div>
  </dl>
  <p class="helper">최근 기록 저장 ${usage.lastSavedAt?savedDateFormat.format(new Date(usage.lastSavedAt)):'기록 없음'}</p>
  ${breakdown?`<details class="admin-usage-breakdown"><summary>평가 종류별 저장 건수</summary><ul>${breakdown}</ul></details>`:''}
 </section>`;
}

export function mountAdminMembers(root,{active,getAccessToken,openMember,refresh}){
 const get=id=>root.querySelector('#'+id);
 const section=get('admin-members'),metrics=get('admin-overview-metrics'),list=get('admin-therapists');
 const search=get('admin-search'),type=get('admin-member-type'),state=get('admin-member-state');
 const storage=get('admin-member-storage'),sort=get('admin-member-sort'),size=get('admin-member-page-size');
 const range=get('admin-member-range'),usageStatus=get('admin-member-usage-status');
 const pagination=section.querySelector('nav'),previous=get('admin-members-prev'),next=get('admin-members-next');
 const refreshButton=get('admin-members-refresh');
 const picker=get('admin-format-member'),openFormat=get('admin-open-format');
 picker.onchange=()=>{
  openFormat.disabled=!picker.value;
  get('admin-format-panel').replaceChildren();
 };
 openFormat.onclick=()=>{if(picker.value)void openMember(picker.value,true);};
 let members=[],page=1,usageRequest,timer;
 const usageCache=new Map();
 const noUsage={assessments:0,exerciseRecords:0,lastSavedAt:null};
 const emailOrder=(a,b)=>(a.email||'').localeCompare(b.email||'')||a.user_id.localeCompare(b.user_id);

 async function loadUsage(ids,signal){
  if(!active()||signal.aborted)return;
  let data=null;
  try{
   const token=getAccessToken();
   if(token){
    const response=await fetch('/api/admin-usage',{
     method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
     body:JSON.stringify({userIds:ids}),signal:AbortSignal.any([signal,AbortSignal.timeout(10500)]),
    });
    if(response.ok)data=(await response.json()).summaries;
   }
  }catch{}
  if(!active()||signal.aborted)return;
  let failed=false;
  for(const id of ids){
   const cell=list.querySelector(`[data-member-usage="${CSS.escape(id)}"]`);
   const usage=data?.[id];
   if(usage){
    usageCache.set(id,usage);
    if(cell)cell.innerHTML=activityMarkup(usage);
   }else{
    failed=true;
    if(cell)cell.innerHTML='<p class="helper">사용 현황 조회 실패</p>';
   }
  }
  usageStatus.textContent=failed?'일부 사용 현황을 불러오지 못했습니다. 새로고침하거나 회원 상세에서 확인하세요.':'';
 }

 function render(){
  clearTimeout(timer);
  usageRequest?.abort();
  const query=search.value.trim().toLowerCase();
  const sortField=sortFields[sort.value];
  const filtered=members.filter(member=>(member.email||'').toLowerCase().includes(query)&&
   (!type.value||memberType(member)===type.value)&&(!state.value||memberState(member)===state.value)&&
   (!storage.value||((Number(member.patient_count)>0)===(storage.value==='saved'))));
  filtered.sort((a,b)=>(sortField?(Number(b[sortField])||0)-(Number(a[sortField])||0):0)||emailOrder(a,b));
  const pageSize=Number(size.value),pages=Math.max(1,Math.ceil(filtered.length/pageSize));
  page=Math.min(page,pages);
  const start=(page-1)*pageSize,visible=filtered.slice(start,start+pageSize);
  range.textContent=filtered.length?`검색 결과 ${count(filtered.length)}명 · ${count(start+1)}–${count(start+visible.length)}번째`:'검색 결과 0명';
  list.innerHTML=visible.map(member=>memberMarkup(member,Number(member.patient_count)>0?usageCache.get(member.user_id):noUsage)).join('')||
   '<li class="empty-state">조건에 맞는 회원이 없습니다.</li>';
  previous.disabled=page===1;
  next.disabled=page===pages;
  pagination.hidden=pages===1;
  get('admin-member-page').textContent=`${page} / ${pages} 페이지`;
  usageStatus.textContent='';
  const needed=visible.filter(member=>Number(member.patient_count)>0&&!usageCache.has(member.user_id)).map(member=>member.user_id);
  if(needed.length){
   const request=new AbortController();
   usageRequest=request;
   timer=setTimeout(()=>void loadUsage(needed,request.signal),180);
  }
 }

 function resetPage(){page=1;render();}
 search.oninput=resetPage;
 [type,state,storage,sort,size].forEach(control=>control.onchange=resetPage);
 previous.onclick=()=>{page--;render();};
 next.onclick=()=>{page++;render();};
 list.onclick=event=>{
  const formatId=event.target.closest('button[data-admin-masan]')?.dataset.adminMasan;
  if(formatId){
   picker.value=formatId;
   picker.onchange();
   openFormat.click();
   return;
  }
  const userId=event.target.closest('button[data-admin-user]')?.dataset.adminUser;
  if(userId)void openMember(userId);
 };
 get('admin-go-members').onclick=()=>{section.focus({preventScroll:true});section.scrollIntoView({block:'start'});};
 refreshButton.onclick=async()=>{
  refreshButton.disabled=true;
  try{await refresh();}finally{refreshButton.disabled=false;}
 };
 return {
  setMembers(nextMembers){
   members=nextMembers;
   const approved=members.filter(member=>memberState(member)==='approved').sort(emailOrder);
   picker.replaceChildren(new Option(approved.length?'치료사 이메일 선택':'인증 완료된 치료사가 없습니다',''),
    ...approved.map(member=>new Option(member.email||member.user_id,member.user_id)));
   picker.disabled=!approved.length;
   picker.onchange();
   usageCache.clear();
   metrics.innerHTML=overviewMarkup(members);
   metrics.setAttribute('aria-busy','false');
   render();
  },
 };
}
