import {execFileSync} from 'node:child_process';
import {expect,test} from '@playwright/test';
import {newForm,newPatient,newVisit} from '../../src/records.js';
import {login,mockCloud} from './mock-cloud.js';

async function setup(page,context,prepare){
 const cloud=mockCloud();
 const doc=newPatient({name:'일괄 인쇄 테스트',birth:'1960-01-01'},'2026-11-01');
 doc.visits.push(newVisit('2026-11-11',2),newVisit('2026-12-01',3));
 await prepare(doc);
 const {user_id:owner_id}=[...cloud.access.values()].find(member=>member.email==='therapist@example.test');
 cloud.rows.set(doc.id,{id:doc.id,owner_id,document:doc,revision:1});
 await cloud.attach(context);
 await page.addInitScript(()=>{window.printCalls=0;window.print=()=>{window.printCalls++;};});
 await login(page);
 return doc;
}

async function printPdf(page,testInfo,count,fileName){
 await page.getByRole('button',{name:'인쇄 / PDF 저장'}).click();
 await expect.poll(()=>page.evaluate(()=>window.printCalls)).toBe(1);
 await page.emulateMedia({media:'print'});
 const path=testInfo.outputPath(fileName);
 await page.pdf({path,format:'A4',preferCSSPageSize:true});
 const info=execFileSync('pdfinfo',[path],{encoding:'utf8'});
 expect(info).toMatch(new RegExp('Pages:\\s+'+count+'\\b'));
 expect(info).toMatch(/Page size:.*A4/);
 await page.emulateMedia({media:'screen'});
 return {path,text:execFileSync('pdftotext',[path,'-'],{encoding:'utf8'})};
}

test('selects exercise visits and prints only the chosen service records in one PDF',async({page,context},testInfo)=>{
 const doc=await setup(page,context,p=>{
  for(const [index,visit] of p.visits.entries()){
   visit.chart={serviceDate:visit.date,therapist:'테스트 치료사',subjective:['첫 회차 확인','제외할 회차 메모','셋째 회차 확인'][index]};
  }
 });
 await page.evaluate(hash=>location.hash=hash,`/patients/${doc.id}/visits/${doc.visits[2].id}/charting`);
 await page.getByRole('button',{name:'회차 일괄 인쇄',exact:true}).click();
 const picker=page.locator('#app-dialog');
 await expect(picker.getByRole('checkbox',{name:/3회차/})).toBeChecked();
 await picker.getByRole('checkbox',{name:/1회차/}).check();
 await expect(picker.locator('[data-batch-count]')).toHaveText('2개 선택');
 await picker.getByRole('button',{name:'인쇄 미리보기'}).click();
 await expect(page.locator('.batch-print-item')).toHaveCount(2);
 const {text}=await printPdf(page,testInfo,2,'exercise-batch.pdf');
 expect(text).toContain('첫 회차 확인');
 expect(text).toContain('셋째 회차 확인');
 expect(text).not.toContain('제외할 회차 메모');
 await page.getByRole('link',{name:'돌아가기'}).click();
 await expect(page.locator('#chart-visit-select')).toHaveValue(doc.visits[2].id);
});

test('prints all or checked recorded assessments in the visit with photos and drawings',async({page,context},testInfo)=>{
 const image=await page.evaluate(()=>{
  const canvas=document.createElement('canvas');
  canvas.width=32;
  canvas.height=32;
  canvas.getContext('2d').fillRect(0,0,32,32);
  return canvas.toDataURL('image/jpeg');
 });
 const doc=await setup(page,context,p=>{
  const [first,second]=p.visits;
  first.forms={
   bbs:{...newForm(),answers:{'bbs-0':0}},
   mbi:newForm(),
   'spinal-asymmetry':{...newForm(),measurementPhotos:{'sca-cca-1':{data:image}}},
   'moca-k':{...newForm(),drawings:{'1':[[[25,25],[200,200]]]}},
  };
  second.forms.satisfaction={...newForm(),answers:{'satisfaction-0':3}};
 });
 await page.setViewportSize({width:390,height:844});
 await page.evaluate(hash=>location.hash=hash,`/patients/${doc.id}/visits/${doc.visits[0].id}/assessments/bbs`);
 await page.getByRole('button',{name:'평가 결과 일괄 인쇄',exact:true}).click();
 const picker=page.locator('#app-dialog');
 await expect(picker.getByRole('checkbox')).toHaveCount(4);
 await expect(picker.getByRole('checkbox',{name:'전체 선택'})).toBeChecked();
 await expect(picker.getByText('일상생활 수행 능력',{exact:true})).toHaveCount(0);
 await picker.getByRole('checkbox',{name:'전체 선택'}).uncheck();
 await expect(picker.getByRole('button',{name:'인쇄 미리보기'})).toBeDisabled();
 await picker.getByRole('checkbox',{name:'전체 선택'}).check();
 await picker.getByRole('checkbox',{name:/균형 및 낙상 위험 검사/}).uncheck();
 await picker.getByRole('button',{name:'인쇄 미리보기'}).click();
 await expect(page.locator('.batch-print-item')).toHaveCount(2);
 await expect(page.locator('.batch-print-item .spinal-result-photo img')).toHaveCount(1);
 await expect(page.locator('.batch-print-item canvas')).toHaveCount(1);
 const {path,text}=await printPdf(page,testInfo,2,'assessment-batch.pdf');
 expect(text).toContain('척추비대칭평가');
 expect(text).toContain('MoCA');
 expect(text).not.toContain('균형 및 낙상 위험 검사');
 const images=execFileSync('pdfimages',['-list',path],{encoding:'utf8'});
 expect(images).toMatch(/^\s*1\s+\d+\s+image/m);
 expect(images).toMatch(/^\s*2\s+\d+\s+image/m);

 await page.getByRole('link',{name:'돌아가기'}).click();
 await page.getByRole('link',{name:'회차 목록',exact:true}).click();
 await page.getByRole('button',{name:'평가 결과 일괄 인쇄',exact:true}).click();
 await expect(picker.getByRole('checkbox')).toHaveCount(5);
 await expect(picker.getByRole('checkbox',{name:'방문운동 서비스 만족도'})).toBeChecked();
});
