'use strict'
const assert=require('node:assert/strict'),path=require('node:path')
module.exports=async({page,tokens,errors})=>{
 const p=await page(tokens[0],390)
 await p.waitForFunction(()=>data?.me&&!pending&&!requesting)
 await p.tap('.nav [data-id="me"]')
 await p.tap('#notificationCard summary')
 await p.waitForSelector('#notificationCard[open]')
 await p.evaluate(()=>{window.actions=[];Lab.alertAction=n=>actions.push(n)})
 for(const width of [320,359,360,361,390,430]){
  await p.setViewportSize({width,height:width===320?568:844})
  await p.evaluate(async()=>{await document.fonts.ready;document.querySelector('#notificationCard summary').scrollIntoView({block:'start',behavior:'instant'})})
  await p.waitForFunction(()=>document.querySelector('#notificationCard summary').getBoundingClientRect().top<innerHeight)
  assert(await p.evaluate(()=>[...document.querySelectorAll('#notificationCard button')].every(e=>e.scrollWidth<=e.clientWidth+1&&e.getBoundingClientRect().right<=innerWidth+1)))
  await p.screenshot({path:path.join(process.env.NT_VISUAL_DIR,'notifications-'+width+'.png')})
 }
 for(const a of [2,1,5,0])await p.tap('[data-alert="'+a+'"]')
 assert.deepEqual(await p.evaluate(()=>actions),[2,1,5,0])
 assert.deepEqual(errors,[])
 console.log('PASS message settings, Android channel and test shortcuts at six widths')
}
