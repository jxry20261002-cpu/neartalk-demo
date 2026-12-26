'use strict'
const assert=require('node:assert/strict'),path=require('node:path')
module.exports=async({page,tokens,db,out,report})=>{
 const p=await page(tokens[1],320)
 async function snap(name){
  const file=name+'-320.png'
  await p.screenshot({path:path.join(out,file),animations:'disabled',caret:'hide'})
  report.push({file,boxes:{},issues:[]})
 }
 async function inbox(){
  await p.tap('.nav [data-id="messages"]')
  await p.tap('.conversation-row .chat-entry')
  await p.waitForSelector('#thread :text("历史私聊")')
 }
 await p.setViewportSize({width:320,height:380})
 await inbox()
 await p.fill('#msg','网络中断后保留')
 await p.waitForFunction(()=>!pending&&!requesting)
 await p.evaluate(()=>{
  const original=NearLink.connectPair
  NearLink.connectPair=(id,code,body)=>JSON.parse(body).op==='send'?setTimeout(()=>ntReply(id,btoa('503'),Date.now()),20):original(id,code,body)
 })
 await p.tap('#send-chat')
 await p.waitForSelector('.message-meta.failed')
 await p.waitForSelector('#toast',{state:'hidden'})
 const clientId=await p.evaluate(()=>JSON.parse(Lab.loadDraft('q1'))[0].clientId)
 assert(await p.evaluate(()=>[...document.querySelectorAll('.message-meta.failed button')].every(b=>b.offsetWidth>=48&&b.offsetHeight>=48)))
 await snap('failed')
 await p.fill('#msg','另一份草稿')
 await p.waitForFunction(()=>Lab.loadDraft('d1')==='另一份草稿')
 await p.reload();await p.waitForSelector('#shell');await inbox()
 await p.waitForSelector('.message-meta.failed')
 assert.equal(await p.inputValue('#msg'),'另一份草稿')
 assert.equal(db.prepare('SELECT count(*) n FROM direct WHERE client_id=?').get(clientId).n,0)
 await p.waitForFunction(()=>!pending&&!requesting)
 await p.tap('.message-meta.failed button:text("重试")')
 await p.waitForFunction(()=>!Lab.loadDraft('q1'))
 assert.equal(db.prepare('SELECT count(*) n FROM direct WHERE client_id=?').get(clientId).n,1)
 await p.evaluate(()=>demoBack())
 await p.setViewportSize({width:320,height:640})
 assert.equal(await p.evaluate(()=>{NativeNotice.permitted=()=>false;ntNotifyStatus();return $('noticeShortcut').textContent}),'提醒待授权')
 await snap('permission')
 const post=db.prepare('SELECT MAX(id) id FROM social_posts').get().id
 const insert=db.prepare('INSERT INTO social_comments(post,author,body,ts,nonce) VALUES(?,?,?,?,?)')
 for(let i=1;i<=41;i++)insert.run(post,1,'评论 '+i,Date.now(),'demo'+i)
 await p.tap('.nav [data-id="discover"]')
 await p.tap('#postFeed .post-comment')
 await p.waitForSelector('.earlier-comments')
 assert.equal(await p.locator('.comment-row').count(),40)
 await snap('comments')
 await p.tap('.earlier-comments')
 await p.waitForFunction(()=>document.querySelectorAll('.comment-row').length===41)
 assert.equal(await p.locator('.comment-row p').first().textContent(),'评论 1')
 await p.close()
 console.log('PASS failed text recovery + original nonce, separate draft, notification permission, 41 comments')
}
