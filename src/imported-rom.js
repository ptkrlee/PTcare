const heading='초기평가지의 실제 측정 각도\n측정 방식과 Full/Limited는 원문에 기재되지 않았습니다.';
const movements=new Map([
 ['shoulder flex.','shoulder-flex'],['shoulder ext.','shoulder-ext'],['shoulder abd.','shoulder-abd'],
 ['shoulder add.','shoulder-add'],['shoulder Ext.Rot','shoulder-er'],['shoulder Int.Rot.','shoulder-ir'],
 ['elbow flex.','elbow-flex'],['elbow ext.','elbow-ext'],['wrist flex.','wrist-flex'],['wrist ext.','wrist-ext'],
 ['hip flex.','hip-flex'],['hip ext.','hip-ext'],['hip abd.','hip-abd'],['hip add.','hip-add'],
 ['knee flex.','knee-flex'],['knee ext.','knee-ext'],['ankle dorsi.','ankle-df'],['ankle plantar.','ankle-pf'],
]);

// Read only the old PTcare import format. An angle does not establish an examination method or a range classification.
export function restoredImportedRomFields(form){
 if(form?.closure||typeof form?.note!=='string')return null;
 const note=form.note.replace(/\r\n/g,'\n');
 if(!note.startsWith(heading+'\n\n'))return null;
 const lines=note.slice(heading.length).trim().split('\n');
 if(lines.length!==movements.size)return null;
 const saved=form.fields??{};
 if(saved['rom-regions']==='skipped')return null;
 const entered=new Set(),fields={...saved},addedRegions=new Set();
 for(const line of lines){
  const match=line.match(/^(.+) · 우 (-?\d{1,3}(?:\.\d)?)° · 좌 (-?\d{1,3}(?:\.\d)?)°$/);
  const movement=movements.get(match?.[1]);
  if(!movement||entered.has(movement))return null;
  entered.add(movement);
  const angles=[Number(match[2]),Number(match[3])];
  if(angles.some(angle=>angle< -180||angle>360))return null;
  for(const [side,index] of [['right',0],['left',1]]){
   const row=`rom-${movement}-${side}`,field=row+'-degrees';
   if(Object.hasOwn(saved,field)||saved[row])continue;
   fields[field]=angles[index];
   addedRegions.add(movement.split('-')[0]);
  }
 }
 if(!addedRegions.size)return null;
 fields['rom-regions']=[...new Set([...(Array.isArray(saved['rom-regions'])?saved['rom-regions']:[]),...addedRegions])];
 return fields;
}

export function restoreImportedRomRecords(store){
 for(const patient of store.documents()){
  if(patient.archived||!patient.sourceNotes?.length||store.read(patient.id)?.dirty)continue;
  if(!patient.visits.some(visit=>restoredImportedRomFields(visit.forms?.rom)))continue;
  store.update(patient.id,current=>{
   for(const visit of current.visits){
    const fields=restoredImportedRomFields(visit.forms?.rom);
    if(fields)visit.forms.rom.fields=fields;
   }
  });
 }
}
