import {masanExercises} from './masan-exercises.js';
import {reviewedExperience,feedbackChoices,matchedCaseFocus} from './case-learning.js';
import {basicSafety} from '../basic-assessment.js';
import {latestAssessments} from '../service-plan.js';
import {criterionState,timedCriterion,bbsTimed} from '../timed-criteria.js';
import {workflowProgress} from '../assessment-workflow.js';
import library from './exercises.json' with {type:'json'};
import {scenarioExercises,scenarioMethods} from './scenario-exercises.js';
import approvedExercises from './approved-exercises.json' with {type:'json'};
import groups from './categories.json' with {type:'json'};
import {formFor} from '../records.js';
import {getAssessment,summarize} from '../data.js';
import {computedMeasurements,measurementValueValid} from '../extra-assessments.js';
export {groups};
export const capabilities=[['bed','침상에서 운동 가능'],['sitting','안정적으로 앉기 가능'],['transfer','도움을 받아 자리 이동 가능'],['standing','지지물을 사용한 서기 가능'],['dynamic','지지하에 동적 서기 가능'],['walking','보조·감독하 실내 보행 가능'],['outdoor','치료사 확인하 실외 활동 가능']];
export const goals=['침상 이동','앉은 균형','일어서기','서기 균형','보행','일상생활','실외 활동','상지 움직임','하지 근력'];
export const equipment=[['bed','안전한 침상'],['chair','고정된 의자'],['support','고정된 지지물'],['band','탄력밴드'],['walker','보행기'],['cane','지팡이'],['wheelchair','휠체어'],['step','낮은 발판'],['rail','난간'],['cup','빈 컵'],['towel','수건'],['floor','안전한 매트·바닥'],['ball','가벼운 공'],['target','고정된 목표표시'],['daily','안전한 생활도구'],['sound','박자 음원·메트로놈'],['obstacle','낮은 고정 장애물']];
const groupGoals={'01':['침상 이동','하지 근력'],'02':['침상 이동','앉은 균형'],'03':['앉은 균형','하지 근력'],'04':['일어서기','하지 근력'],'05':['서기 균형','하지 근력'],'06':['서기 균형','보행'],'07':['보행'],'08':['일상생활'],'09':['실외 활동','보행']};
const baseLevel={'01':0,'02':1,'03':1,'04':3,'05':3,'06':4,'07':5,'08':1,'09':6};
const required={
 '03-08':['band'],'04-04':['chair'],'05-01':['support'],'05-02':['support'],'05-04':['support'],'05-07':['support'],'05-08':['support'],'05-09':['support'],'05-10':['support'],'06-05':['support'],'06-07':['support','step'],'07-01':['walker'],'07-02':['cane'],'08-02':['wheelchair','chair'],'08-03':['support'],'08-06':['cup'],'08-07':['towel'],'09-04':['rail'],
};
const specificLevels={'04-01':1,'04-02':1,'04-03':1,'08-01':2,'08-02':2,'08-03':2,'08-09':3,'08-10':5};
const sidedExercises=new Set(['01-01','01-02','01-03','01-04','01-07','01-08','01-10','02-01','02-02','02-03','02-08','03-03','03-05','03-06','03-07','03-09','05-02','05-06','05-07','06-01','06-04','06-05','06-06','06-07','06-08','06-09','06-10']);
export const exercises=[...library,...scenarioExercises,...approvedExercises].map(item=>({...item,scenario:scenarioMethods[item.id],manualOnly:item.manualOnly??scenarioExercises.some(ex=>ex.id===item.id),bilateral:item.bilateral??sidedExercises.has(item.id),minLevel:item.minLevel??specificLevels[item.id]??baseLevel[item.category],goals:[...groupGoals[item.category],...(/팔|어깨|견갑|컵|세면/.test(item.title)?['상지 움직임']:[])],required:[...((['01','02'].includes(item.category))?['bed']:['03','04'].includes(item.category)?['chair']:[]),...(required[item.id]||[]),...(item.required||[])],prone:['02-07','02-08'].includes(item.id)}));
const combined=[...exercises,...masanExercises];
export const catalogFor=masan=>masan?combined:exercises;
export const equipmentFor=masan=>masan?[...equipment,['pillow','베개'],['gymball','짐볼']]:equipment;
const byId=new Map(combined.map(ex=>[ex.id,ex]));
export const exerciseById=id=>byId.get(id);
export function newChart(serviceDate=''){
 return {version:2,serviceDate,therapist:'',startTime:'',duration:'',subjective:'',beforePain:'',afterPain:'',response:'',homework:'',nextVisitDate:'',nextVisitTime:'',nextPlan:'',noExerciseReason:'',context:{capability:'',goals:[],equipment:[],safety:'',precautions:'',instruction:'',proneAllowed:false,assessmentVisitId:'',useReviewedHistory:true,caseFocus:[]},plan:[],performed:[],draft:'',draftSource:'',generatedAt:null,reviewed:null,history:[]};
}
export function chartFor(visit){const base=newChart(visit.date),saved=visit.chart||{};return {...base,...saved,homework:saved.homework??saved.education??'',context:{...base.context,...saved.context},plan:saved.plan||[],performed:saved.performed||[],history:saved.history||[]};}
export function assessmentBasis(patient,visitId){
 const v=patient.visits.find(visit=>visit.id===visitId);if(!v)return [];
 const keys=new Set(Object.keys(v.forms||{}));if(v.forms?.sarcopenia?.fields?.['asm-chair-5']!==undefined)keys.add('sts');
 return [...keys].flatMap(key=>{const form=formFor(v,key);
  let a;try{a=getAssessment(key,form.mobility);}catch{return [];}if(!a)return [];
  const s=workflowProgress(a,form,summarize(a,form.answers,form.fields));const measures=(a.fields||[]).filter(f=>measurementValueValid(f,form.fields?.[f.id])).map(f=>({title:f.label,value:form.fields[f.id],unit:f.unit||''}));
  for(const field of a.fields||[]){const c=criterionState(field.id,form.fields);if(c.active&&c.valid)measures.push({title:field.label+' · 기준 확인',value:(c.bandLabel||(c.confirmed?timedCriterion(field.id,form.fields).pass:'기준 미충족'))+(c.actual===undefined?' (실제 시간 미입력)':''),unit:''});}
  for(const item of a.items){const rule=bbsTimed[item.id];if(rule)for(const side of rule.bilateral?['right','left']:['']){const id=item.id+'-seconds'+(side?'-'+side:'');if(form.fields[id]!==undefined&&form.fields[id]!==''&&form.fields[id]!=='skipped'&&Number.isFinite(Number(form.fields[id]))&&Number(form.fields[id])>=0&&Number(form.fields[id])<=3600)measures.push({title:item.title+(side?' · '+(side==='right'?'우':'좌'):'')+' 실제 시간',value:form.fields[id],unit:'초'});}}
  if(!s.answered&&!s.skipped&&!measures.length)return [];
  return [{key,title:a.title,visitId:v.id,sequence:v.sequence,date:v.date,total:s.total,max:a.max,complete:s.complete,answered:s.answered,skipped:s.skipped,measures,computed:computedMeasurements(key,form.fields,{birth:patient.identity.birth,date:v.date,visit:v}),items:s.selected.filter(row=>row.option).map(({item,option})=>({id:item.id,title:item.title,score:option.score,max:Math.max(...item.options.map(o=>o.score)),label:option.label})),updatedAt:form.updatedAt}];
 });
}
const deficitGoals={
 'bbs-0':['일어서기'],'bbs-1':['서기 균형'],'bbs-2':['앉은 균형'],'bbs-3':['일어서기'],'bbs-4':['일상생활'],'bbs-7':['서기 균형'],'bbs-10':['보행'],'bbs-11':['보행'],'bbs-13':['서기 균형'],
 'mbi-0':['일상생활'],'mbi-2':['상지 움직임'],'mbi-3':['일상생활'],'mbi-4':['일어서기'],'mbi-5':['일상생활'],'mbi-8':['보행'],'mbi-9':['일상생활'],
};
export function recommend(patient,visit,chart,{masan=false,supervised=false}={}){
 const c=chart.context||{},basis=assessmentBasis(patient,c.assessmentVisitId||visit.id);
 const latestBasic=latestAssessments(patient).find(x=>x.key==='basic');if(latestBasic&&basicSafety(latestBasic.f.fields).length)return {items:[],basis,blocked:'기초평가 안전선별에 추가 확인할 내용이 있습니다. 현재 상태를 확인한 뒤 추천을 검토하세요.'};
 const level=capabilities.findIndex(([key])=>key===c.capability);
 if(c.safety!=='cleared')return {items:[],basis,blocked:c.safety==='concern'?'운동 전 확인이 필요한 증상·제한이 있어 자동 추천을 보류합니다. 상태를 평가하고 필요한 조치를 먼저 확인하세요.':'현재 상태와 운동 제한 여부를 치료사가 확인한 뒤 추천 후보를 만들 수 있습니다.'};
 if(c.precautions?.trim())return {items:[],basis,blocked:'주의·제한사항이 기록되어 있습니다. 자동 추천은 보류하고 치료사가 개별적으로 운동을 검토해 선택하세요.'};
 if(level<0)return {items:[],basis,blocked:'치료사가 직접 확인한 현재 가능한 자세·이동 수준을 선택해 주세요.'};
 const signals=basis.flatMap(b=>b.items.filter(item=>item.score<item.max&&deficitGoals[item.id]).map(item=>({goals:deficitGoals[item.id],reason:`${b.title} · ${item.title}: ${item.score}/${item.max}점 (${item.label})`}))); 
 const experience=reviewedExperience(patient,visit,{enabled:c.useReviewedHistory!==false});
 const candidates=catalogFor(masan).filter(ex=>(!ex.manualOnly||ex.masan&&supervised)&&experience.byExercise.get(ex.id)?.feedback!=='avoid'&&ex.minLevel<=level&&ex.required.every(item=>(c.equipment||[]).includes(item))&&(!ex.prone||c.proneAllowed));
 const ranked=candidates.map(ex=>{
  const matched=(c.goals||[]).filter(goal=>ex.goals.includes(goal));
  const relevant=signals.filter(signal=>signal.goals.some(goal=>ex.goals.includes(goal)));
  const reasons=[...matched.map(goal=>`치료사가 선택한 목표: ${goal}`),...relevant.slice(0,2).map(signal=>signal.reason)];
  const focus=matchedCaseFocus(ex.id,c.caseFocus||[]);if(focus.length)reasons.push('치료사가 선택한 현재 중점과 사례 패턴: '+focus.join(', '));
  const learned=experience.byExercise.get(ex.id);if(learned)reasons.push(`같은 대상자 ${learned.sequence}회차 검토 피드백: ${learned.feedback==='suitable'?'적합': '조정 필요'}`);
  if(ex.masan)reasons.push(ex.manualOnly?'치료사 밀착 보호 및 개별 확인 필요':ex.purpose);
  const score=(ex.masan&&matched.length?2:0)+matched.length*10+Math.min(relevant.length,3)*3+ex.minLevel+Math.min(focus.length,2)*4+(learned?.feedback==='suitable'?3:learned?.feedback==='adjust'?-2:0);
  return {...ex,rank:score,reasons:reasons.length?reasons:[`치료사가 확인한 가능 수준: ${capabilities[level][1]}`]};
 }).sort((a,b)=>b.rank-a.rank||a.id.localeCompare(b.id));
 // Keep variety rather than recommending three variants of a single movement category.
 const selected=[],perGroup=new Map();for(const ex of ranked){if((perGroup.get(ex.category)||0)>=2)continue;selected.push(ex);perGroup.set(ex.category,(perGroup.get(ex.category)||0)+1);if(selected.length===3)break;}
 const additional=masan?ranked.filter(ex=>ex.masan&&!selected.includes(ex)):[];
 return {items:selected,additional,basis,experience:{reviewCount:experience.reviewCount,feedbackCount:experience.feedbackCount,excluded:[...experience.byExercise].filter(([,x])=>x.feedback==='avoid').length,enabled:c.useReviewedHistory!==false},blocked:selected.length?'':'가능 자세에 맞는 도구를 확인해 주세요. 치료사가 목록에서 운동을 직접 선택할 수도 있습니다.'};
}
export const defaultDose=Object.freeze({sets:'3',reps:'10',seconds:'3',minutes:''});
export const sides=[['total','전체 횟수'],['both','좌우 각각'],['left','왼쪽'],['right','오른쪽']];
export function newPlanItem(exerciseId,reasons=[]){
 const ex=exerciseById(exerciseId);
 if(ex?.masan)return {id:crypto.randomUUID(),exerciseId,reasons,sets:'',reps:'',seconds:'',minutes:'',side:ex.bilateral?'both':'total',assistance:'',method:ex.method,cue:ex.cue,memo:''};
 return {id:crypto.randomUUID(),exerciseId,reasons,...defaultDose,side:exerciseById(exerciseId)?.bilateral?'both':'total',assistance:'',method:exerciseById(exerciseId)?.approval?exerciseById(exerciseId).method:'',cue:exerciseById(exerciseId)?.approval?exerciseById(exerciseId).cue:'',memo:''};}
