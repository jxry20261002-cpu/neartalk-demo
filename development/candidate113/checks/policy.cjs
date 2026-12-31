'use strict'
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
module.exports=async function verify({page,tokens,errors,out}) {
 const original=process.env.NT_POLICY_BEFORE==='1'
 const check=async(p,el,w,name)=>{
  await el.evaluate(a=>a.scrollIntoView({block:'start'}))
  await p.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))})
  const bad=await el.evaluate(a=>[a,...a.querySelectorAll('p,summary')].some(e=>e.getClientRects().length&&(e.scrollWidth>e.clientWidth+1||e.getBoundingClientRect().right>innerWidth+1||e.getBoundingClientRect().left<0)))
  assert(!bad,'overflow '+name+w)
  if([320,390].includes(w))await p.waitForTimeout(380)
  if([320,390].includes(w))await p.screenshot({path:path.join(out,name+'-'+w+'.png')})
 }
 const guest=await page(null,390)
 await guest.tap('#mode')
 const member=await page(tokens[0],390)
 await member.tap('.nav [data-id="me"]')
 await member.tap('#openAccountSettings')
 for(const [p,q,name] of [[guest,'#extra details.notice','register'],[member,'#accountSettings details.settings-group:last-of-type','settings']]){
  const el=p.locator(q)
  await el.locator(':scope > summary').tap()
  await p.waitForFunction(s=>document.querySelector(s).open,q)
  for(const w of [390,320,359,360,361,430]){
   await p.setViewportSize({width:w,height:w===320?568:844})
   await check(p,el,w,name)
   if(original)continue
   const rows=el.locator('.policy-part')
   assert.equal(await rows.count(),5)
   for(const row of await rows.all()){
    const label=row.locator('summary')
    await label.tap()
    assert(await row.evaluate(e=>e.open))
    if((await label.innerText()).includes('私聊')){
     assert.match(await row.innerText(),/端到端加密/)
     assert.match(await row.innerText(),/30 天/)
     await check(p,row,w,name+'-private')
    }
    if(name==='settings'&&(await label.innerText()).includes('私聊')){
     assert(await p.evaluate(()=>demoBack()))
     assert(await el.evaluate(e=>e.open))
    }else await label.tap()
    assert(!await row.evaluate(e=>e.open))
   }
  }
  if(name==='register')assert(!await p.isChecked('#agree'))
  await el.locator(':scope > summary').tap()
 }
 await member.tap('#closeAccountSettings')
 await member.waitForSelector('#accountSettings',{state:'hidden'})
 await guest.close();await member.close()
 assert.deepEqual(errors,[])
 console.log('PASS registration and account privacy on six widths, disclosure layout, consent untouched, back navigation')
}
