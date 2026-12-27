// Two independent WebViews with simulated Android location, real test DB and HTTPS.
const assert=require('node:assert/strict')
module.exports=async({page,tokens,errors})=>{
 const a=await page(tokens[0],390),b=await page(tokens[1],320)
 const idle=p=>p.waitForFunction(()=>!requesting&&!pending)
 const tap=async(p,s)=>{await p.locator(s).first().tap();await p.waitForTimeout(150)}
 const tab=(p,s)=>tap(p,'.nav [data-id="'+s+'"]')
 const sync=async p=>{await idle(p);await p.evaluate(()=>sync());await idle(p)}
 const snap=async(p,name)=>{
  if(process.env.NT_INTERACTION_DIR)await p.screenshot({path:process.env.NT_INTERACTION_DIR+'/'+name+'.png',animations:'disabled',caret:'hide'})
 }
 for(const p of [a,b]){
  p.setDefaultTimeout(6500)
  await idle(p)
  await p.evaluate(()=>{
   window.Geo={allowed:()=>true,precise:()=>false,cancel(){},once(){gotCell([3600,11700],true)},
    refresh(){gotCell([3600,11700],Geo.precise()===false)},
    improve(){Geo.precise=()=>true;ntPrecisionResult(true)}}
  })
  await tap(p,'#ntTry');await tap(p,'#yes');await p.waitForFunction(()=>!!data.cell)
 }
 await sync(b)
 await b.waitForSelector('.nt-dot');await tap(b,'.nt-dot')
 await b.waitForSelector('#profileBody .profile-top');assert.match(await b.innerText('#profileBody'),/定位不准/)
 await snap(b,'coarse')
 for(const p of [a,b]){
  if(await p.isVisible('#profileSheet'))await tap(p,'#profileSheet .sheettop button')
  await tap(p,'#skyOptions');await tap(p,'#improveFix');await tap(p,'#yes');await idle(p)
  await tap(p,'#skyOptions');await tap(p,'#refreshFix');await idle(p)
 }
 await sync(a);await tap(a,'.nt-dot')
 await a.waitForSelector('#profileBody .profile-top');assert.match(await a.innerText('#profileBody'),/1 公里内/)
 await snap(a,'same')
 await tap(a,'#profileActions .primary')
 await a.fill('#msg','你也准备去看展吗？');await tap(a,'#send-chat')
 await sync(b);await tap(b,'.nt-dot');await tap(b,'#profileActions .primary')
 await b.waitForSelector('#thread :text("你也准备去看展吗")')
 await b.fill('#msg','对呀，周六下午一起去吧！');await tap(b,'#send-chat')
 await a.waitForSelector('#thread :text("周六下午")')
 for(const p of [a,b]){
  await p.waitForSelector('.outgoing .thread-face')
  await p.waitForSelector('.incoming .thread-face')
  assert(await p.evaluate(()=>[...document.querySelectorAll('.chat-message .bubble')].every(el=>{
   const t=el.closest('.chat-message').querySelector('.thread-face').getBoundingClientRect(),r=el.getBoundingClientRect()
   return (t.right<=r.left||r.right<=t.left)&&r.left>=0&&r.right<=innerWidth
  })))
  await snap(p,p===a?'pair':'pair-small')
  await tap(p,'#backChats')
  assert(await p.isVisible('#near'))
  await tab(p,'discover');await idle(p)
 }
 console.log('PASS low accuracy, same cell, manual refresh, both avatars, return to radar')
 await tap(a,'#openPost')
 await a.fill('#postText','周六想去看展，有人一起吗？')
 await tap(a,'#postSubmit');await a.waitForSelector('#composer',{state:'hidden'})
 await sync(b)
 await b.waitForSelector('#postFeed .post-like')
 await idle(b);await tap(b,'#postFeed .post-like')
 await tap(b,'#postFeed .post-comment')
 await b.fill('#commentText','下午几点集合呀？')
 await tap(b,'#commentForm button')
 await b.waitForSelector('.comment-row')
 await b.evaluate(()=>demoBack())
 await sync(a);await tab(a,'messages')
 await a.waitForSelector('.nav .has-replies')
 assert.match(await a.innerText('#socialInbox'),/评论了你的动态/)
 assert.match(await a.innerText('#socialInbox'),/1 人赞/)
 await a.waitForTimeout(2100);await snap(a,'inbox')
 await tap(a,'#socialInbox .social-link')
 await a.waitForSelector('.comment-row.highlight')
 await a.waitForSelector('#socialInbox',{state:'hidden'})
 await snap(a,'comment')
 await tap(a,'.comment-row .reply-link')
 await a.fill('#commentText','两点在图书馆门口见吧')
 await snap(a,'reply')
 await tap(a,'#commentForm button')
 await a.waitForSelector('.reply-name')
 await sync(b);await tab(b,'messages')
 assert.match(await b.innerText('#socialInbox'),/回复了你的评论/)
 await tap(b,'#socialInbox .social-link')
 await b.waitForSelector('.comment-row.highlight .reply-name')
 await snap(b,'reply-target')
 await b.waitForSelector('#socialInbox',{state:'hidden'})
 await sync(b)
 assert.equal(await b.locator('.has-replies').count(),0)
 await b.evaluate(()=>demoBack())
 await tab(b,'discover');await idle(b)
 await tap(b,'#postFeed .post-author');await tap(b,'#profileActions .primary')
 await b.waitForSelector('#chatTopic')
 await tap(b,'#chatTopic')
 assert.match(await b.inputValue('#msg'),/动态/)
 await tap(b,'#backChats')
 assert(await b.isVisible('#discover'))
 // Slow replies must never steal focus from a new draft.
 await idle(b)
 await b.evaluate(()=>{
  const base=NearLink.connectPair
  NearLink.connectPair=(id,code,payload)=>{
   if(JSON.parse(payload).op!=='comments')return base(id,code,payload)
   NearLink.connectPair=base
   setTimeout(()=>base(id,code,payload),1250)
  }
 })
 await tap(b,'#postFeed .post-comment')
 await tap(b,'#postFeed .post-comment')
 await tap(b,'#openPost')
 await b.fill('#postText','还在写草稿')
 await idle(b)
 assert(await b.isVisible('#composer'))
 assert.equal(await b.inputValue('#postText'),'还在写草稿')
 assert(!await b.isVisible('#commentSheet'))
 console.log('PASS post to chat and back, delayed double tap does not interrupt writing')
 assert.deepEqual(errors,[])
 console.log('PASS new feed, grouped like, reply, message badge, focus and durable read')
}
