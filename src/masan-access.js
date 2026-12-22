import {canStoreRecords} from './access-policy.js';

export const canUseMasan=access=>canStoreRecords(access)&&access.masan===true;
export async function readMasan(auth,token,userId){
 try{
  const {data,error}=await auth.getUser(token);
  return !error&&data?.user?.id===userId&&data.user.app_metadata?.ptcare_masan===true;
 }catch{return false;}
}

export function mountMasanAccess(container,member,getAccessToken,onChange,rpc){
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
   const {data,error,status:http}=await rpc({p_user_id:member.user_id,p_enabled:action==='set'?enabled:null,p_expected:current});
   if(!container.isConnected)return;
   let result=data;
   if(error){
    // Only fall back when the function is absent. Never retry a failed write via a second path.
    if(http!==404||error.code&&error.code!=='PGRST202'){
     status.textContent=error.code==='42501'?'관리자 권한이 필요합니다.':'양식 권한 요청 실패 · 다시 조회해 주세요.';
     throw new Error('reported');
    }
    const response=await fetch('/api/masan-access',{method:'POST',signal:AbortSignal.timeout(10000),
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+getAccessToken()},
    body:JSON.stringify({action,userId:member.user_id,expected:current,enabled})});
    result=await response.json();
    if(!response.ok&&['config','server-key','lookup','unavailable'].includes(result.code)){
     status.textContent='양식 권한 연결이 필요합니다. Supabase에서 전용 SQL을 한 번 실행한 뒤 다시 조회해 주세요.';
     if(!container.querySelector('[data-db-setup]')){
      const setup=document.createElement('div');
      setup.dataset.dbSetup='';
      setup.className='masan-access-controls';
      const link=document.createElement('a');
      link.href='https://github.com/ptkrlee/PTcare/blob/main/supabase/masan-access.sql';
      link.target='_blank';link.rel='noopener noreferrer';link.textContent='설정 SQL 열기';
      const copy=document.createElement('button');
      copy.type='button';copy.className='button secondary compact';copy.textContent='설정 SQL 복사';copy.disabled=true;
      const editor=document.createElement('a');
      editor.href='https://supabase.com/dashboard/project/aqthvdoozeynflbjkhjl/sql/new';
      editor.target='_blank';editor.rel='noopener noreferrer';editor.textContent='PTnote SQL 편집기 열기';
      setup.append(link,copy,editor);
      container.append(setup);
      import('../supabase/masan-access.sql?raw').then(({default:sql})=>{
       copy.disabled=false;
       copy.onclick=async()=>{
        try{await navigator.clipboard.writeText(sql);copy.textContent='복사 완료 · 편집기에 붙여넣고 Run';}
        catch{copy.textContent='설정 SQL 열기에서 직접 복사해 주세요';}
       };
      }).catch(()=>copy.remove());
     }
     throw new Error('reported');
    }
   }
   if(!container.isConnected)return;
   if(typeof result?.enabled!=='boolean'){
    const messages={'server-key':'Supabase 서버 관리자 키가 거부되었습니다. Vercel 서버 설정을 확인해 주세요.',login:'로그인 세션을 확인하지 못했습니다. 다시 로그인해 주세요.',forbidden:'관리자 권한이 필요합니다.',lookup:'회원 계정 조회 실패 · 회원 목록을 새로고침해 주세요.',save:'저장 결과를 확인하지 못했습니다. 다시 조회해 주세요.',unavailable:'서버 연결 실패 · 다시 조회해 주세요.',config:'서버의 Supabase 관리자 키 설정을 확인해 주세요.',changed:'다른 창에서 설정이 바뀌었습니다. 다시 조회해 주세요.',therapist:'치료사회원 인증을 먼저 승인하고 저장해 주세요.'};
    status.textContent=messages[result?.code]||'양식 권한 조회 실패';
    throw new Error('reported');
   }
   container.querySelector('[data-db-setup]')?.remove();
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
