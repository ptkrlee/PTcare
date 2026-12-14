import {test,expect} from '@playwright/test';
import {mockCloud,login,patient} from './mock-cloud.js';
async function signIn(page,email){await page.goto('/');await page.locator('#auth-email').fill(email);await page.locator('#auth-password').fill('test-password-only');await page.locator('#auth-form button').click();}
test('signup requires six password characters and sends no self-approval metadata',async({page,context})=>{
 const cloud=mockCloud();
 await cloud.attach(context);
 await page.goto('/');
 await page.locator('#switch-auth').click();
 await expect(page.locator('#signup-member-type')).toHaveValue('general');
 await page.locator('#signup-member-type').selectOption('therapist');
 await page.locator('#auth-email').fill('new-member@example.test');
 const password=page.getByLabel('비밀번호 (6자 이상)',{exact:true});
 const submit=page.getByRole('button',{name:'가입하기',exact:true});
 await password.fill('abcde');
 await submit.click();
 expect(await password.evaluate(input=>input.validity.tooShort)).toBe(true);
 expect(cloud.notifications).toHaveLength(0);

 await password.fill('abcdef');
 await submit.click();
 await expect(page.locator('.auth-message')).toContainText('가입 확인 메일');
 const account=[...cloud.access.values()].find(a=>a.email==='new-member@example.test');
 expect(account.member_type).toBe('therapist');
 expect(account.approved).toBe(false);
 expect(cloud.notifications[0].kind).toBe('signup');
});
test('general member can assess and print, with no patient saved locally or on the server',async({page,context})=>{
 const cloud=mockCloud();await cloud.attach(context);await signIn(page,'general@example.test');await page.locator('#temporary-patient-form [name=name]').fill('저장하지 않을 가상 이름');await page.locator('#temporary-patient-form [name=birth]').fill('1950-01-01');await page.locator('#temporary-patient-form button').click();await page.locator('.evaluation-card[href$="/bbs"]').first().click();await page.locator('#bbs-0-0').check();await expect(page.locator('[data-total]')).toHaveText('4');await expect(page.locator('.temporary-mode')).toContainText('저장 없음');
 await page.locator('.score-card .result-button').click();await expect(page.locator('.result-sheet')).toContainText('저장하지 않을 가상 이름');expect(cloud.rows.size).toBe(0);expect(await page.evaluate(()=>Object.keys(localStorage).filter(key=>key.startsWith('ptcare-records-v1:')))).toHaveLength(0);expect(await page.evaluate(()=>JSON.stringify({...localStorage,...sessionStorage}).includes('저장하지 않을 가상 이름'))).toBe(false);
 const url=page.url();await page.reload();await expect(page.locator('.result-sheet')).toHaveCount(0);await expect(page.getByText('대상자 기록을 찾을 수 없습니다.',{exact:false})).toBeVisible();expect(cloud.rows.size).toBe(0);await page.goto(url.replace(/\/assessments\/.*/, '/charting'));await expect(page.locator('#chart-context')).toHaveCount(0);
});
test('member requests verification and credits; admin sees alerts and resolves them from a mobile inbox',async({page,context,browser})=>{
 const cloud=mockCloud();await cloud.attach(context);await signIn(page,'general@example.test');await page.locator('a[href="#/account"]').first().click();await page.locator('#request-message').fill('가상 치료사 인증 확인 요청');await page.locator('#member-request-form button').click();await expect(page.locator('#my-requests')).toContainText('검토 중');expect(cloud.requests).toHaveLength(1);
 const adminContext=await browser.newContext({viewport:{width:390,height:844}});await cloud.attach(adminContext);const admin=await adminContext.newPage();await login(admin,'admin@example.test');await admin.getByRole('link',{name:'관리자',exact:true}).click();await expect(admin.locator('#admin-notifications')).toContainText('general@example.test');await expect(admin.locator('#admin-requests')).toContainText('가상 치료사 인증 확인 요청');
 await admin.locator('[data-resolve][data-decision=approved]').click();await expect(admin.locator('#admin-requests')).toContainText('관리자 답변: 처리 완료');await page.locator('#account-refresh').click();await expect(page.locator('.membership-badge')).toContainText('인증 완료');
 await page.locator('#request-kind').selectOption('visits');await page.locator('#request-amount').fill('2');await page.locator('#request-message').fill('회차 2회 추가 요청');await page.locator('#member-request-form button').click();await expect(page.locator('#my-requests')).toContainText('회차 2회 추가 요청');await admin.locator('#refresh-inbox').click();await expect(admin.locator('#admin-requests')).toContainText('회차 2회 추가 요청');await admin.locator('[data-resolve][data-decision=approved]').click();await expect(admin.locator('#admin-requests [data-resolve]')).toHaveCount(0);await page.locator('#account-refresh').click();await expect(page.locator('.member-workspace')).toContainText('최대 10회차');expect(cloud.access.get('77777777-7777-4777-8777-777777777777').visit_limit).toBe(10);
 for(const width of [320,390,1280]){await admin.setViewportSize({width,height:900});expect(await admin.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);}await admin.screenshot({path:'/tmp/ptcare-inbox.png',fullPage:true});await adminContext.close();
});
test('home-screen manifest and admin notification registration use public VAPID config only',async({page,context})=>{
 const cloud=mockCloud();await cloud.attach(context);const publicKey=Buffer.alloc(65,4).toString('base64url');await context.route('**/api/push-config',route=>route.fulfill({json:{configured:true,publicKey}}));
 await context.addInitScript(()=>{
  let local=null;Object.defineProperty(Notification,'permission',{configurable:true,get:()=> 'granted'});Notification.requestPermission=async()=> 'granted';
  PushManager.prototype.getSubscription=async()=>local;PushManager.prototype.subscribe=async function(options){local={endpoint:'https://web.push.apple.com/mock-browser-subscription',options,toJSON(){return {endpoint:this.endpoint,keys:{p256dh:'A'.repeat(87),auth:'A'.repeat(22)}};},async unsubscribe(){local=null;return true;}};return local;};
 });
 await login(page,'admin@example.test');await page.getByRole('link',{name:'관리자',exact:true}).click();await page.locator('#enable-admin-push:not([disabled])').click();await expect(page.locator('#push-status')).toContainText('등록을 완료');expect(cloud.subscriptions.size).toBe(1);await page.locator('#disable-admin-push').click();await expect(page.locator('#push-status')).toContainText('알림을 껐습니다');expect([...cloud.subscriptions.values()][0].active).toBe(false);
 const manifest=await (await page.request.get('/manifest.webmanifest')).json();expect(manifest.display).toBe('standalone');expect(manifest.start_url).toBe('/?app=1');expect(await page.evaluate(async()=> (await caches.keys()).length)).toBe(0);
});
test('STS receives legacy five-rise time; TUG defaults to adjustable 3m and uses physical dual-task wording',async({page,context})=>{
 const cloud=mockCloud();await cloud.attach(context);await login(page);await patient(page);await page.locator('[data-tab=tug]').click();await expect(page.locator('#tug-distance')).toHaveValue('3');await expect(page.locator('label[for=tug-manual]')).toContainText('신체 이중과제');await page.locator('#tug-distance').fill('4');await page.locator('[data-tab=sarcopenia]').click();await expect(page.locator('#asm-walk-6m,#asm-chair-5')).toHaveCount(0);await page.locator('[data-tab=sts]').click();await page.locator('#sts-five-time').fill('15.4');await page.locator('[data-tab=tug]').click();await expect(page.locator('#tug-distance')).toHaveValue('4');await page.locator('[data-tab=sts]').click();await expect(page.locator('#sts-five-time')).toHaveValue('15.4');
});

test('admin can generate setup keys locally without saving or uploading private key material',async({page,context})=>{
 const cloud=mockCloud();await cloud.attach(context);await login(page,'admin@example.test');await page.getByRole('link',{name:'관리자',exact:true}).click();await page.locator('.push-key-setup summary').click();await page.locator('#generate-push-keys').click();await expect(page.locator('[data-generated-key=VAPID_PUBLIC_KEY]')).toHaveValue(/^[A-Za-z0-9_-]{87}$/);await expect(page.locator('[data-generated-key=VAPID_PRIVATE_KEY]')).toHaveValue(/^[A-Za-z0-9_-]{43}$/);
 expect(await page.evaluate(()=>{const key=document.querySelector('[data-generated-key=VAPID_PRIVATE_KEY]').value;return JSON.stringify({...localStorage,...sessionStorage}).includes(key);})).toBe(false);expect(cloud.subscriptions.size).toBe(0);
});
