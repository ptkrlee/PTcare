import {assessments,getAssessment} from './data.js';
import {measurementValueValid} from './extra-assessments.js';
import {newForm,newPatient,newVisit} from './records.js';
import {newChart,noteSource} from './charting/engine.js';
import {safePhoto,serviceDefaults} from './charting/service-record.js';
import {restoredImportedRomFields} from './imported-rom.js';

export const patientImportMaxBytes=3700000;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const email=value=>typeof value==='string'?value.trim().toLowerCase():'';
const validDate=value=>{
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value<'1900-01-01'||value>'2100-12-31')return false;
 const date=new Date(value);
 return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;
};
function requireValue(condition,message){if(!condition)throw new Error(message);}
function string(value,label,limit=5000,{required=false}={}){
 const result=value===undefined?'':value;
 requireValue(typeof result==='string'&&result.length<=limit&&(!required||result.trim()),`${label}을 확인해 주세요.`);
 return result.trim();
}

function importedForm(key,input){
 requireValue(Object.hasOwn(assessments,key)&&object(input),'지원하는 평가 양식을 확인해 주세요.');
 requireValue(input.mobility===undefined||['walking','wheelchair'].includes(input.mobility),'이동 평가 방식을 확인해 주세요.');
 const mobility=input.mobility||'walking';
 const assessment=getAssessment(key,mobility);
 const inputAnswers=input.answers??{},inputFields=input.fields??{};
 requireValue(object(inputAnswers)&&object(inputFields),'평가 항목 형식을 확인해 주세요.');
 const answers=Object.fromEntries(Object.entries(inputAnswers).map(([id,value])=>{
  const item=assessment.items.find(item=>item.id===id);
  requireValue(item&&(value==='skipped'||item.options.some(option=>option.score===value)),`${assessment.title} 문항의 점수를 확인해 주세요.`);
  return [id,value];
 }));
 const fields=Object.fromEntries(Object.entries(inputFields).map(([id,value])=>{
  const spec=assessment.fields?.find(field=>field.id===id);
  requireValue(spec&&(value==='skipped'||measurementValueValid(spec,value))&&
   (typeof value!=='string'||value.length<=5000)&&
   (spec.type!=='number'||['number','string'].includes(typeof value)),`${assessment.title} 측정값을 확인해 주세요.`);
  return [id,value];
 }));
 const form={...newForm(),mobility,answers,fields,note:string(input.note,'평가 메모'),comment:string(input.comment,'건의사항')};
 if(key==='rom')form.fields=restoredImportedRomFields(form)??fields;
 return form;
}

function importedPhoto(photo){
 const dimension=value=>Number.isInteger(value)&&value>0&&value<=1280;
 requireValue(object(photo)&&safePhoto(photo.data)&&dimension(photo.width)&&dimension(photo.height),'운동 사진은 1280px 이하의 준비된 JPEG 파일이어야 합니다.');
 return {id:crypto.randomUUID(),data:photo.data,width:photo.width,height:photo.height,
  caption:string(photo.caption,'사진 설명',120),addedAt:new Date().toISOString()};
}

function importedChart(input,date){
 requireValue(object(input),'운동기록지 형식을 확인해 주세요.');
 const photos=input.photos??[];
 requireValue(Array.isArray(photos)&&photos.length<=2,'한 회차에 사진을 최대 2장까지 가져올 수 있습니다.');
 const sourceExercise=string(input.exercise,'원문 운동 내용');
 const draft=string(input.note,'운동 경과기록');
 requireValue(sourceExercise||draft||photos.length,'운동기록지에 가져올 내용이 없습니다.');
 return {...newChart(date),therapist:string(input.therapist,'치료사 이름',60),draft,
  homework:string(input.homework,'운동 과제'),nextPlan:string(input.nextPlan,'다음 계획'),
  serviceRecord:{...serviceDefaults(),sourceExercise,photos:photos.map(importedPhoto)}};
}

export function parsePatientImport(text,account){
 let input;
 try{input=JSON.parse(text);}catch{throw new Error('PTcare 가져오기용 JSON 파일을 선택해 주세요.');}
 requireValue(object(input)&&input.format==='ptcare-patient-import'&&input.version===1&&typeof input.id==='string'&&uuid.test(input.id),'지원하는 PTcare 가져오기 파일이 아닙니다.');
 requireValue(email(account)&&email(input.accountEmail)===email(account),'이 파일에 지정된 PTcare 계정으로 로그인해 주세요.');
 requireValue(object(input.identity)&&validDate(input.identity.birth)&&['','남성','여성'].includes(input.identity.sex??''),'대상자의 생년월일과 성별을 확인해 주세요.');
 const name=string(input.identity.name,'대상자 이름',40,{required:true});
 const dates=input.visits;
 requireValue(Array.isArray(dates)&&dates.length&&dates.every(visit=>object(visit)&&validDate(visit.date)),'회차별 날짜를 확인해 주세요.');
 const sourceNotes=input.sourceNotes??[];
 requireValue(Array.isArray(sourceNotes)&&sourceNotes.every(object),'원문 내용 형식을 확인해 주세요.');
 const patient=newPatient({name,birth:input.identity.birth,sex:input.identity.sex??''},dates[0].date);
 patient.id=input.id.toLowerCase();
 patient.sourceNotes=sourceNotes.map(note=>({title:string(note.title,'원문 제목',150,{required:true}),text:string(note.text,'원문 내용',30000,{required:true})}));
 patient.visits=[...dates].sort((a,b)=>a.date.localeCompare(b.date)).map((entry,index)=>{
  const visit=newVisit(entry.date,index+1);
  requireValue(entry.forms===undefined||object(entry.forms),'회차별 평가 형식을 확인해 주세요.');
  visit.forms=Object.fromEntries(Object.entries(entry.forms??{}).map(([key,value])=>[key,importedForm(key,value)]));
  if(entry.exercise!==undefined)visit.chart=importedChart(entry.exercise,entry.date);
  requireValue(Object.keys(visit.forms).length||visit.chart,'기록이 없는 회차를 확인해 주세요.');
  return visit;
 });
 for(const visit of patient.visits){
  if(visit.chart?.draft)visit.chart.draftSource=noteSource(patient,visit,visit.chart);
 }
 requireValue(new TextEncoder().encode(JSON.stringify(patient)).length<=patientImportMaxBytes,'기록이 대상자별 저장 용량을 초과합니다. 사진 용량을 줄인 파일을 사용해 주세요.');
 return patient;
}

export function isSameImportPatient(a,b){
 const normalize=name=>String(name??'').normalize('NFKC').replace(/\s+/gu,'').toLowerCase();
 return a.identity.birth===b.identity.birth&&normalize(a.identity.name)===normalize(b.identity.name);
}
