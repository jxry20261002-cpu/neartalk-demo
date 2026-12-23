'use strict'
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path')
;(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']})
 try {
  const page=await browser.newPage({viewport:{width:393,height:790},isMobile:true,hasTouch:true,deviceScaleFactor:1})
  await page.route(/^https?:/,route=>route.abort())
  await page.goto('file://'+path.resolve('app/assets/index.html'))
  await page.evaluate(()=>{
   data={me:{id:1,name:'测试01'},peers:[{id:2,name:'测试02',age:28,face:'🌸',online:true}],quota:{left:3200,vip:false},voiceSupport:true,recallSupport:true};
   selected=2;requesting=true
   $('welcome').hidden=true;$('shell').hidden=false
   const st=chatState(2);st.loaded=true
   for(let i=1;i<=15;i++)st.items.set(i,{id:i,mine:i%2===0,kind:'text',body:i%2?'晚上好，今天怎么样？':'挺好的，周末一起喝咖啡吧。',ts:Date.now()-300000})
   forceBottom=true;go('messages');voiceMode=true;paintComposer()
  })
  for(const [width,height] of [[393,790],[360,650],[320,570],[393,400]]){
   await page.setViewportSize({width,height})
   await page.waitForTimeout(70)
   const measure=()=>page.evaluate(()=>{const r=id=>{const e=$(id),b=e.getBoundingClientRect();return {x:b.x,y:b.y,right:b.right,bottom:b.bottom,w:b.width,h:b.height,hidden:getComputedStyle(e).display==='none'}};return {shell:r('shell'),thread:r('thread'),head:r('peerFace'),form:r('compose'),voice:r('holdVoice'),toggle:r('voiceBtn'),emoji:r('emojiBtn'),attach:r('attachImage'),msg:r('msg'),send:r('send-chat'),nav:getComputedStyle(document.querySelector('.nav')).display}})
   let v=await measure()
   assert.equal(v.nav,'none');assert(v.head.y>=0&&v.form.bottom<=height&&v.thread.h>80)
   assert(v.toggle.right<=v.voice.x&&v.voice.right<=v.emoji.x&&v.emoji.right<=v.attach.x)
   assert(v.voice.w>=100&&v.attach.right<=width)
   if(width===393&&height===790)await page.screenshot({path:'/tmp/neartalk0917-voice.png'})
   await page.evaluate(()=>{voiceMode=false;paintComposer()})
   v=await measure();assert(v.msg.w>=100&&v.form.bottom<=height)
   await page.evaluate(()=>{$('msg').value='你好';paintComposer()})
   v=await measure();assert(v.attach.hidden&&!v.send.hidden&&v.msg.right<=v.emoji.x&&v.emoji.right<=v.send.x&&v.send.right<=width)
   if(width===393&&height===790)await page.screenshot({path:'/tmp/neartalk0917-text.png'})
   await page.evaluate(()=>{$('msg').value='';voiceMode=true;paintComposer()})
   console.log('PASS viewport',width,height)
  }
  await page.evaluate(()=>closeChat())
  assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('.nav')).display),'flex')
  console.log('PASS: navigation restoration')
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