export function newPerformedItem(exerciseId){return {...newPlanItem(exerciseId),method:'',cue:'',sets:'',reps:'',seconds:'',minutes:'',status:'done',reaction:'',stopReason:'',compensation:'',adjustment:'',feedback:''};}
export const doseFields=[['sets','세트','세트',100],['reps','반복','회',1000],['seconds','유지 시간','초',3600],['minutes','시간','분',240]];
export function doseErrors(item){return doseFields.flatMap(([key,label,,max])=>{const value=item[key];if(value===''||value==null)return [];const n=Number(value);return Number.isFinite(n)&&n>0&&n<=max&&(key==='minutes'||key==='seconds'||Number.isInteger(n))?[]:[`${label} 입력을 확인해 주세요.`];});}
export function doseText(item){return doseFields.filter(([key])=>item[key]!==''&&item[key]!=null).map(([key,label,unit])=>`${key==='reps'?({both:'좌우 각 ',left:'왼쪽 ',right:'오른쪽 '}[item.side]||''):key==='sets'?'':label+' '}${item[key]}${unit}`).join(' · ');}
// A single formatter drives live previews, clinical drafts and the service sheet.
// Only actual entered values are narrated; library purposes and planned doses are not findings.
export const noteFormatVersion='2026-10-31.cases.v4';
const cleanText=value=>String(value??'').trim();
const fullSentence=(label,value)=>{const text=cleanText(value);return text?label+text+(/[.!?。]$/.test(text)?'':'.'):'';};
const objectParticle=text=>{const last=text.codePointAt(text.length-1);return last>=0xac00&&last<=0xd7a3?(last-0xac00)%28?'을':'를':':';};
export function performedNarrative(row){
 const title=exerciseById(row.exerciseId)?.title||'운동 항목 확인 필요',status=row.status;
 const extras=[fullSentence('실제 반응: ',row.reaction),fullSentence(status==='notdone'?'미실시 사유: ':'중단 사유: ',row.stopReason),fullSentence('기타사항: ',row.memo),fullSentence('다음 회차 검토: ',feedbackChoices.find(([id])=>id===row.feedback)?.[1])];
 if(!exerciseById(row.exerciseId))return ['운동 항목 확인 필요.',...extras].filter(Boolean).join(' ');
 if(!['done','stopped','notdone'].includes(status))return [title+' · 수행 상태 확인 필요.',...extras].filter(Boolean).join(' ');
 if(status==='notdone')return [title+objectParticle(title)+' 실시하지 않음.',...extras].filter(Boolean).join(' ');
 const valid=key=>!doseErrors({...Object.fromEntries(doseFields.map(([id])=>[id,''])),[key]:row[key]}).length&&row[key]!==''&&row[key]!=null&&cleanText(row[key])!=='';
 const reps=valid('reps')?row.reps:null,sets=valid('sets')?row.sets:null;
 const side={both:reps===null?'양측':'좌우 각',left:'왼쪽',right:'오른쪽'}[row.side]||'';
 const volume=[side,reps!==null?`${reps}회${sets!==null?'씩':''}`:'',sets!==null?`${sets}세트`:'',valid('minutes')?`${row.minutes}분간`:''].filter(Boolean).join(' ');
 const support={'독립 수행':'독립적으로','감독 / 구두 지시':'감독 및 구두 지시하에','접촉 보조':'접촉 보조하에','최소 도움':'최소 도움하에','중등도 도움':'중등도 도움하에','최대 도움':'최대 도움하에'}[row.assistance]||'';
 const action=[title+objectParticle(title),volume,support,status==='stopped'?'시도하였으나 중단함.':'실시함.'].filter(Boolean).join(' ');
 return [action,fullSentence('수행 방법: ',row.method),fullSentence('제공한 단서·설명: ',row.cue),fullSentence('관찰한 보상동작: ',row.compensation),fullSentence('현장 조정: ',row.adjustment),valid('seconds')?`유지시간: ${reps!==null?'회당 ':''}${row.seconds}초.`:'',!support?fullSentence('도움 수준: ',row.assistance):'',...extras,...doseErrors(row)].filter(Boolean).join(' ');
}
export function confirmPlannedPerformance(actual,plan,now=new Date().toISOString()){
 if(actual.status!=='done'||actual.exerciseId!==plan.exerciseId||doseErrors(plan).length)return false;
 for(const field of [...doseFields.map(([key])=>key),'side','assistance','method','cue','memo'])actual[field]=plan[field]??'';
 actual.planConfirmedAt=now;return true;
}
export const exercisePurpose=ex=>{const index=ex.sentence.indexOf(',');return index>=0?ex.sentence.slice(index+1).trim():'';};
export function noteSource(patient,visit,chart){
 return JSON.stringify({noteFormatVersion,...(chart.basicImport?{basicImport:chart.basicImport}:{}),patientId:patient.id,identity:patient.identity,visitId:visit.id,serviceDate:chart.serviceDate,therapist:chart.therapist,startTime:chart.startTime,duration:chart.duration,subjective:chart.subjective,beforePain:chart.beforePain,afterPain:chart.afterPain,response:chart.response,homework:chart.homework??chart.education??'',nextVisitDate:chart.nextVisitDate||'',nextVisitTime:chart.nextVisitTime||'',nextPlan:chart.nextPlan,noExerciseReason:chart.noExerciseReason,context:chart.context,plan:chart.plan,performed:chart.performed,serviceRecord:chart.serviceRecord?{...chart.serviceRecord,photos:(chart.serviceRecord.photos||[]).map(photo=>photo?{id:photo.id,width:photo.width,height:photo.height,caption:photo.caption,addedAt:photo.addedAt}:null)}:null,basis:assessmentBasis(patient,chart.context.assessmentVisitId||visit.id)});
}
export function chartReviewStatus(patient,visit,chart){
 if(!chart.draft?.trim())return 'empty';
 const source=noteSource(patient,visit,chart);
 if(chart.draftSource!==source)return 'stale';
 return chart.reviewed?.source===source&&chart.reviewed.text===chart.draft?'reviewed':'draft';
}
export function chartReviewLabel(state){
 return state==='reviewed'?'치료사 검토 완료':state==='stale'?'치료사 재검토 필요':'치료사 검토 미완료';
}
export function chartIssues(chart){
 const issues=[];
 if(chart.serviceRecord?.status==='미실시'&&chart.performed.some(row=>row.status==='done'))issues.push('서비스 미실시 상태와 실제 실시 운동이 함께 기록되어 있습니다. 상태를 확인해 주세요.');
 for(const [key,label] of [['serviceDate','서비스 날짜'],['nextVisitDate','다음 방문 날짜']])if(chart[key]&&!validDate(chart[key]))issues.push(`${label}를 확인해 주세요.`);
 if(chart.nextVisitTime&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(chart.nextVisitTime))issues.push('다음 방문 시간을 확인해 주세요.');
 for(const [key,label] of [['beforePain','시작 전 통증'],['afterPain','종료 후 통증']])if(chart[key]!==''&&chart[key]!=null&&(!Number.isInteger(Number(chart[key]))||Number(chart[key])<0||Number(chart[key])>10))issues.push(`${label}은 0–10의 정수로 입력해 주세요.`);
 if(chart.duration!==''&&(!Number.isFinite(Number(chart.duration))||Number(chart.duration)<=0||Number(chart.duration)>480))issues.push('실제 서비스 시간을 확인해 주세요.');
 for(const row of [...chart.plan,...chart.performed]){const ex=exerciseById(row.exerciseId);if(!ex){issues.push('확인할 수 없는 운동 항목입니다.');continue;}if(row.status==='notdone')continue;for(const error of doseErrors(row))issues.push(`${ex.title}: ${error}`);}
 return [...new Set(issues)];
}
export function validDate(value){if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;const date=new Date(value+'T00:00:00Z');return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;}
export function buildProgressNote(patient,visit,chart){
 const issues=chartIssues(chart);if(issues.length)return {text:'',issues};
 const clean=value=>String(value??'').trim();
 const lines=['방문운동 경과기록',[chart.serviceDate,visit.sequence?`${visit.sequence}회차`:'',[patient.identity.name,patient.identity.birth?`(${patient.identity.birth})`:''].filter(Boolean).join(' ')].filter(Boolean).join(' · ')];
 const section=(title,rows)=>{const filled=rows.filter(value=>clean(value));if(filled.length)lines.push('',`[${title}]`,...filled);};
 if(clean(chart.therapist))lines.push(`작성자: ${clean(chart.therapist)}`);
 if(chart.startTime||chart.duration)lines.push('서비스: '+[chart.startTime,chart.duration?`${chart.duration}분`:''].filter(Boolean).join(' · '));
 const c=chart.context;
 const pendingBasic=chart.basicImport?.requiresSafetyReview&&c.safety!=='cleared';
 const importedPending=key=>pendingBasic&&chart.basicImport.fields?.includes(key);
 const ability=capabilities.find(([key])=>key===c.capability)?.[1];
 if(chart.basicImport)lines.push(`기본 정보 참고: ${chart.basicImport.sourceSequence}회차 (${chart.basicImport.sourceDate})${pendingBasic?' · 가져온 기본 정보는 이번 방문 재확인 전':''}`);
 section('시작 전 상태',[clean(chart.subjective),chart.beforePain!==''&&chart.beforePain!=null?`시작 전 통증: ${chart.beforePain}/10`:'',clean(c.precautions)?`주의·제한사항: ${clean(c.precautions)}`:'',ability?(importedPending('capability')?'이전 기록의 가능 수준 (재확인 전): ':'')+ability:'',c.goals.length?`목표: ${c.goals.join(', ')}`:'',c.equipment.length?`${importedPending('equipment')?'이전 기록의 도구 (재확인 전)':'확인한 도구'}: ${equipmentFor(true).filter(([key])=>c.equipment.includes(key)).map(([,label])=>label).join(', ')}`:'',c.safety==='cleared'?'치료사가 현재 운동 제한 및 새로운 이상 증상이 없음을 확인함.':c.safety==='concern'?'증상 또는 제한이 있어 확인 필요.':'',c.proneAllowed?'엎드린 자세 운동 가능함을 확인함.':'',clean(c.instruction)]);
 const basis=assessmentBasis(patient,c.assessmentVisitId||visit.id);
 section('참고 평가',basis.flatMap(b=>`${b.sequence}회차 (${b.date}) · ${b.title}: ${b.max===null?b.measures.map(m=>`${m.title} ${Array.isArray(m.value)?m.value.join(', '):m.value}${m.unit}`).join(' / '):[b.answered?`${b.complete?'총점':'미완료 부분 점수'} ${b.total}/${b.max}점 · ${b.answered}항목 평가`:'',b.skipped?`미평가 ${b.skipped}항목`:''].filter(Boolean).join(' · ')}`+(b.computed?.length?'\n'+b.computed.filter(row=>!['미측정','계산 전'].includes(row.value)&&!row.value.startsWith('점수 미확정')&&!/입력하세요|선택해 주세요|조건을 확인하면/.test(row.value)).map(row=>`${row.label}: ${row.value}`).join('\n'):'')));
 const plans=chart.plan.filter(row=>!chart.performed.some(actual=>actual.exerciseId===row.exerciseId));
 section('운동 계획',plans.flatMap((row,i)=>{const ex=exerciseById(row.exerciseId);return [`${i+1}. ${ex.title}`,...[exercisePurpose(ex),doseText(row),clean(row.assistance)?`도움 수준: ${clean(row.assistance)}`:'',clean(row.method)?`수행 방법: ${clean(row.method)}`:'',clean(row.cue)?`제공할 단서·설명: ${clean(row.cue)}`:'',clean(row.memo)].filter(Boolean).map(text=>'   '+text)];}));
 section('실제 수행 운동',chart.performed.map((row,i)=>`${i+1}. ${performedNarrative(row)}`));
 section('운동 미실시 / 제한 사유',[clean(chart.noExerciseReason)]);
 section('실제 반응 · 관찰',[clean(chart.response),chart.afterPain!==''&&chart.afterPain!=null?`종료 후 통증: ${chart.afterPain}/10`:'']);
 section('운동과제 (운동숙제)',[clean(chart.homework??chart.education)]);
 section('다음 방문 계획',[[chart.nextVisitDate,chart.nextVisitTime].filter(Boolean).join(' '),clean(chart.nextPlan)]);
 return {text:lines.join('\n'),issues:[]};
}
export function canReview(patient,visit,chart){const issues=chartIssues(chart);if(!chart.draft.trim())issues.push('먼저 경과기록 초안을 만들어 주세요.');if(chart.draftSource!==noteSource(patient,visit,chart))issues.push('입력이나 참고 평가가 바뀌었습니다. 초안을 다시 생성해 확인해 주세요.');if(!chart.therapist.trim())issues.push('검토할 치료사 성명을 입력해 주세요.');return [...new Set(issues)];}
