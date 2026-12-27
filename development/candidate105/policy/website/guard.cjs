const {chromium}=require('playwright'),assert=require('node:assert/strict'),{pathToFileURL}=require('url'),path=require('path')
;(async()=>{
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']})
try{
for(const width of [390,320,360,768,800,801,820,1024,1440]){
 const p=await browser.newPage({viewport:{width,height:width>1000?900:844},reducedMotion:'reduce'})
 const errors=[]
 p.setDefaultTimeout(4500)
 p.on('pageerror',e=>errors.push(e.message))
 await p.route('**/*',r=>{
  if(r.request().resourceType()==='document'&&r.request().url()==='https://neartalk.test/')return r.fulfill({status:200,contentType:'text/html; charset=utf-8',body:require('fs').readFileSync('deliver/NearTalk.html')})
  errors.push('External request');return r.abort()
 })
 await p.goto('https://neartalk.test/')
 const safe=p.locator('.safe')
 assert.match(await safe.innerText(),/待上线/)
 assert.match(await safe.innerText(),/当前内测版 0.9.70/)
 if([390,1440,820].includes(width))await safe.screenshot({path:'proof/safe-'+width+'.png'})
 await p.click('#storage summary')
 assert.match(await p.innerText('#storage'),/30 天/)
 if(width===390)await p.locator('#storage').screenshot({path:'proof/faq.png'})
 await p.click('#storage a')
 await p.waitForSelector('dialog.legal[open]')
 const el=p.locator('dialog h3').filter({hasText:'私聊与安全码'})
 await p.waitForFunction(()=>document.querySelector('dialog').scrollTop>0)
 const rect=await el.boundingBox()
 assert(rect.y>=0&&rect.y<330,JSON.stringify(rect))
 assert(await p.locator('dialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1))
 if([390,1440].includes(width))await p.screenshot({path:'proof/web-'+width+'.png'})
 await p.keyboard.press('Escape')
 await p.waitForSelector('dialog',{state:'hidden'})
 await p.waitForFunction(()=>!location.hash)
 assert(!errors.length,errors.join(','))
 console.log('PASS safety, storage, direct policy link, no network, Escape',width)
 await p.close()
}
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
