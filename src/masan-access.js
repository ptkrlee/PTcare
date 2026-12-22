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
  <p class="helper">허용하면 치료사가 인쇄할 때 기본 양식과 마산의료원 양식 중 선택할 수 있습니다. 추가 운동 추천도 제공됩니다.</p>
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
    const messages={'server-key':'Supabase 서버 관리자 키가 거부되었습니다. Vercel 서버 설정을 확인해 주세요.',login:'로그인 세션을 확인하지 못했습니다. 다시 로그인해 주세요.',forbidden:'관리자 권한이 필요합니다.',lookup:'회원 계정 조회 실패 · 회원 목록을 새로고침해 주세요.',save:'저장 결과를 확인하지 못했습니다. 다시 조회해 주세요.',unavailable:'서버 연결 실패 · 다시 조회해 주세요.',config:'서버의 Supabase 관리자 키 설정을 확인해 주세요.',changed:'다른 창에서 설정이 바뀌었습니다. 다시 조회해 주세요.',therapist:'치료사회원 인증을 먼저 승인하고 저장해 주세요.'};
    status.textContent=messages[result.code]||'양식 권한 조회 실패 ('+response.status+')';
    throw new Error('reported');
   }
   current=check.checked=result.enabled;
   onChange(current&&canStoreRecords(member));
   status.textContent=!canStoreRecords(member)?'인증된 치료사만 사용할 수 있습니다.':(action==='set'?'저장 완료 · ':'')+(current?'기본 · 마산의료원 선택 가능':'기본 양식만 사용')+' · 치료사 화면을 새로고침하면 적용됩니다.';
   check.disabled=!canStoreRecords(member)&&!current;
   button.textContent='양식 권한 저장';
  }catch(err){
   current=null;
   if(err.message!=='reported')status.textContent='서버 응답을 받지 못했습니다. 연결 상태를 확인하고 다시 조회해 주세요.';
   button.textContent='양식 권한 다시 조회';
   button.disabled=false;
  }
 }
 check.onchange=()=>{
  button.disabled=check.checked===current;
  status.textContent=button.disabled?'현재 설정과 같습니다.':(check.checked?'마산의료원 양식 허용':'마산의료원 양식 해제')+' · 양식 권한 저장을 눌러 주세요.';
 };
 button.onclick=()=>run(current===null?'read':'set');
 run('read');
}

export function printFormatPicker(useMasan){
 return `<fieldset class="print-format-choice"><legend>운동기록지 인쇄 양식</legend>
  <label><input type="radio" name="print-format" value="standard" ${useMasan?'':'checked'}>기본 양식</label>
  <label><input type="radio" name="print-format" value="masan" ${useMasan?'checked':''}>마산의료원 양식</label>
 </fieldset>`;
}
