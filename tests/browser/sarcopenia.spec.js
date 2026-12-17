import {test,expect} from '@playwright/test';
import {mockCloud,login,patient} from './mock-cloud.js';
const field=(p,id,value)=>p.locator('#'+id).getByRole('radio',{name:value,exact:true}).check();
const saved=p=>expect(p.locator('[data-save-status]')).toHaveText('서버 저장 완료');
test('grip trials pair the patient’s right hand with their left hand on every screen width',async({page,context})=>{
 const cloud=mockCloud();await cloud.attach(context);await login(page);await patient(page);
 await page.locator('[data-tab=grip]').click();
 const trials=[1,2,3];
 const rendered=await page.locator('.grip-trials input[type=number]').evaluateAll(inputs=>inputs.map(input=>input.id));
 expect(rendered).toEqual(trials.flatMap(trial=>[`grip-right-${trial}`,`grip-left-${trial}`]));
 for(const width of [320,390,1280]){
  await page.setViewportSize({width,height:844});
  for(const trial of trials){
   const right=await page.locator(`#grip-right-${trial}`).boundingBox();
   const left=await page.locator(`#grip-left-${trial}`).boundingBox();
   expect(right.x).toBeLessThan(left.x);
   expect(Math.abs(right.y-left.y)).toBeLessThan(2);
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
 await page.locator('#grip-right-1').fill('13.7');
 await page.locator('#grip-left-1').fill('9.4');
 await saved(page);await page.reload();
 await expect(page.locator('#grip-right-1')).toHaveValue('13.7');
 await expect(page.locator('#grip-left-1')).toHaveValue('9.4');
});

test('Lim criteria link only current-visit measurements, distinguish BIA/DXA boundaries and preserve the integrated summary on print and reload',async({page,context})=>{
 const cloud=mockCloud();await cloud.attach(context);await login(page);await patient(page);await page.locator('[data-tab=grip]').click();await field(page,'grip-sex','여성');await field(page,'grip-protocol','보정된 악력계 · 좌우 각 2–3회 최대 힘으로 측정 확인');for(const side of ['right','left'])for(const n of [1,2,3])await page.locator(`#grip-${side}-${n}`).fill('17');
 await page.locator('[data-tab=sts]').click();await page.locator('#sts-five-time').fill('12');await field(page,'sts-five-arms','팔 사용 없이 시행');await field(page,'sts-five-endpoint','5회째 선 순간 (stand-stop)');await field(page,'sts-five-match','종료 방식과 적용 기준의 일치 확인');await expect(page.locator('[data-computed]')).toContainText('12초 · ≥12초: 기준 해당');
 await page.locator('[data-tab=sarcopenia]').click();await field(page,'asm-guideline','AWGS 2019 · 임재영 2025');await field(page,'asm-applicability','노화 관련 평가 대상과 측정 조건 확인');await field(page,'asm-sex','여성');await field(page,'asm-method','BIA');await page.locator('#asm-index').fill('5.69');await expect(page.locator('[data-computed]')).toContainText('중증 범주');await expect(page.locator('[data-computed]')).toContainText('17 kg');await expect(page.locator('[data-computed]')).toContainText('<5.7');
 await page.locator('#asm-index').fill('5.7');await expect(page.locator('[data-computed]')).not.toContainText('중증 범주');await field(page,'asm-guideline','KWGS · 임재영 2025');await expect(page.locator('[data-computed]')).toContainText('기능적 근감소증 제안');await field(page,'asm-method','DXA');await page.locator('#asm-index').fill('5.4');await expect(page.locator('[data-computed]')).toContainText('기능적 근감소증 제안');await page.locator('#asm-index').fill('5.39');await expect(page.locator('[data-computed]')).toContainText('중증 범주');await saved(page);await page.reload();await expect(page.locator('[data-computed]')).toContainText('중증 범주');
 await page.locator('.score-card .result-button').click();await expect(page.locator('.result-sheet')).toContainText('중증');await page.emulateMedia({media:'print'});await page.pdf({path:'/tmp/ptcare-lim-sarcopenia.pdf',format:'A4',printBackground:true});await page.emulateMedia({media:'screen'});
 await page.locator('[data-patient-area=plan]').click();await expect(page.locator('.plan-summary')).toContainText('중증 범주');
});
test('sarcopenia leaves missing domains unknown and does not silently borrow older visits',async({page,context})=>{
 const cloud=mockCloud();await cloud.attach(context);await page.setViewportSize({width:390,height:844});await login(page);await patient(page);await page.locator('[data-tab=sarcopenia]').click();await field(page,'asm-guideline','AWGS 2019 · 임재영 2025');await field(page,'asm-applicability','노화 관련 평가 대상과 측정 조건 확인');await field(page,'asm-sex','여성');await field(page,'asm-method','BIA');await page.locator('#asm-index').fill('5.6');await expect(page.locator('[data-computed]')).toContainText('이 수치만으로 근감소증을 판단하지');await expect(page.locator('[data-computed]')).not.toContainText('중증 범주');await saved(page);
 const row=[...cloud.rows.values()][0];row.document.visits.push({id:crypto.randomUUID(),sequence:2,date:'2026-10-27',forms:{grip:{fields:{'grip-sex':'여성','grip-protocol':'보정된 악력계 · 좌우 각 2–3회 최대 힘으로 측정 확인','grip-right-1':'10','grip-right-2':'10','grip-left-1':'10','grip-left-2':'10'}}}});row.revision++;await page.reload();await expect(page.locator('[data-computed]')).not.toContainText('전체 최고 10 kg');await expect(page.locator('[data-computed]')).toContainText('각 2회 이상');
 for(const width of [320,390,1280]){await page.setViewportSize({width,height:900});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);}await page.setViewportSize({width:390,height:844});await page.locator('#asm-index').scrollIntoViewIfNeeded();await page.screenshot({path:'/tmp/ptcare-lim-sarcopenia-mobile.png'});
});
