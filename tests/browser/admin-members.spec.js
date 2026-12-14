import {expect,test} from '@playwright/test';
import {login,mockCloud} from './mock-cloud.js';
import {summarizeMemberUsage} from '../../src/admin-usage.js';

test('admin sees membership totals and pages, filters and opens saved usage',async({page,context})=>{
 const cloud=mockCloud();
 for(let index=0;index<7;index++){
  const id=crypto.randomUUID();
  cloud.access.set(id,{user_id:id,email:`added-${index}@example.test`,member_type:index<4?'general':'therapist',
   approved:index===5,deleted_at:index===6?'2026-12-02T00:00:00Z':null,patient_limit:1,visit_limit:8});
 }
 const therapistId='11111111-1111-4111-8111-111111111111';
 const patientId=crypto.randomUUID();
 cloud.rows.set(patientId,{id:patientId,owner_id:therapistId,updated_at:'2026-12-04T00:00:00Z',
  document:{id:patientId,schemaVersion:1,identity:{name:'가상 대상자',birth:'1950-01-01'},visits:[
   {id:crypto.randomUUID(),sequence:1,date:'2026-12-04',forms:{bbs:{answers:{'bbs-0':0}}},chart:{draft:'합성 경과기록'}},
   {id:crypto.randomUUID(),sequence:2,date:'2026-12-05',forms:{tug:{fields:{'tug-distance':3}}}},
  ]},
 });
 await cloud.attach(context);
 await page.route('**/api/admin-usage',async route=>{
  const {userIds}=route.request().postDataJSON();
  expect(userIds.length).toBeLessThanOrEqual(10);
  expect(route.request().headers().authorization).toMatch(/^Bearer /);
  const summaries=Object.fromEntries(userIds.map(id=>{
   const {assessments,exerciseRecords,lastSavedAt}=summarizeMemberUsage([...cloud.rows.values()].filter(row=>row.owner_id===id));
   return [id,{assessments,exerciseRecords,lastSavedAt}];
  }));
  await route.fulfill({json:{summaries}});
 });
 await login(page,'admin@example.test');
 await page.getByRole('link',{name:'관리자',exact:true}).click();
 const overview=page.locator('#admin-overview-metrics');
 await expect(overview.getByText('현재 회원')).toBeVisible();
 await expect(overview).toContainText('11명');
 await expect(overview.getByText('치료사회원').locator('..')).toContainText('6명');
 await expect(overview.getByText('일반회원').locator('..')).toContainText('5명');
 await expect(overview).toContainText('탈퇴 회원 1명 별도');

 const directory=page.locator('#admin-members');
 const rows=directory.locator('.admin-account');
 await expect(rows).toHaveCount(5);
 await directory.getByRole('button',{name:'다음',exact:true}).click();
 await expect(directory.getByText('2 / 3 페이지')).toBeVisible();
 await expect(rows).toHaveCount(5);
 await directory.getByLabel('페이지당 표시').selectOption('10');
 await expect(rows).toHaveCount(10);
 await expect(directory.getByText('1 / 2 페이지')).toBeVisible();
 await directory.getByRole('button',{name:'다음',exact:true}).click();
 await expect(rows).toHaveCount(2);
 await directory.getByLabel('회원 유형').selectOption('general');
 await expect(rows).toHaveCount(5);
 await expect(directory.locator('nav')).toBeHidden();
 await directory.getByLabel('회원 유형').selectOption('');
 await directory.getByLabel('회원 상태').selectOption('retired');
 await expect(rows).toHaveCount(1);
 await expect(rows.first()).toContainText('added-6@example.test');
 await directory.getByLabel('회원 상태').selectOption('');
 await directory.getByLabel('저장 사용').selectOption('saved');
 await directory.getByRole('searchbox',{name:'회원 검색'}).fill('THERAPIST');
 await expect(rows).toHaveCount(1);
 await expect(rows.first()).toContainText('therapist@example.test');
 await expect(rows.first().locator('[data-member-usage]')).toContainText('평가 기록1건');
 await expect(rows.first().locator('[data-member-usage]')).toContainText('운동기록지1건');
 await rows.first().getByRole('button',{name:'이용권 관리 · 기록 열람'}).click();
 await expect(page.locator('#admin-detail')).toContainText('회원별 저장 사용 현황');
 await page.getByText('평가 종류별 저장 건수').click();
 await expect(page.locator('.admin-usage-breakdown li')).toHaveCount(1);
 await expect(page.locator('#admin-detail')).toContainText('대상자 기록 · 읽기 전용');
 for(const width of [320,390,1280]){
  await page.setViewportSize({width,height:900});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
});
