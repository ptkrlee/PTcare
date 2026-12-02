import {execFileSync} from 'node:child_process';
import {expect,test} from '@playwright/test';
import {newForm,newPatient,newVisit} from '../../src/records.js';
import {getAssessment} from '../../src/data.js';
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
 if(count!==null)expect(info).toMatch(new RegExp('Pages:\\s+'+count+'\\b'));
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
 await page.getByRole('button',{name:'운동기록지 회차 일괄 인쇄',exact:true}).click();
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

test('compares measured evaluations across visits and prints a concise A4 summary',async({page,context},testInfo)=>{
 const doc=await setup(page,context,p=>{
  const [initial,middle,final]=p.visits;
  const fields=values=>({...newForm(),fields:values});
  const answered=(id,score)=>({...newForm(),answers:{[id]:score}});
  const fullScore=(key,score,mobility)=>({...newForm(),mobility,answers:Object.fromEntries(getAssessment(key,mobility).items.map(entry=>[entry.id,score(entry)]))});
  const rom=(values)=>fields(Object.fromEntries(values.flatMap(([id,value,mode='AROM'])=>[
   ['rom-'+id,value==='Full'?'Full':'Limited'],['rom-'+id+'-method',mode],
   ...(value==='Full'?[]:[['rom-'+id+'-degrees',value]]),
  ])));
  initial.forms={
   basic:fields({'basic-falls':'2회 이상','basic-pain-rest':0,'basic-pain-activity':7,'basic-fall-context':'실내','basic-pain-sites':['발목']}),
   rom:rom([['shoulder-flex-right',90],['knee-flex-left',80],['ankle-df-left',5],['ankle-df-right',5],['ankle-pf-left',15],['ankle-pf-right',15]]),
   mmt:fields({'mmt-knee-ext-right':'3 (F)','mmt-shoulder-abd-right':'3 (F)'}),
   tone:fields({'tone-elbow-flex-left':'1+'}),
   fac:answered('fac-category',2),
   bbs:fullScore('bbs',()=>0),
   mbi:fullScore('mbi',item=>item.id==='mbi-8'?5:0,'wheelchair'),
   sgds:answered('sgds-0',1),
   sppb:answered('sppb-balance',1),
   tug:fields({'tug-original':16,'tug-aid':'지팡이'}),
   'one-leg':fields({'ols-open-right':4,'ols-open-left-criterion':'passed'}),
   sts:fields({'sts-count':7}),
   circumference:fields({'body-calf-right':29}),
   sarcopenia:fields({'asm-index':5.2}),
   'moca-k':answered('moca-k-trail',1),
   'moca-k2':answered('moca-k2-trail',0),
   'spinal-asymmetry':fields({'sca-cca-1':8,'sca-cca-1-direction':'왼쪽','sca-ndi-1':'2점 · 보통이다'}),
  };
  middle.forms.grip=fields({'grip-right-1':14});
  final.forms={
   basic:fields({'basic-falls':'없음','basic-pain-rest':0,'basic-pain-activity':3}),
   rom:rom([['shoulder-flex-right','Full'],['knee-flex-left',70],['ankle-df-left',15],['ankle-df-right',15],['ankle-pf-left',30],['ankle-pf-right',30,'PROM']]),
   mmt:fields({'mmt-knee-ext-right':'4 (G)','mmt-shoulder-abd-right':'3 (F)'}),
   tone:fields({'tone-elbow-flex-left':'1'}),
   fac:answered('fac-category',4),
   bbs:fullScore('bbs',()=>2),
   mbi:fullScore('mbi',item=>item.options[0].score,'walking'),
   sgds:answered('sgds-0',0),
   tug:fields({'tug-original':20,'tug-aid':'지팡이'}),
   satisfaction:answered('satisfaction-0',5),
  };
 });
 await page.setViewportSize({width:390,height:844});
 await page.evaluate(hash=>location.hash=hash,`/patients/${doc.id}/visits/${doc.visits[2].id}/assessments/fac`);
 await expect(page.locator('.score-card .score-status')).toHaveCSS('color','rgb(229, 237, 247)');
 await expect(page.locator('.score-card .progress-label strong')).toHaveCSS('color','rgb(255, 255, 255)');
 await page.getByRole('button',{name:'평가 결과 일괄 인쇄',exact:true}).click();
 const picker=page.locator('#app-dialog');
 await picker.getByRole('checkbox',{name:'전체 선택'}).uncheck();
 await picker.getByRole('button',{name:'비교 결과 확인 / 인쇄'}).click();

 const result=page.locator('[data-comparison-results]');
 const scores=result.getByRole('region',{name:'총점 및 주요 측정값'});
 const details=result.getByRole('region',{name:'항목별 측정 기록'});
 const initial=page.getByRole('combobox',{name:'초기평가 회차'});
 const final=page.getByRole('combobox',{name:'종료평가 회차'});
 await expect(initial).toHaveValue(doc.visits[0].id);
 await expect(final).toHaveValue(doc.visits[2].id);
 const row=name=>scores.getByRole('row',{name});
 const cells=name=>row(name).getByRole('cell');
 await expect(row(/NRS 안정/)).toContainText('0/10점');
 await expect(cells(/NRS 동작/).first()).toHaveText('7/10점');
 await expect(cells(/NRS 동작/).nth(1)).toHaveText('3/10점');
 await expect(cells(/NRS 동작/).last()).toHaveText('▼ −4점');
 await expect(cells(/NRS 안정/).last()).toHaveText('0점');
 await expect(cells(/^BBS /).first()).toHaveText('0/56점');
 await expect(cells(/^BBS /).nth(1)).toHaveText('28/56점');
 await expect(cells(/^BBS /).last()).toHaveText('▲ +28점');
 await expect(cells(/^BBS /).last().locator('.comparison-favorable')).toHaveCSS('color','rgb(165, 20, 39)');
 await expect(cells(/NRS 동작/).last().locator('.comparison-favorable')).toHaveCount(1);
 await expect(cells(/^TUG /).last()).toHaveText('▲ +4초');
 await expect(cells(/^TUG /).last().locator('.comparison-favorable')).toHaveCount(0);
 await expect(cells(/^SPPB /).first()).toContainText('이전 수기 1/3문항');
 await expect(cells(/^K-MBI /).first()).toContainText('5/90점');
 await expect(cells(/^K-MBI /).last()).toHaveText('조건 다름');
 await expect(cells(/^SGDS-K /).first()).toContainText('부분 1/15문항');
 await expect(cells(/^SGDS-K /).last()).toHaveText('차이 산출 보류');
 await expect(row(/OLS 눈 뜸 · 좌/)).toContainText('30초 이상');
 await expect(row(/^NDI /)).toContainText('2/50점');
 await expect(cells(/만족도/).first()).toHaveText('—');
 await expect(details.getByRole('row',{name:/관절가동범위/})).toContainText('90°');
 const shoulder=details.getByRole('row',{name:/관절가동범위.*어깨관절/});
 await expect(shoulder.locator('.comparison-changed-value')).toContainText('Full');
 await expect(shoulder.getByLabel('제한에서 전범위로 변화')).toHaveText('▲');
 const ankle=details.getByRole('row',{name:'발목관절',exact:false});
 await expect(ankle.getByLabel('가동범위 +10°')).toHaveCount(2);
 await expect(ankle.getByLabel('가동범위 +15°')).toHaveCount(1);
 await expect(ankle.getByLabel('가동범위 +15°')).toHaveCSS('color','rgb(165, 20, 39)');
 await expect(details.getByLabel('가동범위 −10°')).toHaveText('▼ −10°');
 await expect(details.getByLabel('가동범위 −10°')).not.toHaveClass(/comparison-favorable/);
 await expect(details.getByRole('row',{name:/맨손근력검사/})).toContainText('3 (F)');
 await expect(details.getByLabel('근력 등급 상승')).toHaveText('▲');
 await expect(details.getByLabel('수동 저항 등급 하락')).toHaveText('▼');
 await expect(details.getByRole('row',{name:/기초평가/}).getByRole('cell').first().locator('li')).toHaveCount(2);
 await expect(details.getByRole('row',{name:/악력/})).toContainText('중간 기록 · 2회차');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);

 await final.selectOption(doc.visits[1].id);
 await expect(scores.getByRole('columnheader',{name:/종료평가.*2회차/})).toBeVisible();
 await expect(details.getByRole('row',{name:/악력/}).getByRole('cell').last()).toContainText('14 kg');
 await expect(row(/만족도/)).toHaveCount(0);
 await page.reload();
 await expect(final).toHaveValue(doc.visits[1].id);
 await final.selectOption(doc.visits[2].id);
 await page.getByRole('textbox',{name:'통증·관절 기능 변화'}).fill('오른쪽 어깨 움직임이 편해짐');
 await page.getByRole('combobox',{name:'통증·관절 달성 여부'}).selectOption('부분');
 const print=page.getByRole('button',{name:'인쇄 / PDF 저장'});
 const reviewed=page.getByRole('checkbox',{name:'선택한 결과를 검토했습니다'});
 await expect(print).toBeDisabled();
 await page.emulateMedia({media:'print'});
 await expect(page.locator('.comparison-sheet')).toBeHidden();
 await expect(page.locator('.comparison-print-locked')).toBeVisible();
 await page.emulateMedia({media:'screen'});
 await reviewed.check();
 await expect(print).toBeEnabled();
 await page.getByText('출력 항목 선택',{exact:false}).click();
 await page.getByRole('checkbox',{name:/방문운동 서비스 만족도|서비스 만족도/}).uncheck();
 await page.getByRole('checkbox',{name:/근육량/}).uncheck();
 const romChoices=page.locator('[data-report-option="rom"]');
 await romChoices.locator(':scope > details > summary').click();
 const ankleChoice=romChoices.locator('[data-report-option="rom/ankle"]');
 await ankleChoice.locator(':scope > details > summary').click();
 await ankleChoice.getByRole('checkbox',{name:'발바닥굽힘'}).uncheck();
 await expect(ankleChoice.getByRole('checkbox',{name:'발목관절'})).toHaveJSProperty('indeterminate',true);
 await expect(ankle.getByLabel('가동범위 +10°')).toHaveCount(2);
 await expect(ankle.getByText('발바닥굽힘',{exact:true})).toHaveCount(0);
 const mmtChoices=page.locator('[data-report-option="mmt"]');
 await mmtChoices.locator(':scope > details > summary').click();
 await mmtChoices.getByRole('checkbox',{name:'무릎관절',exact:true}).uncheck();
 await expect(details.getByLabel('근력 등급 상승')).toHaveCount(0);
 await expect(mmtChoices.getByRole('checkbox',{name:'맨손근력검사 · MMT',exact:true})).toHaveJSProperty('indeterminate',true);
 await expect(print).toBeDisabled();
 await expect(page.locator('[data-report-status]')).toContainText('검토 대기');
 await reviewed.check();
 await expect(page.locator('[data-report-status]')).toContainText('검토 완료');
 await page.getByRole('textbox',{name:'통증·관절 기능 변화'}).fill('오른쪽 어깨 움직임이 편해짐 · 재확인');
 await expect(print).toBeDisabled();
 await reviewed.check();
 await page.setViewportSize({width:1280,height:900});
 const appearance=()=>page.locator('.comparison-header,.comparison-header h1,.comparison-table thead th,.comparison-score,.comparison-change,.comparison-changed-value').evaluateAll(nodes=>nodes.map(node=>{
  const style=getComputedStyle(node);
  return [style.backgroundImage,style.backgroundColor,style.color,style.fontSize,style.fontWeight];
 }));
 const webAppearance=await appearance();
 expect(webAppearance[0][0]).toContain('linear-gradient');
 await page.emulateMedia({media:'print'});
 expect(await appearance()).toEqual(webAppearance);
 await expect(page.locator('.comparison-sheet')).toHaveCSS('print-color-adjust','exact');
 await expect(page.getByRole('region',{name:'출력 전 치료사 검토'})).toBeHidden();
 await expect(ankle.getByLabel('가동범위 +10°').first()).toHaveCSS('color','rgb(165, 20, 39)');
 await page.emulateMedia({media:'screen'});
 const {path,text}=await printPdf(page,testInfo,null,'assessment-comparison.pdf');
 const pageCount=Number(execFileSync('pdfinfo',[path],{encoding:'utf8'}).match(/^Pages:\s+(\d+)/m)[1]);
 expect(text.split('\f').filter(page=>page.trim())).toHaveLength(pageCount);
 expect(text).not.toContain('5/50점');
 expect(text).not.toContain('ASM 지수');
 expect(text).not.toContain('발바닥굽힘');
 expect(text).toContain('+10°');
 const firstPage=text.split('\f')[0];
 for(const value of ['총점 및 주요 측정값','28/56점','+28점','−4점'])expect(firstPage).toContain(value);
 for(const value of ['초기·종료 평가 비교 결과','7/10','3/10','중간 기록','항목별 측정 기록','목표 달성 및 기능 변화','오른쪽 어깨 움직임이 편해짐','부분']){
  expect(text).toContain(value);
 }
 await page.getByRole('link',{name:'돌아가기'}).click();
 await expect(page.getByRole('heading',{name:'기능적 보행 분류',exact:true})).toBeVisible();
});

