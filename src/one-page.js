// Keep all content, group tables first, then use the largest scale that fits A4.
const HEIGHT=277*96/25.4-10;
const original=new WeakMap();
function measureForPrint(sheets){
 if(!sheets.length)return;
 if(matchMedia('print').matches){sheets.forEach(fitOnePage);return;}
 // Chrome can deliver beforeprint while screen media is still active, even on a phone.
 const printRules=[],screenRules=[];
 for(const sheet of document.styleSheets){
  try{
   for(const rule of sheet.cssRules){
    if(rule.type!==CSSRule.MEDIA_RULE)continue;
    const media=rule.media.mediaText;
    if(media==='print')printRules.push(...[...rule.cssRules].map(child=>child.cssText));
    else if(/^screen\b/.test(media)){
     screenRules.push([rule.media,media]);
     rule.media.mediaText='not all';
    }
   }
  }catch{/* External font sheets need not be measured. */}
 }
 const style=document.createElement('style');
 style.textContent=printRules.join('\n');
 document.head.append(style);
 try{sheets.forEach(fitOnePage);}
 finally{
  style.remove();
  for(const [media,originalText] of screenRules)media.mediaText=originalText;
 }
}
export function fitOnePage(sheet){
 if(!original.has(sheet))original.set(sheet,{zoom:sheet.style.zoom,width:sheet.style.width});
 const scale=value=>{sheet.style.zoom=String(value);sheet.style.width=(190/value)+'mm';return sheet.getBoundingClientRect().height;};
 if(scale(1)<=HEIGHT)return;
 let low=.02,high=1;
 for(let i=0;i<14;i++){const mid=(low+high)/2;if(scale(mid)<=HEIGHT)low=mid;else high=mid;}
 scale(low);
}
export function restorePage(sheet){const old=original.get(sheet);if(old){sheet.style.zoom=old.zoom;sheet.style.width=old.width;original.delete(sheet);}}
window.addEventListener('beforeprint',()=>measureForPrint(document.querySelectorAll('.one-page-sheet')));
window.addEventListener('afterprint',()=>document.querySelectorAll('.one-page-sheet').forEach(restorePage));

export async function printWhenReady(root,button,drawings=[]){
 if(!button.isConnected||button.disabled)return;
 button.disabled=true;
 try{
  const photos=[...root.querySelectorAll('.one-page-sheet img')];
  await Promise.all([document.fonts.ready,...photos.map(photo=>photo.decode().catch(()=>{})),...drawings]);
  if(button.isConnected)window.print();
 }finally{if(button.isConnected)button.disabled=false;}
}
