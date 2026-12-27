const {chromium}=require('playwright'),fs=require('fs'),assert=require('node:assert/strict')
const html=fs.readFileSync('deliver/NearTalk.html','utf8'),data=JSON.parse(fs.readFileSync('data.json'))
;(async()=>{
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']})
try{
for (const width of [390,1440,320,768,820,1024,360,412]){
 const p=await browser.newPage({viewport:{width,height:width>1000?900:844},reducedMotion:'reduce'})
 const faults=[]
 p.on('pageerror',e=>faults.push(e.message))
 await p.route('**/*',async r=>{
  if(r.request().resourceType()==='document')return r.fulfill({status:200,contentType:'text/html; charset=utf-8',body:html})
  faults.push(r.request().url().slice(0,60));await r.abort()
 })
 p.setDefaultTimeout(4500)
 await p.goto('https://neartalk.test/')
 await p.waitForTimeout(180)
 const ok=await p.evaluate(()=>{
 const upper=document.querySelector('.avatar b').getBoundingClientRect()
 return [document.documentElement.scrollWidth,getComputedStyle(document.querySelector('.avatar .face')).backgroundImage.startsWith('url("data:image/webp'),document.querySelector('[data-person="1"]').getBoundingClientRect().left-upper.right]
 })
 assert.equal(ok[0],width);assert.ok(ok[1]);assert.ok(ok[2]>1,JSON.stringify(ok))
 if([390,1440].includes(width)){
  await p.screenshot({path:'deliver/Full-'+width+'.jpg',quality:92,fullPage:true})
  await p.locator('#home').screenshot({path:'deliver/NearTalk-'+width+'.png'})
  const click=s=>p.locator(s).first().click(),close=async()=>{await click('.close');await p.waitForSelector('dialog',{state:'hidden'});await p.waitForTimeout(70)}
  if(width<=800){
   await click('#menu');await click('nav a[href="#faq"]');assert.equal(await p.locator('nav').isVisible(),false)
   await click('footer a[href="#home"]')
  }
  await click('.invite');await p.waitForSelector('dialog[open]');await p.mouse.click(3,5);await p.waitForSelector('dialog',{state:'hidden'})
  for(let a of await p.locator('.avatar').all()){await a.click();assert.ok((await p.innerText('dialog')).includes('模拟资料'));await close()}
  await click('.film')
  await p.waitForFunction(()=>document.querySelector('video').currentTime>0.1)
  console.log('video playback',await p.evaluate(()=>document.querySelector('video').videoWidth))
  await p.keyboard.press('Escape');await p.waitForSelector('dialog',{state:'hidden'})
  await click('[data-open=moment]');await close()
  await click('[data-open=city]');await click('.choices button:nth-child(2)');assert.match(await p.innerText('.sample'),/日出/);await close()
  for(let a of await p.locator('details').all()){await a.locator('summary').click();assert.ok(await a.locator('p').count());for(const paragraph of await a.locator('p').all())assert.ok(await paragraph.isVisible());await a.locator('summary').click()}
  await click('.safe a[href="#privacy"]')
  for(const k of ['privacy','terms']){
   await p.waitForSelector('dialog.legal[open]')
   await p.waitForFunction(t=>document.querySelector('dialog h2')?.textContent===t,data[k][0])
   const paras=await p.locator('dialog p').allTextContents()
   assert.deepEqual(paras,data[k][1].flatMap(([h,intro,body])=>[intro,...body.filter(t=>!t.startsWith('## '))]))
   if(width===390)await p.screenshot({path:'proof/'+k+'.jpg'})
   await click('dialog [data-to="3"]');await p.waitForTimeout(100)
   assert.ok(await p.locator('dialog').evaluate(el=>el.scrollTop>100))
   if(k==='privacy')await click('dialog a[href="#terms"]')
  }
  await close();assert.ok(!p.url().includes('#terms'))
  await p.goto('https://neartalk.test/#privacy');await p.waitForSelector('dialog.legal[open]')
  await p.goBack();await p.waitForSelector('dialog',{state:'hidden'})
 }
 console.log(width,'px, gap',Math.round(ok[2]),'errors',faults);assert.deepEqual(faults,[])
 await p.close()
}
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
