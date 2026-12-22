import {canStoreRecords} from './access-policy.js';

export const canUseMasan=access=>canStoreRecords(access)&&access.masan===true;
export async function readMasan(auth,token,userId){
 try{
  const {data,error}=await auth.getUser(token);
  return !error&&data?.user?.id===userId&&data.user.app_metadata?.ptcare_masan===true;
 }catch{return false;}
}

export function mountMasanAccess(container,member,getAccessToken,onChange){
 if(member.deleted_at)return;
 container.innerHTML=`<h3>마산의료원 운동기록지</h3>
  <p class="helper">체크하면 마산의료원 양식과 추가 운동 추천을 사용합니다. 해제하면 기본 양식으로 돌아갑니다.</p>
  <div class="masan-access-controls"><label class="chart-checkbox"><input type="checkbox" disabled>마산의료원 ver.</label>
  <button type="button" class="button secondary compact" data-inline-action disabled>양식 권한 저장</button></div>
  <p role="status">양식 권한 확인 중…</p>`;
 const check=container.querySelector('input'),button=container.querySelector('button'),status=container.querySelector('[role=status]');
 let current=null;
 async function run(action){
  const enabled=check.checked;
  check.disabled=button.disabled=true;
  status.textContent=action==='set'?'양식 권한 저장 중…':'양식 권한 확인 중…';
  try{
   const response=await fetch('/api/masan-access',{method:'POST',signal:AbortSignal.timeout(10000),
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+getAccessToken()},
    body:JSON.stringify({action,userId:member.user_id,expected:current,enabled})});
   const result=await response.json();
   if(!container.isConnected)return;
   if(!response.ok||typeof result.enabled!=='boolean'){
    const messages={config:'서버의 Supabase 관리자 키 설정을 확인해 주세요.',changed:'다른 창에서 설정이 바뀌었습니다. 다시 조회해 주세요.',therapist:'치료사회원 인증을 먼저 승인하고 저장해 주세요.'};
    throw new Error(messages[result.code]||'양식 권한을 확인하지 못했습니다.');
   }
   current=check.checked=result.enabled;
   onChange(current&&canStoreRecords(member));
   status.textContent=!canStoreRecords(member)?'인증된 치료사만 사용할 수 있습니다.':(action==='set'?'저장 완료 · ':'')+(current?'마산의료원 ver.':'기본 양식')+' · 치료사 화면을 새로고침하면 적용됩니다.';
   check.disabled=!canStoreRecords(member)&&!current;
   button.textContent='양식 권한 저장';
  }catch(err){
   current=null;
   status.textContent=err.message?.includes('주세요')||err.message?.includes('권한')?err.message:'양식 권한을 확인하지 못했습니다.';
   button.textContent='양식 권한 다시 조회';
   button.disabled=false;
  }
 }
 check.onchange=()=>{
  button.disabled=check.checked===current;
  status.textContent=button.disabled?'현재 설정과 같습니다.':(check.checked?'마산의료원 양식':'기본 양식')+'으로 변경하려면 양식 권한 저장을 눌러 주세요.';
 };
 button.onclick=()=>run(current===null?'read':'set');
 run('read');
}
