'use strict'
// Synthetic sender clock offsets across two contexts. This is a WebView-bridge
// test double, not Android package installation or a real platform keystore.
const assert=require('node:assert/strict')
module.exports=async function test({browser,ca,db,tokens,errors,assets}){
 const make=require('./page.cjs')({browser,assets,ca,errors})
 const a=await make(tokens[0],390),b=await make(tokens[1],390)
 async function open(p,id){
  p.setDefaultTimeout(18000)
  await p.waitForFunction(uid=>data?.me?.id===uid&&NTPrivate.ready()&&!requesting&&!pending,id)
  await p.tap('.nav [data-id="messages"]')
  await p.tap('#chatContacts')
  await p.locator('.chat-entry').first().tap()
  await p.waitForSelector('#privateStatus')
 }
 await open(a,1);await open(b,2)
 for(const p of [a,b]){
  assert.equal(await p.locator('#ntRoom').count(),0)
  await p.waitForFunction(()=>NTPrivate.hasPair())
  await p.tap('#privateStatus')
 }
 assert.equal(await a.innerText('#privateCode'),await b.innerText('#privateCode'))
 for(const p of [a,b]){await p.tap('#privateTrust');await p.waitForFunction(()=>NTPrivate.verified())}

 await Promise.all([a,b].map(p=>p.waitForFunction(()=>NTPrivate.verified()&&!pending&&!requesting)))
 await a.fill('#msg','对照消息');await a.tap('#send-chat')
 await b.waitForSelector('#thread :text("对照消息")')
 console.log('PASS both current clients, ordinary sealed message')
 await a.waitForFunction(()=>!pending&&!requesting)
 await a.evaluate(()=>{window.realDate=Date;window.Date=class extends realDate {constructor(...x){super(...(x.length?x:[realDate.now()+5000]))}static now(){return realDate.now()+5000}}})
 await a.fill('#msg','五秒时差测试');await a.tap('#send-chat')
 const start=Date.now()
 const body=t=>b.locator('#thread').getByText(t,{exact:true})
 await body('[消息同步中…]').waitFor()
 await a.evaluate(()=>{window.Date=window.realDate})
 assert.equal(await body('五秒时差测试').count(),0)
 assert(await b.evaluate(()=>threads.get(selected).readThrough<2))
 if(process.env.NT_VISUAL_DIR)await b.screenshot({path:require('node:path').join(process.env.NT_VISUAL_DIR,'pending-390.png')})
 await body('五秒时差测试').waitFor({timeout:12500})
 assert.equal(await body('[消息验证失败]').count(),0)
 assert.equal(db.prepare("SELECT count(*) n FROM direct").get().n,2)
 console.log('PASS +5s automatic verified recovery, no reload or resend, elapsed ms',Date.now()-start)
 await a.waitForFunction(()=>!pending&&!requesting)
 await a.evaluate(()=>{window.Date=class extends realDate {constructor(...x){super(...(x.length?x:[realDate.now()+60000]))}static now(){return realDate.now()+60000}}})
 await a.fill('#msg','超出时间窗口');await a.tap('#send-chat')
 await body('[消息同步中…]').waitFor()
 await a.evaluate(()=>{window.Date=window.realDate})
 await body('[消息验证失败]').waitFor({timeout:12500})
 assert.equal(await body('超出时间窗口').count(),0)
 assert(await b.evaluate(()=>threads.get(selected).readThrough<3))
 assert.equal(db.prepare("SELECT count(*) n FROM direct").get().n,3)
 assert.deepEqual(errors,[])
 console.log('PASS +60s bounded retry fails closed')
}
