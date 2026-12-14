import {expect,test} from '@playwright/test';
import {mockCloud} from './mock-cloud.js';

const members=[
 {membership:'general member',email:'general@example.test',memberLabel:'일반회원'},
 {membership:'verified therapist',email:'therapist@example.test',memberLabel:'치료사회원 · 인증 완료'},
];

for(const {membership,email,memberLabel} of members){
 test(`${membership} changes their own password only after checking the current password`,async({page,context})=>{
  const cloud=mockCloud();
  const member=[...cloud.access.values()].find(account=>account.email===email);
  await cloud.attach(context);
  const updateCalls=[];
  await page.route('**/auth/v1/token?grant_type=password',async route=>{
   if(route.request().method()!=='POST')return route.fallback();
   const {password}=route.request().postDataJSON();
   if(password!=='test-password-only')return route.fulfill({
    status:400,json:{code:'invalid_credentials',error_code:'invalid_credentials',msg:'Invalid login credentials'},
    headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'},
   });
   await route.fallback();
  });
  await page.route('**/auth/v1/user',async route=>{
   if(route.request().method()!=='PUT')return route.fallback();
   updateCalls.push(route.request().postDataJSON());
   const jwt=route.request().headers().authorization.split(' ')[1];
   const {sub}=JSON.parse(Buffer.from(jwt.split('.')[1],'base64url').toString());
   expect(sub).toBe(member.user_id);
   await route.fulfill({
    json:{id:sub,email,aud:'authenticated',app_metadata:{provider:'email'},user_metadata:{}},
    headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'},
   });
  });

  await page.goto('/');
  await page.locator('#auth-email').fill(email);
  await page.locator('#auth-password').fill('test-password-only');
  await page.getByRole('button',{name:'로그인',exact:true}).click();
  await page.getByRole('link',{name:'회원정보 · 요청'}).click();
  await expect(page.locator('.member-workspace .membership-badge')).toHaveText(memberLabel);
  const form=page.locator('#member-password-form');
  const message=form.getByRole('status');
  const currentPassword=form.getByLabel('현재 비밀번호',{exact:true});
  const newPassword=form.getByLabel('새 비밀번호',{exact:true});
  const confirmPassword=form.getByLabel('새 비밀번호 확인',{exact:true});
  const submit=form.getByRole('button',{name:'비밀번호 변경',exact:true});
  await expect(form.getByText('새 비밀번호는 6자 이상으로 입력해 주세요.')).toBeVisible();
  await currentPassword.fill('wrong-password-only');
  await newPassword.fill('24681');
  await confirmPassword.fill('24681');
  await submit.click();
  expect(await newPassword.evaluate(input=>input.validity.tooShort)).toBe(true);
  expect(await confirmPassword.evaluate(input=>input.validity.tooShort)).toBe(true);
  expect(updateCalls).toEqual([]);

  await newPassword.fill('246813');
  await confirmPassword.fill('135792');
  await submit.click();
  await expect(message).toHaveText('새 비밀번호 확인이 일치하지 않습니다.');
  await confirmPassword.fill('246813');
  await submit.click();
  await expect(message).toHaveText('현재 비밀번호가 올바르지 않습니다.');
  expect(updateCalls).toEqual([]);

  await currentPassword.fill('test-password-only');
  await submit.click();
  await expect(message).toHaveText('비밀번호를 변경했습니다.');
  await expect(currentPassword).toHaveValue('');
  expect(updateCalls).toMatchObject([{password:'246813'}]);
  await expect(page.getByRole('button',{name:'로그아웃'})).toBeVisible();
 });
}
