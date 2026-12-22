import {test,expect} from '@playwright/test';
import {execFileSync} from 'node:child_process';
import {login,mockCloud} from './mock-cloud.js';
import {newVisit,newPatient} from '../../src/records.js';
import {newChart,newPerformedItem} from '../../src/charting/engine.js';

async function setup(page,context){
 const cloud=mockCloud();
 const target=[...cloud.access.values()][0];
 await cloud.attach(context);
 let grant=true;
 await page.route('**/auth/v1/user',async route=>{
  const token=route.request().headers().authorization.split('.')[1];
  const id=JSON.parse(Buffer.from(token,'base64url')).sub;
  await route.fulfill({json:{id,app_metadata:{ptcare_masan:grant&&target.user_id===id},user_metadata:{ptcare_masan:true}}});
 });
 await page.route('**/api/masan-access',async route=>{
  expect(route.request().headers().authorization).toMatch(/^Bearer /);
  const data=route.request().postDataJSON();
  expect(data.userId).toBe(target.user_id);
  if(data.action==='set')grant=data.enabled;
  await route.fulfill({json:{enabled:grant}});
 });
 await page.addInitScript(()=>{window.print=()=>{};});
 const p=newPatient({name:'양식 테스트',sex:'여성',birth:'1960-10-10'},'2026-10-01');
 p.visits.push(newVisit('2026-10-08',2));
 for(const v of p.visits){
  v.chart=newChart(v.date);
  v.chart.therapist='담당 치료사';
  v.chart.performed=[{...newPerformedItem('MS-03'),reps:'7',sets:'2',reaction:'기록한 반응'}];
  v.chart.context.goals=['하지 근력'];
 }
 cloud.rows.set(p.id,{id:p.id,owner_id:target.user_id,document:p,revision:1});
 return {target,setGrant:value=>grant=value,patient:()=>cloud.rows.get(p.id).document};
}

test('therapist grant switches exercise candidates, draft, single and batch PDF and preserves data after revocation',async({page,context},info)=>{
 const {setGrant,patient}=await setup(page,context);
 await login(page);
 await page.locator('[data-patient-area=charting]').click();
 await expect(page.locator('.masan-editor')).toBeVisible();
 await page.locator('#exercise-group').selectOption('masan');
 await expect(page.locator('[data-add-exercise]')).toHaveCount(58);
 await page.locator('#recommend-plan').click();
 await expect(page.locator('[data-recommend]')).toHaveCount(0);
 await page.locator('#capability').selectOption('bed');
 await page.locator('#safety').selectOption('cleared');
 await page.locator('[data-equipment=bed]').check();
 await page.locator('#recommend-plan').click();
 await expect(page.locator('[data-recommend="MS-03"]')).toHaveCount(1);
 await expect(page.locator('[data-recommend="MS-14"]')).toHaveCount(0);
 await page.locator('#masan-supervised').check();
 await page.locator('#recommend-plan').click();
 await expect(page.locator('[data-recommend="MS-14"]')).toHaveCount(1);
 await page.locator('[data-add-exercise="MS-22"]').click();
 await expect(page.locator('[data-entry-kind=plan][data-entry-field=method]')).toHaveValue(/한쪽씩/);
 await expect(page.locator('[data-masan=short]')).toHaveValue('하지 근력');
 await page.locator('[data-chart-field=beforePain]').fill('0');
 await page.locator('[data-chart-field=nextPlan]').fill('다음 방문 시 확인');
 await page.locator('[data-masan=long]').fill('안전한 이동');
 await page.locator('[data-ms-prompt]').selectOption('2');
 await expect(page.locator('[data-masan=answer]')).toHaveValue(/골반/);
 await page.locator('[data-masan=answer]').fill('실제로 안내한 답변');
 await page.locator('[data-ms-task=lower]').selectOption({index:1});
 await expect(page.locator('[data-masan=lowerDose]')).toHaveValue(/7회/);
 await page.locator('#generate-note').click();
 await expect(page.locator('#note-draft')).toHaveValue(/실제로 안내한 답변/);
 await expect(page.locator('#note-draft')).not.toHaveValue(/한쪽 팔씩/);
 await page.locator('#review-note').click();
 await page.locator('#chart-confirm').click();
 await expect(page.locator('[data-chart-review]')).toHaveText('치료사 검토 완료');
 await expect(page.locator('[data-save-status]')).toHaveText('서버 저장 완료');
 await page.reload();
 await expect(page.locator('[data-masan=answer]')).toHaveValue('실제로 안내한 답변');
 await page.locator('#print-chart-service').click();
 await page.getByLabel('기본 양식',{exact:true}).check();
 await expect(page.locator('.service-print-table')).toHaveCount(1);
 await page.getByLabel('마산의료원 양식',{exact:true}).check();
 const sheet=page.locator('.masan-sheet');
 await expect(sheet.locator('tr')).toHaveCount(15);
 for(const word of ['7회','기록한 반응','안전한 이동','운동 전 NRS 0/10','다음 방문 시 확인','실제로 안내한 답변','담당 치료사','2 회기'])await expect(sheet).toContainText(word);
 await expect(sheet).not.toContainText('한쪽 팔씩');
 await sheet.screenshot({path:info.outputPath('sheet.png')});
 await page.locator('[data-batch-print=exercise]').click();
 await page.locator('[data-batch-all]').check();
 await page.locator('#batch-print-form [type=submit]').click();
 await expect(page.locator('.masan-sheet')).toHaveCount(2);
 await page.getByLabel('기본 양식',{exact:true}).check();
 await expect(page.locator('.service-print-table')).toHaveCount(2);
 await page.getByLabel('마산의료원 양식',{exact:true}).check();
 await expect(page.locator('.masan-sheet')).toHaveCount(2);
 const pdf=info.outputPath('masan.pdf');
 await page.pdf({path:pdf,format:'A4',preferCSSPageSize:true});
 expect(execFileSync('pdfinfo',[pdf],{encoding:'utf8'})).toMatch(/Pages:\s+2\b/);
 expect(execFileSync('pdftotext',[pdf,'-'],{encoding:'utf8'})).toContain('실제로 안내한 답변');
 setGrant(false);
 await page.reload();
 await expect(page.locator('.service-print-table')).toHaveCount(2);
 await expect(page.locator('.masan-sheet')).toHaveCount(0);
 await expect(page.locator(".print-format-choice")).toHaveCount(0);
 expect(patient().visits[1].chart.serviceRecord.masan.answer).toBe('실제로 안내한 답변');
});

