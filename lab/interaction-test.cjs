'use strict'
const assert=require('node:assert/strict')
const db=new (require('node:sqlite').DatabaseSync)(':memory:')
const crypto=require('node:crypto')
const realNow=Date.now
let now=realNow()
Date.now=()=>now
try{
 db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,session TEXT,expires INTEGER,used INTEGER DEFAULT 0,day INTEGER,mute INTEGER DEFAULT 0);
 CREATE TABLE msgs(seq INTEGER PRIMARY KEY,id INTEGER,peer INTEGER,text TEXT,time INTEGER,report INTEGER DEFAULT 0)`)
 const tokens=[1,2,3].map(()=>crypto.randomBytes(32).toString('hex'))
 tokens.forEach((token,i)=>db.prepare('INSERT INTO users(id,name,session,expires) VALUES(?,?,?,?)')
  .run(i+1,'Test'+(i+1),crypto.createHash('sha256').update(token).digest('hex'),now+86400000))
 const core=require('./core.cjs')(db,{sockets:new Map(),notify(){}})
 const send=(i,op,extra={})=>core.request({version:12,build:98,op,...extra},tokens[i],'127.0.0.1')
 const nonce=()=>crypto.randomBytes(16).toString('hex')
 const alerts=i=>send(i,'sync').socialSignals
 const postId=send(0,'post',{text:'今晚去看展吗',clientId:nonce()}).post.id
 assert.equal(send(0,'sync',{build:97}).socialSignals,undefined)
 assert.equal(alerts(2).latest,postId)
 const like=(i,on)=>send(i,'like',{postId,on})
 like(0,true);like(1,true);like(1,true)
 const star=alerts(0).stars[0].star
 like(2,true)
 assert.equal(alerts(0).stars[0].total,2)
 send(1,'interactionRead',{postId,star})
 assert.equal(alerts(0).stars[0].total,2)
 send(0,'interactionRead',{postId,star})
 assert.equal(alerts(0).stars[0].total,1)
 like(2,false)
 assert.deepEqual(alerts(0).stars,[])
 const msg={postId,text:'在哪里',clientId:nonce()}
 const cid=send(1,'comment',msg).comments[0].id
 send(1,'comment',msg)
 assert.equal(alerts(0).alerts.length,1)
 const reply={postId,text:'图书馆',replyTo:cid,clientId:nonce()}
 const response=send(2,'comment',reply).comments.at(-1)
 assert.equal(response.reply.id,cid)
 assert.equal(send(0,'comments',{build:97,postId}).comments.at(-1).reply,undefined)
 assert.equal(alerts(0).alerts.length,2)
 assert.equal(alerts(1).alerts[0].reply,1)
 assert.deepEqual(alerts(2).alerts,[])
 send(0,'interactionRead',{postId,cids:[cid]})
 assert.equal(alerts(0).alerts[0].cid,response.id)
 assert.equal(alerts(0).alerts.length,1)
 const other=send(0,'post',{clientId:nonce(),text:'周末见'}).post.id
 assert.equal(send(2,'comment',{...reply,postId:other,clientId:nonce()}),403)
 db.exec('INSERT INTO peer_blocks(owner,target) VALUES(2,3)')
 assert.deepEqual(alerts(1).alerts,[])
 assert.equal(send(2,'comment',{...reply,clientId:nonce()}),403)
 assert.equal(send(2,'comments',{postId}).comments.at(-1).reply,undefined)
 db.exec('DELETE FROM peer_blocks')
 send(1,'deleteComment',{commentId:cid})
 assert.deepEqual(alerts(1).alerts,[])
 assert.equal(send(0,'comments',{postId}).comments.at(-1).reply,undefined)
 send(0,'deletePost',{postId})
 assert.deepEqual(alerts(0).alerts,[])
 console.log('PASS aggregated likes, scoped reads, reply targets, duplicate retry, blocks, deletion and legacy')
}finally{Date.now=realNow;db.close()}
