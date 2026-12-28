'use strict'
const assert=require('node:assert/strict'),path=require('node:path')
module.exports=async({page,tokens,out,errors})=>{
 const p=await page(tokens[0],390)
 try{
  await p.tap('.nav [data-id="me"]')
  await p.waitForSelector('#myBenefits')
  await p.evaluate(()=>document.fonts.ready)
  await p.waitForFunction(()=>data?.quota&&!pending&&!requesting)
  await p.evaluate(()=>{requesting=true})
  // Render a snapshot of each allowance in an isolated browser. No privileged RPC.
  for(const width of [320,359,360,361,390,430]){
   await p.setViewportSize({width,height:width===320?568:844})
   for(const mode of ['free','zero','vip','last','expired']){
    const state=await p.evaluate(mode=>{
     const vip=['vip','last','expired'].includes(mode)
     const until=Date.now()+serverOffset+({vip:26.7*86400000,last:7200000,expired:-10000}[mode]||0)
     const orig=data.quota
     if(mode==='expired')expiryRequestedFor=until
     data.quota={...orig,vip,until,left:mode==='zero'?0:2556}
     updateQuotaUI()
     const card=$('myBenefits'),btn=$('openMembership')
     const bounds=card.getBoundingClientRect(),hit=btn.getBoundingClientRect()
     const row=card.querySelector('.quota-banner:not([hidden])')
     const facts={width:bounds.width,height:bounds.height,full:hit.width===bounds.width&&hit.height===bounds.height,
      overflow:row.scrollWidth>row.clientWidth+1,text:card.innerText,progress:$('quotaProgress').getAttribute('aria-valuenow')}
     window.restoreTestQuota=()=>{data.quota=orig}
     return facts
    },mode)
    assert(state.full&&!state.overflow&&state.height>=48&&state.height<165,JSON.stringify({width,mode,state}))
    assert.match(state.text,({free:/42:36/,zero:/仍可收消息/,vip:/27/,last:/0[12]:[05][09]:[05][09]/,expired:/待同步/})[mode])
    if(mode==='free'||mode==='zero')assert.equal(state.progress,mode==='free'?'71':'0')
    if([320,390].includes(width))await p.locator('#myBenefits').screenshot({path:path.join(out,'benefits-'+mode+'-'+width+'.png')})
    await p.evaluate(()=>{window.restoreTestQuota();delete window.restoreTestQuota})
   }
   await p.evaluate(()=>updateQuotaUI())
   await p.tap('#openMembership',{position:{x:20,y:56}})
   await p.waitForSelector('#membershipSheet.show')
   assert.equal(await p.innerText('.my-plan-price strong'),'¥9.9')
   assert.match(await p.innerText('.membership-rules'),/暂未开放付费/)
   if(width===320)await p.tap('#closeMembership')
   else await p.evaluate(()=>demoBack())
   await p.waitForSelector('#membershipSheet.show',{state:'hidden'})
   assert(await p.evaluate(()=>!$('shell').inert))
  }
  assert.deepEqual(errors,[])
  console.log('PASS deep blue membership, 30 allowance layouts, full-card tap, price, no checkout and back')
 }finally{await p.close()}
}