test('mobile exercise sheet supports a real chart and individual question while standard users keep the standard library',async({page,context})=>{
 const {setGrant}=await setup(page,context);
 await login(page);
 await page.locator('[data-patient-area=charting]').click();
 await page.setViewportSize({width:390,height:850});
 await page.locator('[data-scroll=service-record]').click();
 await page.locator('[data-masan=question]').fill('오늘 운동은 어떻게 하나요?');
 for(const width of [320,390,768,1280]){
  await page.setViewportSize({width,height:850});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
 await expect(page.locator('[data-save-status]')).toHaveText('서버 저장 완료');
 setGrant(false);
 await page.reload();
 await expect(page.locator('#exercise-group')).toBeVisible();
 await expect(page.locator('.masan-editor')).toHaveCount(0);
 await expect(page.locator('[data-add-exercise]')).toHaveCount(128);
 await expect(page.locator('.performed-entry')).toContainText('발뒤꿈치');
});

test('admin can grant and revoke the format and read the same sheet without changing patient records',async({page,context})=>{
 const {target,setGrant,patient}=await setup(page,context);
 setGrant(false);
 const snapshot=JSON.stringify(patient());
 await login(page,'admin@example.test');
 await page.getByRole('link',{name:'관리자',exact:true}).click();
 await page.locator(`[data-admin-user="${target.user_id}"]`).click();
 const access=page.locator('#masan-access');
 await access.getByRole('checkbox').check();
 await access.getByRole('button').click();
 await expect(access.getByRole('status')).toContainText('저장 완료');
 const record=page.locator('.admin-record');
 await record.locator(':scope > summary').click();
 const first=record.locator(':scope > details').first();
 await first.locator(':scope > summary').click();
 await first.getByText('운동기록지 보기',{exact:true}).click();
 await expect(first.locator('.masan-sheet')).toBeVisible();
 await access.getByRole('checkbox').uncheck();
 await access.getByRole('button').click();
 await expect(first.locator('.service-print-table')).toBeVisible();
 expect(JSON.stringify(patient())).toBe(snapshot);
});

test('mobile admin can open Masan settings at the top and by therapist without requesting charts or audit history',async({page,context},info)=>{
 const {target,setGrant}=await setup(page,context);
 setGrant(false);
 const requests=[];
 page.on('request',request=>{
  if(/\/rpc\/admin_(patient_records|access_history)/.test(request.url()))requests.push(request.url());
 });
 await page.setViewportSize({width:390,height:844});
 await login(page,'admin@example.test');
 await page.getByRole('link',{name:'관리자',exact:true}).click();
 const picker=page.locator('#admin-format-member');
 await expect(picker).toBeEnabled();
 await expect(page.getByRole('heading',{name:'마산의료원 양식 설정'})).toBeInViewport();
 await expect(picker.locator('option')).toHaveCount(4);
 await expect(picker).not.toContainText(/pending@|general@/);
 await expect(page.locator('[data-admin-masan]')).toHaveCount(3);
 await page.locator('.admin-overview').screenshot({path:info.outputPath('overview.png')});
 await picker.selectOption(target.user_id);
 await page.getByRole('button',{name:'양식 설정 열기'}).click();
 const panel=page.locator('#admin-format-panel');
 const check=panel.getByRole('checkbox',{name:'마산의료원 ver.'});
 await expect(check).toBeEnabled();
 await expect(check).toBeInViewport();
 await expect(panel).toContainText(target.email);
 await check.check();
 await panel.getByRole('button',{name:'양식 권한 저장'}).click();
 await expect(panel.getByRole('status')).toContainText('저장 완료');
 await panel.screenshot({path:info.outputPath('settings.png')});
 await picker.selectOption('');
 await expect(check).toHaveCount(0);
 await page.locator(`[data-admin-masan="${target.user_id}"]`).click();
 await expect(check).toBeChecked();
 await expect(check).toBeInViewport();
 for(const width of [320,390,768,1280]){
  await page.setViewportSize({width,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
 await check.uncheck();
 await panel.getByRole('button',{name:'양식 권한 저장'}).click();
 await expect(panel.getByRole('status')).toContainText('저장 완료 · 기본 양식');
 expect(requests).toEqual([]);
});

test('member detail still exposes the format when clinical records cannot be loaded',async({page,context})=>{
 const {target}=await setup(page,context);
 await page.route('**/rpc/admin_patient_records',route=>route.fulfill({status:503,json:{message:'offline'}}));
 await login(page,'admin@example.test');
 await page.getByRole('link',{name:'관리자',exact:true}).click();
 await page.locator(`[data-admin-user="${target.user_id}"]`).click();
 await expect(page.locator('[data-admin-detail-status]')).toContainText('불러오지 못했습니다');
 await expect(page.locator('#admin-detail #masan-access input')).toBeChecked();
 await expect(page.locator('#admin-detail #masan-access input')).toBeEnabled();
});

test('database permission RPC works when Vercel admin credentials are unavailable',async({page,context})=>{
 const {target}=await setup(page,context);
 let granted=false,calls=0;
 await page.route('**/api/masan-access',route=>{calls++;return route.abort();});
 await page.route('**/rpc/admin_masan_access',route=>{
  const {p_user_id,p_enabled,p_expected}=route.request().postDataJSON();
  expect(p_user_id).toBe(target.user_id);
  if(p_enabled!==null){expect(p_expected).toBe(granted);granted=p_enabled;}
  return route.fulfill({json:{enabled:granted}});
 });
 await login(page,'admin@example.test');
 await page.getByRole('link',{name:'관리자',exact:true}).click();
 await page.locator(`[data-admin-masan="${target.user_id}"]`).click();
 await page.locator('#masan-access input').check();
 await page.locator('#masan-access button').click();
 await expect(page.locator('#masan-access')).toContainText('저장 완료');
 expect(granted).toBe(true);
 expect(calls).toBe(0);
});

test('admin sees setup guidance when both database and service credentials are missing',async({page,context})=>{
 const {target}=await setup(page,context);
 await page.route('**/api/masan-access',route=>route.fulfill({status:503,json:{code:'server-key'}}));
 await login(page,'admin@example.test');
 await page.getByRole('link',{name:'관리자',exact:true}).click();
 await page.locator(`[data-admin-masan="${target.user_id}"]`).click();
 await expect(page.getByRole('button',{name:'설정 SQL 복사'})).toBeEnabled();
 await expect(page.locator('#masan-access input')).toBeDisabled();
});
