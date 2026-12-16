export const STORAGE_PREFIX='ptcare-records-v1:';
const copy=value=>JSON.parse(JSON.stringify(value));
const now=()=>new Date().toISOString();
const quotaExceeded=error=>error?.name==='QuotaExceededError'||error?.name==='NS_ERROR_DOM_QUOTA_REACHED';
function browserStorage(){try{return globalThis.localStorage;}catch{return null;}}
export function newVisit(date,sequence=1){return {id:crypto.randomUUID(),sequence,date,createdAt:now(),updatedAt:now(),forms:{},note:''};}
export function newPatient(identity,date){const id=crypto.randomUUID();return {schemaVersion:1,id,identity:{name:'',birth:'',sex:'',...identity},createdAt:now(),updatedAt:now(),archived:false,visits:[newVisit(date)]};}
export function newForm(){return {answers:{},fields:{},drawings:{},answeredAt:{},mobility:'walking',comment:'',note:'',updatedAt:now()};}
export function formFor(visit,key){
 const form=visit.forms[key]||newForm();
 if(key==='tug'){const fields={'tug-distance':'3',...form.fields};if(fields['tug-manual-protocol']==='기타 수동 과제')fields['tug-manual-protocol']='기타 신체 과제';return {...form,fields};}
 if(key==='sts'&&form.fields?.['sts-five-time']===undefined){const legacy=visit.forms.sarcopenia?.fields?.['asm-chair-5'];if(legacy!==undefined)return {...form,fields:{...form.fields,'sts-five-time':legacy}};}
 return form;
}
export class RecordStore{
 constructor(owner,backend,storage=browserStorage()){
  this.owner=owner;this.backend=backend;this.storage=storage;this.prefix=STORAGE_PREFIX+owner+':';this.memory=new Map();this.listeners=new Set();this.running=null;this.timer=null;this.active=true;this.error='';this.cacheFailures=new Set();this.loading=true;
  this.loadExternal();
 }
 get cacheError(){return this.cacheFailures.size>0;}
 onChange(fn){this.listeners.add(fn);return ()=>this.listeners.delete(fn);}
 emit(){if(this.active)for(const fn of this.listeners)fn();}
 key(id){return this.prefix+id;}
 read(id){return this.memory.get(id);}
 documents(){return [...this.memory.values()].map(r=>r.document).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));}
 dirty(){return [...this.memory.values()].filter(r=>r.dirty);}
 cacheKeys(){
  const keys=[];
  try{for(let i=0;i<this.storage?.length;i++){const key=this.storage.key(i);if(key?.startsWith(this.prefix))keys.push(key);}}catch{}
  return keys;
 }
 readCache(id){
  try{const record=JSON.parse(this.storage?.getItem(this.key(id))??null);return record?.document?.id===id?record:null;}
  catch{return null;}
 }
 cacheRecord(record,replacedChangeId){
  const id=record.document.id,key=this.key(id),value=JSON.stringify(record);
  const previous=this.readCache(id);
  const acknowledged=changeId=>changeId===record.changeId||replacedChangeId!==null&&changeId===replacedChangeId;
  if(!record.dirty&&previous?.dirty&&!acknowledged(previous.changeId))return false;
  try{this.storage.setItem(key,value);return true;}
  catch(error){
   if(record.dirty&&quotaExceeded(error)){
    // Clear only this account's replaceable server copies to make room for an unsynced draft.
    for(const candidate of this.cacheKeys()){
     if(candidate===key||this.readCache(candidate.slice(this.prefix.length))?.dirty!==false)continue;
     try{this.storage.removeItem(candidate);this.storage.setItem(key,value);return true;}
     catch(retryError){if(!quotaExceeded(retryError))break;}
    }
   }
   // A failed clean write must not leave the already-acknowledged draft queued on reload.
   const cached=this.readCache(id);
   if(!record.dirty&&cached&&acknowledged(cached.changeId)){try{this.storage.removeItem(key);}catch{}}
   return false;
  }
 }
 write(record,{replacedChangeId=null}={}){
  const id=record.document.id;
  this.memory.set(id,record);
  if(this.cacheRecord(record,replacedChangeId)||!record.dirty)this.cacheFailures.delete(id);
  else this.cacheFailures.add(id);
 }
 update(id,mutator){
  let base=this.read(id);
  // Re-read the newest durable local state before every mutation, preserving edits from another tab.
  const local=this.readCache(id);
  if(local&&!this.cacheFailures.has(id)&&(!base||local.revision>=base.revision&&local.document.updatedAt>=base.document.updatedAt))base=local;
  if(!base)throw new Error('대상자 기록을 찾을 수 없습니다.');
  const record=copy(base);mutator(record.document);record.document.updatedAt=now();record.dirty=true;
  record.changeId=crypto.randomUUID();record.error='';this.write(record);this.emit();this.schedule();return record.document;
 }
 create(document){if(this.loading)throw new Error('대상자 목록을 불러온 후 다시 시도해 주세요.');this.write({document,revision:0,changeId:crypto.randomUUID(),dirty:true,conflict:false});this.emit();this.schedule();return document;}
 schedule(){clearTimeout(this.timer);if(this.active)this.timer=setTimeout(()=>this.sync(),500);}
 async refresh(){
  try{
   const rows=await this.backend.list();if(!this.active)return;
   this.loadExternal();
   for(const row of rows){const local=this.read(row.id);if(!local?.dirty&&(!local||row.revision>=local.revision))this.write({document:row.document,revision:row.revision,changeId:row.last_change_id,dirty:false,conflict:false});}
   this.error='';
  }catch{this.error='서버 연결 실패. 기기에 남은 기록을 표시합니다. 연결 후 다시 동기화하세요.';}
  finally{this.loading=false;this.emit();}
 }
 async sync(){
  if(!this.active)return;if(this.running)return this.running;
  const work=async()=>{
   // A tab that waited for a Web Lock must reload the latest local revisions.
   this.loadExternal();
   for(const initial of this.dirty()){
    if(!this.active)break;const sent=copy(this.read(initial.document.id));if(sent.conflict)continue;
    try{
     const row=await this.backend.save(sent);if(!this.active)break;
     let latest=this.read(row.id);
     const durable=this.readCache(row.id);
     if(durable&&!this.cacheFailures.has(row.id)&&durable.revision>=latest.revision&&durable.document.updatedAt>=latest.document.updatedAt)latest=durable;
     const unchanged=latest.changeId===sent.changeId;
     this.write({...latest,document:unchanged?row.document:latest.document,revision:row.revision,dirty:!unchanged,conflict:false,error:''});
     this.error='';
    }catch(error){
     const latest=this.read(sent.document.id);
     if(error.code==='40001'){this.write({...latest,conflict:true});this.error='다른 기기의 변경과 충돌했습니다. 두 기록을 확인하고 복구해 주세요.';}
     else {this.error='서버에 아직 저장하지 못했습니다. 연결 상태를 확인하고 다시 동기화해 주세요.';if(error.code==='P0001')this.error=error.message;if(error.code==='42501'||error.code==='28000')this.error='로그인 또는 기록 접근 권한을 확인해 주세요.';}
     break;
    }
    this.emit();
   }
  };
  this.running=(async()=>{
   try{if(globalThis.navigator?.locks)await navigator.locks.request('ptcare-sync:'+this.owner,work);else await work();}
   finally{this.running=null;this.emit();if(this.active&&this.dirty().some(r=>!r.conflict)&&!this.error)this.schedule();}
  })();return this.running;
 }
 loadExternal(){
  for(const key of this.cacheKeys()){
   const id=key.slice(this.prefix.length),value=this.readCache(id),current=this.read(id);
   if(value&&!this.cacheFailures.has(id)&&(!current||value.revision>=current.revision&&value.document.updatedAt>=current.document.updatedAt))this.memory.set(id,value);
  }
 }
 async conflictCopy(id){
  const local=this.read(id);if(!local?.conflict)return;
  const doc=copy(local.document);doc.id=crypto.randomUUID();doc.identity.name+=' (기기 복구본)';doc.updatedAt=now();
  this.create(doc);
  // Keep the conflicted draft until the new copy is on disk or acknowledged by the server.
  const rows=await this.backend.list();const row=rows.find(r=>r.id===id);
  await this.sync();
  if(!this.active)return;
  if(this.cacheFailures.has(doc.id))throw new Error('복구본을 아직 저장하지 못했습니다.');
  if(row)this.write({document:row.document,revision:row.revision,changeId:row.last_change_id,dirty:false,conflict:false},{replacedChangeId:local.changeId});
  this.emit();return doc.id;
 }
 clearCache(){for(const key of this.cacheKeys())this.storage.removeItem(key);this.memory.clear();this.cacheFailures.clear();}
 stop(){this.active=false;clearTimeout(this.timer);this.listeners.clear();}
}
