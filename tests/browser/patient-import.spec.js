import {test,expect} from '@playwright/test';
import {login,mockCloud} from './mock-cloud.js';
import {newForm,newPatient} from '../../src/records.js';

const account='therapist@example.test';
function packageFor(id=crypto.randomUUID()){
 return {format:'ptcare-patient-import',version:1,id,accountEmail:account,
  identity:{name:'가져오기 예시',birth:'1950-06-12',sex:'여성'},
  sourceNotes:[{title:'의뢰서 예시',text:'원문 <img src=invalid> 참고'}],
  visits:[{date:'2026-09-03',exercise:{therapist:'시험 담당자',exercise:'기록지의 실제 운동',note:'기록지의 경과 메모',homework:'앉은 자세 훈련'}},
   {date:'2026-09-01',forms:{bbs:{answers:{'bbs-0':2},note:'원문 점수란과 항목을 참고함'}}}]};
}
async function selectImport(page,input){
 await page.getByRole('button',{name:'기록 가져오기'}).click();
 await page.locator('#patient-import-form input[type=file]').setInputFiles({name:'example.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(input))});
}

test('previews records locally then imports all dates, assessment, exercise, photo and source text once',async({page,context})=>{
 const cloud=mockCloud();await cloud.attach(context);await login(page,account);
 const input=packageFor();
 const data=await page.evaluate(()=>{
  const canvas=document.createElement('canvas');canvas.width=4;canvas.height=4;
  const context=canvas.getContext('2d');context.fillStyle='#448852';context.fillRect(0,0,4,4);
  return canvas.toDataURL('image/jpeg');
 });
 input.visits[0].exercise.photos=[{data,width:4,height:4,caption:'예시 사진'}];
 await selectImport(page,input);
 await expect(page.getByText('2회차 · 평가 1일 · 운동기록 1건 · 사진 1장 · 원문 내용 1건')).toBeVisible();
 expect(cloud.rows.size).toBe(0);
 await page.getByRole('button',{name:'이 계정에 등록'}).click();
 await expect(page.getByRole('heading',{name:'가져오기 예시님의 평가 기록'})).toBeVisible();
 await expect(page.getByText('서버 저장 완료',{exact:true})).toBeVisible();
 const saved=cloud.rows.get(input.id).document;
 expect(saved.visits.map(visit=>visit.date)).toEqual(['2026-09-01','2026-09-03']);
 expect(saved.visits[0].forms.bbs.answers['bbs-0']).toBe(2);
 expect(saved.visits[1].chart.serviceRecord.photos[0].data).toBe(data);
 await page.getByText('의뢰서 예시',{exact:true}).click();
 await expect(page.getByText('원문 <img src=invalid> 참고')).toBeVisible();
 await expect(page.locator('[aria-label="가져온 원문 내용"] img')).toHaveCount(0);
 await page.getByRole('link',{name:'운동기록지',exact:true}).click();
 await expect(page.getByText('기록지의 실제 운동',{exact:false})).toBeVisible();
 await expect(page.getByAltText('서비스 기록 사진 1')).toBeVisible();
 await page.getByRole('link',{name:'대상자 목록',exact:true}).click();
 await selectImport(page,input);
 await page.getByRole('button',{name:'이 계정에 등록'}).click();
 await expect(page.getByRole('heading',{name:'가져오기 예시님의 평가 기록'})).toBeVisible();
 expect(cloud.rows.size).toBe(1);
 expect(cloud.rows.get(input.id).revision).toBe(1);
 await page.getByRole('link',{name:'대상자 목록',exact:true}).click();
 await selectImport(page,packageFor());
 await page.getByRole('button',{name:'이 계정에 등록'}).click();
 await expect(page.getByRole('status').filter({hasText:'같은 이름과 생년월일'})).toBeVisible();
 expect(cloud.rows.size).toBe(1);
});

test('rejects a different account and checks visit allowance before any record is saved',async({page,context})=>{
 const cloud=mockCloud();await cloud.attach(context);
 [...cloud.access.values()].find(profile=>profile.email===account).visit_limit=1;
 await login(page,account);
 await selectImport(page,{...packageFor(),accountEmail:'other@example.test'});
 await expect(page.getByRole('status').filter({hasText:'파일에 지정된 PTcare 계정'})).toBeVisible();
 await expect(page.getByRole('button',{name:'이 계정에 등록'})).toBeDisabled();
 await page.getByRole('button',{name:'취소',exact:true}).click();
 await selectImport(page,packageFor());
 await page.getByRole('button',{name:'이 계정에 등록'}).click();
 await expect(page.getByRole('status').filter({hasText:'현재 대상자별 저장 한도는 1회차'})).toBeVisible();
 expect(cloud.rows.size).toBe(0);
});

test('shows server confirmation after import and resync even with no space for the device copy',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});
 await context.addInitScript(()=>{
  const set=Storage.prototype.setItem;
  Storage.prototype.setItem=function(key,value){
   if(String(key).startsWith('ptcare-records-v1:'))throw new DOMException('Device storage is full','QuotaExceededError');
   return set.call(this,key,value);
  };
 });
 const cloud=mockCloud();await cloud.attach(context);await login(page,account);
 const input=packageFor();
 await selectImport(page,input);
 await page.getByRole('button',{name:'이 계정에 등록'}).click();
 await expect(page.getByText('서버 저장 완료',{exact:true})).toBeVisible();
 await page.locator('.evaluation-card').filter({hasText:'BBS'}).click();
 cloud.setOffline(true);
 await page.locator('#form-note').fill('연결 복구 후 저장하는 평가 메모');
 await expect(page.getByText('기기 임시 저장 실패 · 서버 저장 확인 필요')).toBeVisible();
 await expect(page.getByText('서버에 아직 저장되지 않은 변경 내용이 있습니다.',{exact:false})).toBeVisible();
 expect(cloud.rows.get(input.id).document.visits[0].forms.bbs.note).not.toBe('연결 복구 후 저장하는 평가 메모');
 cloud.setOffline(false);
 await page.getByRole('button',{name:'다시 동기화'}).click();
 await expect(page.getByText('서버 저장 완료',{exact:true})).toBeVisible();
 await expect(page.getByText('기기 임시 저장 실패',{exact:false})).toHaveCount(0);
 expect(cloud.rows.get(input.id).document.visits[0].forms.bbs.note).toBe('연결 복구 후 저장하는 평가 메모');
 await page.reload();
 await expect(page.locator('#form-note')).toHaveValue('연결 복구 후 저장하는 평가 메모');
 await expect(page.getByText('서버 저장 완료',{exact:true})).toBeVisible();
});

