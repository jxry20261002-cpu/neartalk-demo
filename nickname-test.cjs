const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path');
(async()=>{const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']});try{
const page=await browser.newPage({viewport:{width:393,height:790},isMobile:true,hasTouch:true,deviceScaleFactor:1});
await page.route(/^https?:/,r=>r.abort());await page.goto('file://'+path.resolve('app/assets/index.html'));
await page.evaluate(()=>{data={nicknameSupport:true,me:{name:'原来的昵称',id:1}};$('welcome').hidden=true;$('shell').hidden=false;$('profileSheet').classList.add('show');openNickname()});
assert.equal(await page.locator('#nicknameInput').inputValue(),'');
assert.equal(await page.locator('#nicknameOld').textContent(),'原来的昵称');
assert(await page.locator('#nicknameSave').isDisabled());
await page.locator('#nicknameInput').fill('新昵称测试');assert.equal(await page.locator('#nicknameCount').textContent(),'5/16');
await page.locator('#nicknameClear').click();assert.equal(await page.locator('#nicknameInput').inputValue(),'');
for(const [width,height] of [[393,790],[360,650],[320,570],[393,400],[320,300]]){
await page.setViewportSize({width,height});
const r=await page.evaluate(()=>{const b=id=>$(id).getBoundingClientRect().toJSON();return {input:b('nicknameInput'),save:b('nicknameSave'),top:b('nicknameTitle'),editor:b('nicknameSheet'),hit:document.elementFromPoint(20,20)?.closest('#nicknameSheet')?.id}});
assert(r.input.x>=0&&r.input.right<=width&&r.save.right<=width&&r.top.y>=0&&r.hit==='nicknameSheet');if(height>=400)assert(r.save.bottom<=height);
await page.locator('#nicknameSave').scrollIntoViewIfNeeded();console.log('PASS nickname viewport',width,height);
}
await page.setViewportSize({width:393,height:790});await page.locator('#nicknameInput').fill('新昵称');await page.screenshot({path:'/tmp/nt0923-nickname.png'});
await page.locator('#nicknameCancel').click();assert(!(await page.locator('#nicknameSheet').isVisible()));assert(await page.locator('#profileSheet').isVisible());console.log('PASS clear, focus, layout, return');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1})
