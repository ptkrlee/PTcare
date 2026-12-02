import {escape as e} from './icons.js';

const clinical=new Set(['rom','mmt','tone']);
const regionId=row=>row.key+'/'+row.id;
const movementId=(row,movement)=>regionId(row)+'/'+movement.id;
const hasMovements=row=>[row.initial,row.final,row.between].some(entry=>entry?.values.some(value=>value.entries));

export function comparisonOutputTree(rows){
 const groups=new Map();
 for(const row of rows){
  if(!groups.has(row.key))groups.set(row.key,{id:row.key,label:row.title});
  if(!clinical.has(row.key))continue;
  const group=groups.get(row.key);
  group.children??=[];
  const region={id:regionId(row),label:row.label};
  if(hasMovements(row)){
   const values=[row.initial,row.final,row.between].flatMap(entry=>entry?.values||[]);
   region.children=[...new Map(values.map(value=>[value.id,{id:movementId(row,value),label:value.label}])).values()];
  }
  group.children.push(region);
 }
 return [...groups.values(),{id:'goals',label:'목표 달성 및 기능 변화'}];
}

export function chosenComparisonRows(rows,excluded){
 return rows.flatMap(row=>{
  if(!clinical.has(row.key))return excluded.has(row.key)?[]:[row];
  if(!hasMovements(row))return excluded.has(regionId(row))?[]:[row];
  const selected={...row};
  for(const side of ['initial','final','between']){
   const entry=row[side];
   if(entry){
    const values=entry.values.filter(value=>!excluded.has(movementId(row,value)));
    selected[side]=values.length?{...entry,values}:null;
   }
  }
  return selected.initial||selected.final||selected.between?[selected]:[];
 });
}

export function renderComparisonOutputTree(container,groups,excluded,onChange){
 const byId=new Map();
 const open=new Set([...container.querySelectorAll('details[open]')].map(node=>node.dataset.reportBranch));
 const markup=(node,depth=0)=>{
  byId.set(node.id,node);
  return `<div class="comparison-option" data-report-option="${e(node.id)}">
    <label><input type="checkbox" data-report-item ${node.children?'':'data-report-leaf'} value="${e(node.id)}"> ${e(node.label)}</label>
    ${node.children?`<details data-report-branch="${e(node.id)}" ${open.has(node.id)?'open':''}>
     <summary>${depth?'동작 선택':'부위 선택'}</summary>
     <div>${node.children.map(child=>markup(child,depth+1)).join('')}</div>
    </details>`:''}
   </div>`;
 };
 container.innerHTML=groups.map(node=>markup(node)).join('');
 const inputs=[...container.querySelectorAll('[data-report-item]')];
 const leaves=node=>node.children?node.children.flatMap(leaves):[node.id];
 function updateChecks(){
  for(const input of inputs){
   const ids=leaves(byId.get(input.value));
   const selected=ids.filter(id=>!excluded.has(id)).length;
   input.checked=selected===ids.length;
   input.indeterminate=selected>0&&selected<ids.length;
  }
 }
 updateChecks();
 container.onchange=event=>{
  const input=event.target;
  if(!input.matches('[data-report-item]'))return;
  for(const id of leaves(byId.get(input.value))){
   if(input.checked)excluded.delete(id);else excluded.add(id);
  }
  updateChecks();
  onChange();
 };
}
