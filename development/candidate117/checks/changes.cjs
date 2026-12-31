'use strict'
const assert=require('node:assert/strict')
module.exports=async({p,other,tab,snap,size,db,errors})=>{
 const idle=page=>page.waitForFunction(()=>data?.me&&NTPrivate.ready()&&!pending&&!requesting)
 const act=async(page,op,args)=>{
  await idle(page)
  return page.evaluate(([op,args])=>rpc(op,{...args,clientId:nonce()}),[op,args])
 }
 for(const a of [p,other]){
  await idle(a)
  await a.tap('.nav [data-id="messages"]')
  await a.tap('#chatContacts')
  await a.locator('.chat-entry').first().tap()
 }
 for(const a of [p,other]){
  await a.waitForFunction(()=>NTPrivate.hasPair())
  await a.tap('#privateStatus')
 }
 assert.equal(await p.innerText('#privateCode'),await other.innerText('#privateCode'))
 for(const a of [p,other]){
  await a.tap('#privateTrust')
  await a.waitForFunction(()=>NTPrivate.verified()&&data?.introLeft===3)
  assert.equal(await a.innerText('#privateLabel'),'消息采用端对端加密')
  assert(await a.isDisabled('#privateStatus'))
 }
 await p.tap('#chatMore')
 await snap('chat-settings')
 assert.equal(await p.locator('#checkCode').count(),0)
 assert.deepEqual(await p.locator('#chatActions button').allTextContents(),['资料','拉黑','举报','清空聊天记录'])
 assert.equal(await p.locator('#privatePanel[open]').count(),0)
 const widths=[[320,568],[359,640],[360,720],[361,720],[390,844],[430,932]]
 const fit=async(name,selectors)=>{
  for(const [w,h] of widths){
   await size(w,h);await snap(name)
   assert(await p.evaluate(s=>[...document.querySelectorAll(s)].every(el=>{
    const r=el.getBoundingClientRect()
    return r.width>0&&r.left>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1&&el.scrollWidth<=el.clientWidth+1
   }),selectors),name+' '+w)
  }
  await size(390,844)
 }
 await fit('settings-menu','#chatActions,#details,#block,#report,#clearChat')
 await p.tap('#chatMore')
 await p.waitForSelector('#chatActions',{state:'hidden'})
 assert.equal(await p.locator('#privatePanel[open]').count(),0)
 console.log('PASS verified status stays passive, settings keep all four other actions at six widths')
 await fit('intro','#introHint,#privateStatus,#compose')
 for(let i=1;i<=3;i++){
  await idle(p);await p.fill('#msg','问候 '+i);await p.tap('#send-chat')
  await p.waitForFunction(n=>data.introLeft===n&&!chatState(selected).outbox.size,3-i)
  await other.waitForSelector('#thread :text("问候 '+i+'")')
 }
 await p.fill('#msg','等你回复')
 await p.tap('#send-chat')
 assert.equal(await p.inputValue('#msg'),'等你回复')
 assert.equal(db.prepare('SELECT count(*) n FROM direct').get().n,3)
 await p.waitForTimeout(500)
 await assert.rejects(act(p,'send',{target:2,kind:'text',text:'第四条'}),/428/)
 assert.deepEqual(errors.splice(0),['DM returned 428'])
 await snap('waiting')
 await other.fill('#msg','你好呀');await other.tap('#send-chat')
 await p.waitForFunction(()=>data.introLeft===null&&document.getElementById('introHint').hidden)
 assert.equal(await p.inputValue('#msg'),'等你回复')
 await p.tap('#send-chat');await other.waitForSelector('#thread :text("等你回复")')
 await p.tap('#backChats');await other.tap('#backChats')
 console.log('PASS introductions, direct fourth rejected, draft and reply unlock, settings toggle')
 const first=(await act(p,'post',{text:'今天的天空很适合散步。'})).post.id
 const second=(await act(p,'post',{text:'傍晚去湖边走走。'})).post.id
 await act(other,'like',{postId:first,on:true})
 await act(other,'comment',{postId:second,text:'我也喜欢湖边的晚风。'})
 const cid=db.prepare('SELECT id FROM social_comments WHERE post=?').get(second).id
 const mine=(await act(p,'comment',{postId:second,text:'一起去看日落吧。',replyTo:cid})).comments.find(c=>c.mine)
 await act(other,'comment',{postId:second,text:'明天见！',replyTo:mine.id})
 await p.waitForFunction(()=>document.querySelector('#discoverCount').textContent==='3')
 await p.tap('.nav [data-id=discover]')
 await p.waitForSelector('#discover.active')
 await p.waitForSelector('#discoverInbox .activity-row')
 await p.waitForSelector('#postFeed .post-actions')
 await fit('activity','#discoverCount,#discoverInbox,.activity-row')
 assert.equal(await p.innerText('#discoverCount'),'3')
 await p.locator('#discoverInbox .activity-row').filter({hasText:'回复'}).first().tap()
 await p.waitForSelector('#commentSheet.show .highlight')
 await p.waitForFunction(()=>document.querySelector('#discoverCount').textContent==='1')
 await p.tap('#commentList .highlight .reply-link')
 await p.waitForSelector('#replyTarget:visible')
 await p.fill('#commentText','明天见，记得带水！')
 await snap('reply-to-comment')
 await p.tap('#commentForm button')
 await p.waitForSelector('#commentList :text("明天见，记得带水！")')
 await p.tap('#commentSheet .sheettop button')
 await p.tap('#discoverInbox .activity-row')
 await p.waitForSelector('#commentSheet.show')
 await p.waitForSelector('#discoverCount',{state:'hidden'})
 await p.tap('#commentSheet .sheettop button')
 await p.waitForSelector('#discoverInbox',{state:'hidden'})
 for(let i=1;i<=4;i++)await act(other,'comment',{postId:first,text:'湖畔 '+i})
 await p.waitForFunction(()=>document.querySelector('#discoverCount').textContent==='4')
 assert.equal(await p.locator('.activity-row').count(),3)
 await p.tap('.activity-toggle')
 assert.equal(await p.locator('.activity-row').count(),4)
 await p.tap('.activity-toggle')
 assert.equal(await p.locator('.activity-row').count(),3)
 await p.tap('.nav [data-id=messages]')
 await p.waitForSelector('#socialInbox .social-link')
 await p.tap('.nav [data-id=discover]')
 await p.waitForFunction(()=>window.scrollY===0)
 await p.locator('.activity-row').first().tap()
 await p.waitForSelector('#commentSheet.show .highlight')
 await p.tap('#commentSheet .sheettop button')
 assert.deepEqual(errors,[])
 console.log('PASS collapsed and expanded activity, retained inbox, jump from badge')
 console.log('PASS like + comment + nested reply, count 3 → 1 → 0, deep link and live reply')
}
