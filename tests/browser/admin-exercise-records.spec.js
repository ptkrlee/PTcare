import {expect,test} from '@playwright/test';
import {login,mockCloud} from './mock-cloud.js';
import {newChart,newPerformedItem,newPlanItem} from '../../src/charting/engine.js';
import {newPatient,newVisit} from '../../src/records.js';

test('admin reads the therapist exercise sheets, including legacy plans, without editing records',async({page,context})=>{
 const cloud=mockCloud();
 await cloud.attach(context);
 const ownerId='11111111-1111-4111-8111-111111111111';
 const patient=newPatient({name:'가상 운동 대상자',birth:'1950-01-01',sex:'여성'},'2026-12-04');
 const visit=patient.visits[0];
 const chart=newChart(visit.date);
 const photoData=await page.evaluate(()=>{
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=8;
  return canvas.toDataURL('image/jpeg');
 });
 const legacyPlan={...newPlanItem('01-11'),memo:'가상 계획 메모'};
 delete legacyPlan.reasons;
 Object.assign(chart,{
  therapist:'가상 담당 치료사',
  startTime:'14:30',
  duration:'35',
  subjective:'가상 시작 전 상태',
  serviceRecord:{location:'가정',status:'실시',photos:[{data:photoData,caption:'가상 서비스 사진'},null]},
  plan:[legacyPlan],
  performed:[{...newPerformedItem('01-11'),sets:'2',reps:'7',reaction:'가상 운동 반응'}],
  draft:'저장된 가상 경과기록',
  history:[{serviceDate:visit.date,at:'2026-12-04T06:00:00Z',byName:'가상 검토자',text:'저장된 가상 검토본'}],
 });
 visit.chart=chart;
 patient.visits.push(newVisit('2026-12-05',2));
 const row={id:patient.id,owner_id:ownerId,document:patient,revision:1,updated_at:'2026-12-05T06:00:00Z'};
 cloud.rows.set(patient.id,row);
 const before=JSON.stringify(row);

 await login(page);
 await page.goto(`/#/patients/${patient.id}/visits/${visit.id}/charting/print-service`);
 await expect(page.getByRole('heading',{name:'운동서비스 기록지',exact:true})).toBeVisible();
 const therapistSheet=await page.locator('.service-print-table').innerText();
 await page.locator('.result-toolbar a').first().click();
 await page.locator('#logout').click();
 await login(page,'admin@example.test');
 await page.getByRole('link',{name:'관리자',exact:true}).click();
 await page.locator(`[data-admin-user="${ownerId}"]`).click();
 const member=page.locator('.admin-record');
 await member.locator(':scope > summary').click();
 const visits=member.locator(':scope > details').filter({has:page.locator('.admin-exercise-records')});
 const first=visits.first();
 await first.locator(':scope > summary').click();
 await expect(first.locator('.chart-print')).toHaveCount(0);
 await first.getByText('운동기록지 보기',{exact:true}).click();
 const service=first.locator('.service-print');
 await expect(service.getByRole('heading',{name:'운동서비스 기록지',exact:true})).toBeVisible();
 await expect(service.locator('.service-print-table')).toHaveText(therapistSheet,{useInnerText:true});
 await expect(service.getByRole('img',{name:'운동서비스 사진 1'})).toBeVisible();
 await expect(service).toContainText('가상 서비스 사진');
 await first.getByText('운동 프로그램 · 계획',{exact:true}).click();
 await expect(first.getByRole('heading',{name:'방문운동 프로그램',exact:true})).toBeVisible();
 await expect(first).toContainText('가상 계획 메모');
 await first.getByText('경과기록 · 검토 이력',{exact:true}).click();
 await expect(first.locator('.progress-note-print')).toHaveText('저장된 가상 경과기록');
 await first.getByText(/가상 검토자/).click();
 await expect(first.getByText('저장된 가상 검토본',{exact:true})).toBeVisible();
 await expect(first.locator('form,input,textarea,button')).toHaveCount(0);
 await visits.nth(1).locator(':scope > summary').click();
 await expect(visits.nth(1)).toContainText('이 회차에 저장된 운동기록지가 없습니다.');
 await expect(member.getByText(/전체 원본/)).toHaveCount(0);
 for(const width of [320,390,1280]){
  await page.setViewportSize({width,height:900});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
 expect(JSON.stringify(cloud.rows.get(patient.id))).toBe(before);
});
