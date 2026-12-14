import test from 'node:test';
import assert from 'node:assert/strict';
import {createAdminUsageHandler} from '../api/admin-usage.js';

const memberId='11111111-1111-4111-8111-111111111111';
const unavailableId='22222222-2222-4222-8222-222222222222';
const privateRows=[{
 updated_at:'2026-12-04T06:00:00Z',
 document:{identity:{name:'가상 대상자 이름'},visits:[
  {forms:{bbs:{answers:{'bbs-0':0}},tug:{fields:{'tug-distance':3}}},chart:{draft:'가상 임상 원문'}},
  {forms:{bbs:{note:'가상 평가 메모'},moca:{}}},
  {forms:{}},
 ]},
}];

async function request({isAdmin,userIds}){
 const calls=[];
 const connect=(_url,_key,options)=>{
  assert.equal(options.global.headers.Authorization,'Bearer admin-session');
  return {rpc(name,args){
   calls.push({name,args});
   return {abortSignal:async signal=>{
    assert.equal(signal.aborted,false);
    if(name==='my_access')return {data:{is_admin:isAdmin}};
    return args.p_owner_id===memberId?{data:privateRows}:{error:{code:'unavailable'}};
   }};
  }};
 };
 const response={
  headers:{},
  setHeader(name,value){this.headers[name]=value;},
  status(code){this.statusCode=code;return this;},
  json(body){this.body=body;return this;},
 };
 await createAdminUsageHandler(connect)({method:'POST',headers:{authorization:'Bearer admin-session'},body:{userIds}},response);
 return {response,calls};
}

test('usage endpoint counts saved activity and does not return clinical documents or invent zeros',async()=>{
 const {response,calls}=await request({isAdmin:true,userIds:[memberId,unavailableId,memberId]});
 assert.equal(response.statusCode,200);
 assert.equal(response.headers['Cache-Control'],'no-store');
 assert.deepEqual(response.body.summaries,{[memberId]:{
  assessments:2,exerciseRecords:1,lastSavedAt:'2026-12-04T06:00:00.000Z',
 }});
 assert.deepEqual(calls.map(call=>call.name),['my_access','admin_patient_records','admin_patient_records']);
 assert.doesNotMatch(JSON.stringify(response.body),/가상|identity|document/);
});

test('usage endpoint checks admin permissions and bounds the requested page',async()=>{
 const denied=await request({isAdmin:false,userIds:[memberId]});
 assert.equal(denied.response.statusCode,403);
 assert.deepEqual(denied.calls.map(call=>call.name),['my_access']);
 const oversized=await request({isAdmin:true,userIds:Array(11).fill(memberId)});
 assert.equal(oversized.response.statusCode,400);
 assert.deepEqual(oversized.calls,[]);
});
