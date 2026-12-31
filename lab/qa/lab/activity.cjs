'use strict'
const {fresh}=require('./unit.cjs'),assert=require('node:assert/strict'),c=require('node:crypto')
const events=[]
const {db,core,call}=fresh(false,'db/alerts.sqlite',(event,user)=>events.push([event,user]))
const nonce=()=>c.randomBytes(16).toString('hex')
const signals=id=>call(id,'sync').socialSignals
for(const id of [1,2,3])assert(call(id,'sync').me)
const postId=call(1,'post',{clientId:nonce(),text:'傍晚一起去散步'}).post.id
const comment=(uid,text,replyTo)=>call(uid,'comment',{postId,clientId:nonce(),text,replyTo})
const like=(uid,on)=>call(uid,'like',{postId,on})
const eventFor=uid=>[{type:'refresh'},uid]
events.length=0
like(2,true);like(2,true)
assert.deepEqual(events,[eventFor(1)])
const older=signals(1).stars[0].star
like(3,true)
assert.equal(signals(1).stars[0].total,2)
assert(call(1,'interactionRead',{postId,cids:[],star:older}).ok)
assert.equal(signals(1).stars[0].total,1)
like(3,false)
assert.equal(signals(1).stars.length,0)
const cid=comment(2,'带上相机吧').comments[0].id
events.length=0
comment(3,'好，明天见',cid)
assert.deepEqual(events,[eventFor(1),eventFor(2)])
assert.equal(signals(2).alerts[0].reply,1)
assert.equal(signals(3).alerts.length,0)
assert(call(1,'block',{target:3}).me)
assert.equal(signals(1).alerts.length,1)
assert.equal(like(3,true),404)
assert.equal(signals(1).stars.length,0)
assert(call(1,'unblock',{target:3}).me)
for(let i=0;i<11;i++)assert(comment(2,'评论 '+i).post)
const batch=signals(1)
assert.equal(batch.alerts.length,12)
assert.equal(batch.more,true)
assert(call(1,'interactionRead',{postId,cids:batch.alerts.map(row=>row.cid)}).ok)
assert.equal(signals(1).alerts.length,1)
assert.equal(signals(1).more,false)
assert(call(1,'deletePost',{postId}).ok)
assert.equal(signals(1).alerts.length,0)
assert.equal(signals(2).alerts.length,0)
core.vault.stop();db.close()
console.log('PASS targeted activity refresh, no duplicates or content in events, new like during read, reply, block, overflow, delete')
