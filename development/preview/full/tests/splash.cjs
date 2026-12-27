// Exercise the actual lab assets with motion enabled. No native credentials or network.
'use strict'
const fs=require('node:fs'),{chromium}=require('playwright'),path=require('node:path'),assert=require('node:assert/strict')
const assets=path.resolve(process.argv[2])
;(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/chromium',args:['--no-sandbox']})
 try{
  const ctx=await browser.newContext({viewport:{width:360,height:780},isMobile:true,hasTouch:true,reducedMotion:'no-preference'})
  const origin='https://appassets.androidplatform.net'
  await ctx.route('**/*',r=>{
   const u=new URL(r.request().url())
   if(u.origin!==origin||!/^\/[A-Za-z0-9_.-]+$/.test(u.pathname))return r.abort()
   return r.fulfill({path:path.join(assets,u.pathname)})
  })
  await ctx.addInitScript(()=>{
   const observer=new MutationObserver(()=>{
    const intro=document.getElementById('mintStart')
    if(window.startAt===undefined&&intro&&!intro.hidden)window.startAt=performance.now()
    if(window.startAt!==undefined&&!intro){
     window.splashMs=performance.now()-window.startAt
     observer.disconnect()
    }
   })
   observer.observe(document,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']})
  })
  const page=await ctx.newPage(),url=origin+'/index.html'
  page.setDefaultTimeout(5000)
  await page.goto(url)
  assert.equal(await page.textContent('#mintStart p'),'世界很大　我们很近')
  assert(await page.evaluate(()=>{
   const logo=document.querySelector('.mint-brand use'),word=document.querySelector('.mint-brand div')
   const slogan=document.querySelector('#mintStart p'),r=slogan.getBoundingClientRect()
   return getComputedStyle(document.querySelector('#mintStart')).backgroundImage.includes('radial-gradient')&&
    getComputedStyle(document.querySelector('#ntLogo path')).fill==='rgb(37, 72, 102)'&&
    parseInt(getComputedStyle(word).fontWeight)<=500&&r.top>innerHeight*.8&&logo.getBBox().width>0&&logo.getAttribute('href')===document.querySelector('.nt-wordmark use').getAttribute('href')&&
    word.getBoundingClientRect().bottom<r.top&&r.bottom<innerHeight&&slogan.scrollWidth<=innerWidth
  }),'splash artwork or slogan geometry')
  const times=await page.locator('#mintStart').evaluate(n=>[getComputedStyle(n).animationDelay,getComputedStyle(n).animationDuration])
  assert.deepEqual(times,['2.15s','0.35s'])
  await page.waitForSelector('#mintStart canvas')
  if(process.env.NT_VISUAL_DIR){
   fs.mkdirSync(process.env.NT_VISUAL_DIR,{recursive:true})
   await page.waitForFunction(()=>performance.now()-startAt>950)
   await page.screenshot({path:path.join(process.env.NT_VISUAL_DIR,'launch.png')})
  }
  await page.waitForFunction(()=>performance.now()-startAt>1700)
  assert.equal(await page.locator('#mintStart').evaluate(n=>getComputedStyle(n).opacity),'1')
  await page.waitForFunction(()=>window.splashMs>0)
  const ms=await page.evaluate(()=>splashMs)
  assert(ms>2430&&ms<2800)
  const skip=await ctx.newPage()
  await skip.goto(url);await skip.tap('#mintStart')
  assert(await skip.evaluate(()=>!document.querySelector('#mintStart')&&splashMs<2000))
  await skip.close();await page.bringToFront()
  assert(!await page.isVisible('#mintStart'))
  assert.equal(await page.locator("#welcome .brand").evaluate(el=>getComputedStyle(el).transform),"none")
  if(process.env.NT_VISUAL_DIR)await page.screenshot({path:path.join(process.env.NT_VISUAL_DIR,'entry.png')})
  await page.reload();assert(!await page.isVisible('#mintStart'))
  assert.equal(await page.locator("#welcome .brand").evaluate(el=>getComputedStyle(el).transform),"none")
  const reduced=await ctx.newPage()
  await reduced.emulateMedia({reducedMotion:'reduce'})
  await reduced.goto(url);assert(!await reduced.isVisible('#mintStart'))
  console.log('PASS splash',Math.round(ms),'ms, fade, tap, same session and reduced motion')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