test('shows a single measured visit without duplicating it as a final result',async({page,context})=>{
 const doc=await setup(page,context,p=>{
  p.visits[0].forms.tug={...newForm(),fields:{'tug-distance':3,'tug-aid':'지팡이'}};
  p.visits[1].forms['one-leg']={...newForm(),fields:{'ols-open-right':0}};
 });
 await page.evaluate(hash=>location.hash=hash,`/patients/${doc.id}`);
 await page.getByRole('button',{name:'평가 결과 일괄 인쇄',exact:true}).click();
 await page.getByRole('button',{name:'비교 결과 확인 / 인쇄'}).click();
 await expect(page.getByRole('combobox',{name:'초기평가 회차'})).toHaveValue(doc.visits[1].id);
 await expect(page.getByRole('combobox',{name:'종료평가 회차'})).toBeDisabled();
 const table=page.locator('[data-comparison-results] table');
 await expect(table.getByRole('row',{name:/OLS 눈 뜸 · 우/})).toContainText('0초');
 await expect(table.getByRole('row',{name:/OLS 눈 뜸 · 우/}).getByRole('cell').nth(1)).toHaveText('—');
 await expect(table.getByRole('row',{name:/TUG/})).toHaveCount(0);
});

test('keeps print actions discoverable and the chosen visit across therapist screens',async({page,context})=>{
 const doc=await setup(page,context,p=>{
  p.visits[0].forms.bbs={...newForm(),answers:{'bbs-0':0}};
  p.visits[0].chart={serviceDate:p.visits[0].date,subjective:'첫 방문 운동기록'};
  p.visits[2].forms.fac={...newForm(),answers:{'fac-category':3}};
 });
 await page.setViewportSize({width:390,height:844});
 const base=`/patients/${doc.id}`;
 await page.evaluate(hash=>location.hash=hash,base);
 const actions=page.getByRole('region',{name:'결과 인쇄 · PDF'});
 const assessmentPrint=actions.getByRole('button',{name:'평가 결과 일괄 인쇄'});
 const exercisePrint=actions.getByRole('button',{name:'운동기록지 회차 일괄 인쇄'});
 await expect(assessmentPrint).toBeVisible();
 await expect(exercisePrint).toBeVisible();
 await page.getByRole('link',{name:'1회차 BBS 결과지 보기'}).click();
 await expect(page.locator('.result-title h1')).toHaveText('균형 및 낙상 위험 검사');
 await page.goto('/#'+base);

 await page.locator('[data-patient-area=assessments]').click();
 const visitSelect=page.getByRole('combobox',{name:'회차 선택',exact:true});
 await expect(visitSelect).toHaveValue(doc.visits[2].id);
 await expect(visitSelect.locator('option:enabled')).toHaveCount(2);
 await expect(visitSelect.locator(`option[value="${doc.visits[1].id}"]`)).toHaveCount(0);
 await page.locator('[data-tab=bbs]').click();
 await visitSelect.selectOption(doc.visits[0].id);
 await expect(page.locator('#assessment-title')).toContainText('BBS');
 await assessmentPrint.click();
 const picker=page.locator('#app-dialog');
 const bbs=picker.getByRole('checkbox',{name:'균형 및 낙상 위험 검사'});
 const fac=picker.getByRole('checkbox',{name:'기능적 보행 분류'});
 await expect(picker.getByRole('radio',{name:'현재 회차'})).toBeChecked();
 await expect(bbs).toBeChecked();
 await expect(fac).toHaveCount(0);
 await bbs.uncheck();
 await picker.getByRole('radio',{name:'전체 회차'}).check();
 await expect(bbs).not.toBeChecked();
 await expect(fac).toBeChecked();
 await picker.getByRole('button',{name:'인쇄 미리보기'}).click();
 await expect(page.locator('.batch-print-item')).toHaveCount(1);
 await expect(page.locator('.batch-print-item')).toContainText('기능적 보행 분류');
 await page.getByRole('link',{name:'돌아가기'}).click();
 await expect(visitSelect).toHaveValue(doc.visits[0].id);

 await page.locator('[data-patient-area=plan]').click();
 await expect(assessmentPrint).toBeVisible();
 await page.getByRole('link',{name:'A4 계획서 인쇄'}).click();
 await expect(page.getByRole('button',{name:'인쇄 / PDF 저장'})).toBeVisible();
 await page.getByRole('link',{name:'계획서로 돌아가기'}).click();
 await page.locator('[data-patient-area=charting]').click();
 await expect(visitSelect).toHaveValue(doc.visits[0].id);
 await expect(page.locator('[data-chart-field=subjective]')).toHaveValue('첫 방문 운동기록');
 await exercisePrint.click();
 await expect(picker.getByRole('checkbox',{name:/1회차.*치료사 검토 미완료/})).toBeChecked();
 await expect(picker.getByRole('checkbox',{name:/3회차.*운동기록지 미작성/})).not.toBeChecked();
 await picker.getByRole('button',{name:'닫기'}).click();
 for(const width of [320,390,1100]){
  await page.setViewportSize({width,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
});

test('deletes only the selected exercise chart and keeps assessed visit data',async({page,context})=>{
 const doc=await setup(page,context,p=>{
  p.visits[0].forms.bbs={...newForm(),answers:{'bbs-0':0}};
  p.visits[0].chart={serviceDate:p.visits[0].date,subjective:'삭제할 운동 기록'};
  p.visits[1].chart={serviceDate:p.visits[1].date,subjective:'보존할 운동 기록'};
 });
 const base=`/patients/${doc.id}/visits/${doc.visits[0].id}`;
 await page.evaluate(hash=>location.hash=hash,base+'/charting');
 const remove=page.locator('#delete-chart');
 await remove.click();
 await page.getByRole('button',{name:'취소',exact:true}).click();
 await expect(page.locator('[data-chart-field=subjective]')).toHaveValue('삭제할 운동 기록');
 await remove.click();
 await page.locator('#confirm-delete-chart').click();
 await expect(remove).toBeHidden();
 await expect(page.locator('[data-chart-field=subjective]')).toHaveValue('');
 await expect(page.locator('[data-save-status]')).toHaveText('서버 저장 완료');
 await page.reload();
 await expect(remove).toBeHidden();
 await page.getByRole('button',{name:'운동기록지 회차 일괄 인쇄',exact:true}).click();
 const picker=page.locator('#app-dialog');
 await expect(picker.getByRole('checkbox',{name:/1회차.*미작성/})).toBeDisabled();
 await expect(picker.getByRole('checkbox',{name:/2회차.*검토 미완료/})).toBeEnabled();
 await picker.getByRole('button',{name:'닫기'}).click();
 await page.getByRole('combobox',{name:'회차 선택'}).selectOption(doc.visits[1].id);
 await expect(page.locator('[data-chart-field=subjective]')).toHaveValue('보존할 운동 기록');
 await page.evaluate(hash=>location.hash=hash,base+'/assessments/bbs');
 await expect(page.locator('#bbs-0-4')).toBeChecked();
});
