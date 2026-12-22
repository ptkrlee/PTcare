import test from 'node:test';
import assert from 'node:assert/strict';
import {createMasanHandler} from '../api/masan-access.js';
import {canUseMasan,readMasan} from '../src/masan-access.js';
import {newPatient} from '../src/records.js';
import {newChart,newPlanItem,newPerformedItem,recommend,equipmentFor,catalogFor,noteSource} from '../src/charting/engine.js';
import {masanExercises} from '../src/charting/masan-exercises.js';
import {conversations} from '../src/charting/masan-questions.js';
import {masanData,masanSheet,generateMasanNote} from '../src/charting/masan-record.js';

const userId='11111111-2222-3333-4444-555555555555';
const grant={action:'set',userId,enabled:true,expected:false};
const therapist={approved:true,member_type:'therapist'};
function setup({admin=true,member=therapist,enabled=false,banned_until,secret='private'}={}){
 const changes=[];
 const user={id:userId,app_metadata:{ptcare_masan:enabled},banned_until};
 const handler=createMasanHandler((url,key,options)=>{
  if(key!=='private')return {rpc:async name=>{
   if(name==='admin_therapists')return {data:[{user_id:userId,...member}]};
   assert.equal(name,'my_access');
   assert.equal(options.global.headers.Authorization,'Bearer caller');
   return {data:{is_admin:admin}};
  }};
  return {
   auth:{admin:{
    getUserById:async id=>({data:{user:id===userId?user:null}}),
    updateUserById:async (id,attrs)=>{changes.push([id,attrs]);Object.assign(user,attrs);return {data:{user}};},
   }},
   from:table=>({select:()=>({eq:(key,id)=>({single:async()=>({data:table==='therapist_access'&&key==='user_id'&&id===userId?member:null})})})}),
  };
 },{SUPABASE_SERVICE_ROLE_KEY:secret});
 const send=async(body,authorization='Bearer caller')=>{
  const res={setHeader(){},status(code){this.code=code;return this;},json(value){return [this.code,value];}};
  return handler({method:'POST',body,headers:{authorization}},res);
 };
 return {send,changes};
}

test('only admins may change the dedicated flag, reject stale state and revoke even after suspension',async()=>{
 const {send,changes}=setup();
 assert.deepEqual(await send({userId,action:'read'}),[200,{enabled:false}]);
 assert.deepEqual(await send(JSON.stringify({...grant,role:'admin'})),[200,{enabled:true}]);
 assert.deepEqual(await send(grant),[409,{code:'changed'}]);
 assert.deepEqual(changes,[[userId,{app_metadata:{ptcare_masan:true}}]]);
 const suspended=setup({enabled:true,member:{...therapist,approved:false},banned_until:'2999-01-01'});
 assert.deepEqual(await suspended.send({...grant,enabled:false,expected:true}),[200,{enabled:false}]);
});
test('invalid or unauthorized requests never write metadata',async()=>{
 for(const options of [{admin:false},{member:{...therapist,approved:false}},{member:{...therapist,member_type:'general'}},{banned_until:'2999-01-01'},{secret:''}]){
  const {send,changes}=setup(options);
  assert.equal((await send({...grant,is_admin:true}))[0],options.secret===''?503:403);
  assert.equal(changes.length,0);
 }
 const {send,changes}=setup();
 assert.equal((await send(grant,''))[0],401);
 for(const body of ['{',{...grant,expected:null},{...grant,enabled:'true'},{...grant,userId:''}])assert.equal((await send(body))[0],400);
 assert.equal(changes.length,0);
});
test('editable user metadata, stale identity, general accounts and missing approval cannot enable the format',async()=>{
 const read=(id,flag)=>readMasan({getUser:async()=>({data:{user:{id,user_metadata:{ptcare_masan:true},app_metadata:{ptcare_masan:flag}}}})},'token',userId);
 assert.equal(await read(userId,undefined),false);
 assert.equal(await read('another',true),false);
 assert.equal(await read(userId,true),true);
 assert.equal(canUseMasan({...therapist,masan:true,member_type:'general'}),false);
 assert.equal(canUseMasan({...therapist,masan:true,approved:false}),false);
});
function sample(){
 const p=newPatient({name:'예시',birth:'1950-01-01',sex:'남성'},'2026-10-01');
 const v=p.visits[0],c=v.chart=newChart(v.date);
 return {p,v,c};
}
test('58 unique movements available under matching conditions only, without preset dosage',()=>{
 const {p,v,c}=sample();
 assert.equal(masanExercises.length,58);
 assert.equal(new Set(catalogFor(true).map(x=>x.id)).size,catalogFor(false).length+58);
 assert.equal(new Set(conversations.map(([q])=>q)).size,16);
 Object.assign(c.context,{capability:'outdoor',equipment:equipmentFor(true).map(([k])=>k)});
 const candidates=options=>{const r=recommend(p,v,c,options);return [...r.items,...(r.additional||[])].filter(x=>x.masan);};
 assert.equal(candidates({masan:true,supervised:true}).length,0);
 c.context.safety='cleared';
 assert.equal(candidates({}).length,0);
 assert.equal(candidates({masan:true}).some(x=>x.manualOnly),false);
 const all=candidates({masan:true,supervised:true});
 assert.deepEqual(all.map(x=>x.id).sort(),masanExercises.map(x=>x.id).sort());
 for(const ex of all){
  const plan=newPlanItem(ex.id);
  assert.equal(plan.method,ex.method);
  assert.equal(plan.sets+plan.reps+plan.minutes+plan.seconds,'');
 }
});
test('export separates planned, stopped and skipped actions and keeps imported fields after generating a note',()=>{
 const {p,v,c}=sample();
 c.plan=[newPlanItem('MS-03')];
 c.performed=[{...newPerformedItem('MS-02'),status:'notdone',reps:'88'},{...newPerformedItem('MS-04'),status:'stopped',stopReason:'휴식 요청'}];
 c.serviceRecord={sourceExercise:'기존 수행 기록'};
 c.draft='원문 예시\n\n질의사항\n이전 질문\n\n답변\n이전 답변';
 c.homework='상지운동\n첫 과제\n하지운동\n둘째 과제';
 c.subjective='<script>';
 generateMasanNote(p,v,c);
 assert.doesNotMatch(c.draft,/한쪽 발뒤꿈치|88회|호전/);
 for(const str of ['기존 수행 기록','실시하지 않음','중단함','휴식 요청','이전 질문','이전 답변'])assert.ok(c.draft.includes(str));
 const m=masanData(p,v,c);
 assert.deepEqual(m.tasks.map(t=>t.action),['첫 과제','둘째 과제',undefined]);
 const html=masanSheet(p,v,c);
 assert.match(html,/&lt;script&gt;/);
 assert.doesNotMatch(html,/<script>/);
});
test('a review of a separately edited draft does not mark the automatic sheet as reviewed',()=>{
 const {p,v,c}=sample();
 generateMasanNote(p,v,c);
 c.draftSource=noteSource(p,v,c);
 c.reviewed={source:c.draftSource,text:c.draft};
 assert.match(masanSheet(p,v,c),/치료사 검토 완료/);
 c.draft+='\n별도로 수정한 내용';
 c.reviewed.text=c.draft;
 assert.match(masanSheet(p,v,c),/운동기록지 별도 확인 필요/);
});
