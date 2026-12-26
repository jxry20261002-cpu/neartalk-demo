// Additional tests for the local full/check.cjs fixture.
module.exports=async({page,tokens,errors})=>{
 const assert=require('node:assert/strict')
 const p=await page(tokens[1],320)
 const open=async()=>{
  await p.tap('.nav [data-id="messages"]')
  await p.tap('.conversation-row .chat-entry')
  await p.waitForSelector('#thread :text("历史私聊")')
  await p.waitForFunction(()=>!requesting&&!pending)
 }
 await open()
 // Drop only the reply, after the local service has committed the message.
 await p.evaluate(()=>{
  const real=window.ntReply
  window.ntReply=(id,b,time)=>{
   if(JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b),v=>v.charCodeAt(0))))?.ack){
    window.ntReply=real
    return real(id,btoa('598'),time)
   }
   real(id,b,time)
  }
 })
 await p.fill('#msg','回执缺失')
 await p.tap('#send-chat')
 await p.waitForSelector('.message-meta.failed')
 await p.reload();await p.waitForSelector('#shell');await open()
 await p.waitForSelector('#thread :text("回执缺失")')
 assert.equal(await p.locator('#thread :text("回执缺失")').count(),1)
 assert.equal(await p.locator('.message-meta.failed').count(),0)
 assert.equal(await p.evaluate(()=>Lab.loadDraft('q1')),'')
 await p.evaluate(()=>{
  const real=NearLink.connectPair
  NearLink.connectPair=(id,code,body)=>JSON.parse(body).op==='send'?setTimeout(()=>ntReply(id,btoa('503'),Date.now()),30):real(id,code,body)
 })
 for(const text of ['未送达甲','未送达乙']){
  await p.fill('#msg',text);await p.tap('#send-chat')
  await p.waitForFunction(()=>!requesting&&!pending)
 }
 await p.waitForFunction(()=>document.querySelectorAll('.message-meta.failed').length===2)
 const keys=await p.evaluate(()=>JSON.parse(Lab.loadDraft('q1')).map(m=>m.clientId))
 await p.reload();await p.waitForSelector('#shell');await open()
 assert.deepEqual(await p.evaluate(()=>JSON.parse(Lab.loadDraft('q1')).map(m=>m.clientId)),keys)
 assert.equal(await p.locator('.message-meta.failed').count(),2)
 assert.deepEqual(errors,[])
 await p.close()
 console.log('PASS committed DM with lost acknowledgement confirmed once after reload, two 503 messages retained with matching nonces')
}