test('restores imported ROM angles to an existing assessment and preserves existing grades and measurements',async({page,context})=>{
 const cloud=mockCloud();await cloud.attach(context);
 const {user_id:owner}=[...cloud.access.values()].find(profile=>profile.email===account);
 const document=newPatient({name:'측정 예시',birth:'1950-06-12'},'2026-09-01');
 document.sourceNotes=[{title:'예시 초기평가지',text:'좌우 측정 내역'}];
 const visit=document.visits[0];
 const moves=['shoulder flex.','shoulder ext.','shoulder abd.','shoulder add.','shoulder Ext.Rot','shoulder Int.Rot.','elbow flex.','elbow ext.','wrist flex.','wrist ext.','hip flex.','hip ext.','hip abd.','hip add.','knee flex.','knee ext.','ankle dorsi.','ankle plantar.'];
 const note='초기평가지의 실제 측정 각도\n측정 방식과 Full/Limited는 원문에 기재되지 않았습니다.\n\n'+moves.map((move,index)=>`${move} · 우 ${index}° · 좌 ${index+10}°`).join('\n');
 const mmt={...newForm(),fields:{'mmt-regions':['shoulder'],'mmt-shoulder-flex-right':'3+ (F+)'}};
 visit.forms={rom:{...newForm(),fields:{'rom-shoulder-flex-left-degrees':95},note},mmt};
 cloud.rows.set(document.id,{id:document.id,owner_id:owner,document,revision:1,last_change_id:crypto.randomUUID()});
 await login(page,account);
 await expect(page.getByText('서버 저장 완료',{exact:true})).toBeVisible();
 const path=`/patients/${document.id}/visits/${visit.id}/assessments/rom`;
 await page.goto('/#'+path);
 await expect(page.locator('#rom-shoulder-flex-right-degrees')).toHaveValue('0');
 await expect(page.locator('#rom-shoulder-flex-left-degrees')).toHaveValue('95');
 await expect(page.locator('#rom-shoulder-flex-right input:checked')).toHaveCount(0);
 await expect(page.locator('#rom-mode input:checked')).toHaveCount(0);
 await expect(page.locator('.score-card [data-total]')).toHaveText('36');
 await expect(page.getByText('서버 저장 완료',{exact:true})).toBeVisible();
 const saved=cloud.rows.get(document.id);
 expect(saved.revision).toBe(2);
 expect(saved.document.visits[0].forms.mmt).toEqual(mmt);
 expect(saved.document.visits[0].forms.rom.note).toBe(note);
 await page.locator('.score-card .result-button').click();
 await expect(page.locator('.clinical-result-table tbody tr').first().locator('[data-patient-side=right]')).toHaveText('0°');
 await expect(page.locator('.clinical-result-table tbody tr').first().locator('[data-patient-side=left]')).toHaveText('95°');
 await page.reload();
 await expect(page.getByText('서버 저장 완료',{exact:true})).toBeVisible();
 expect(cloud.rows.get(document.id).revision).toBe(2);
});
