'use strict'
const assert=require('node:assert/strict'),path=require('node:path')
module.exports=async({page,tokens,out,errors})=>{
 const p=await page(tokens[0],390)
 try{
  await p.tap('.nav [data-id="me"]')
  await p.waitForSelector('#myBenefits')
  await p.evaluate(()=>document.fonts.ready)
  for(const width of [320,359,360,361,390,430,600,840]){
   await p.setViewportSize({width,height:width===320?568:844})
   for(const mode of ['free','zero','paused','vip','last','expired']){
    const state=await p.evaluate(mode=>{
     const vip=['vip','last','expired'].includes(mode)
     const until=Date.now()+serverOffset+({vip:26.7*86400000,last:7200000,expired:-10000}[mode]||0)
     const orig=data.quota,active=foreground
     if(mode==='expired')expiryRequestedFor=until
     if(mode==='paused')foreground=false
     data.quota={...orig,vip,until,left:mode==='zero'?0:2556}
     updateQuotaUI()
     foreground=active
     data.quota=orig
     // Prevent the clock or local sync from replacing the fixture mid-screenshot.
     window.restoreCard=updateQuotaUI
     updateQuotaUI=()=>{}
     const card=$('myBenefits'),btn=$('openMembership')
     const bounds=card.getBoundingClientRect(),hit=btn.getBoundingClientRect()
     const row=card.querySelector('.quota-banner:not([hidden])')
     const heading=row.querySelector('.quota-heading').getBoundingClientRect()
     const facts={width:bounds.width,height:bounds.height,full:hit.width>=48&&hit.height>=48,
      overflow:[row,...row.querySelectorAll('p,.quota-line,.my-countdown')].some(el=>el.scrollWidth>el.clientWidth+1),
      separated:heading.right<=hit.left||heading.top>=hit.bottom,
      text:card.innerText,progress:$('quotaProgress').getAttribute('aria-valuenow')}
     return facts
    },mode)
    assert(state.full&&!state.overflow&&state.separated&&state.height>=48&&state.height<330,JSON.stringify({width,mode,state}))
    assert.match(state.text,({free:/42:36/,zero:/已用完/,paused:/已暂停/,vip:/27/,last:/0[12]:[05][09]:[05][09]/,expired:/待确认/})[mode])
    if(['free','zero','paused'].includes(mode)){
     assert.equal(state.progress,mode==='zero'?'0':'71')
     assert.match(state.text,/免费会员/)
    }else{
     assert.match(state.text,/月度会员/)
     assert.equal(state.text.includes('不限时'),mode==='vip')
     assert.equal(state.text.includes('后到期'),mode==='last')
    }
    if([320,390].includes(width)||width===840&&['free','vip'].includes(mode))await p.locator('#myBenefits').screenshot({path:path.join(out,'benefits-'+mode+'-'+width+'.png')})
    if(width===390&&['free','vip'].includes(mode))await p.screenshot({path:path.join(out,'me-'+mode+'.png')})
    await p.evaluate(()=>{updateQuotaUI=window.restoreCard;delete window.restoreCard})
   }
   await p.evaluate(()=>updateQuotaUI())
   if(width===390)await p.tap('#myBenefits',{position:{x:40,y:68}})
   else await p.tap('#openMembership',{position:{x:20,y:22}})
   await p.waitForSelector('#membershipSheet.show')
   assert.equal(await p.innerText('.my-plan-price strong'),'¥9.9')
   assert.match(await p.innerText('.membership-rules'),/暂未开放付费/)
   if(width===390)await p.screenshot({path:path.join(out,'membership-detail.png')})
   if(width===320)await p.tap('#closeMembership')
   else await p.evaluate(()=>demoBack())
   await p.waitForSelector('#membershipSheet.show',{state:'hidden'})
   assert(await p.evaluate(()=>!$('shell').inert&&document.activeElement===$('openMembership')))
  }
  assert.deepEqual(errors,[])
  console.log('PASS 48 allowance layouts, benefits button, card tap, price, no checkout and back')
 }finally{await p.close()}
}
