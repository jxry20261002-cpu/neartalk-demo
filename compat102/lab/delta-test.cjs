// Offline regression fixture: no real devices, credentials or external services.
'use strict'
const {DatabaseSync}=require('node:sqlite'),crypto=require('node:crypto'),assert=require('node:assert/strict')
const db=new DatabaseSync(':memory:'),rand=()=>crypto.randomBytes(16).toString('hex'),sockets=new Map()
db.exec('CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,session TEXT,expires INTEGER,used INTEGER DEFAULT 0,day INTEGER,mute INTEGER DEFAULT 0);CREATE TABLE msgs(seq INTEGER PRIMARY KEY AUTOINCREMENT,id INTEGER,peer INTEGER,text TEXT,time INTEGER,report INTEGER DEFAULT 0)')
const tokens=[null,rand()+rand(),rand()+rand(),rand()+rand()]
const now=Date.now()
for(let id=1;id<=3;id++)db.prepare('INSERT INTO users(id,name,session,expires) VALUES(?,?,?,?)').run(id,'Test'+id,crypto.createHash('sha256').update(tokens[id]).digest('hex'),now+86400000)
db.prepare("INSERT INTO msgs(id,peer,text,time,report) VALUES(2,0,'expired report',?,1)").run(now-86400001)
const core=require('./core.cjs')(db,{sockets,notify(){}})
const call=(id,op,extra={})=>core.request({version:12,build:75,campus:true,roomPreview:true,op,...extra},tokens[id],'127.0.0.1')
let cursor
const sync=(args={})=>{
 const result=call(1,'sync',{delta:1,cursor,...args})
 assert(result.cursor)
 cursor=result.cursor
 return result
}
assert(call(3,'sync',{delta:1,build:76}).cursor)
assert(call(3,'pulse',{build:76}).pulse)
for(const build of [82,83,84,85,86,87,88,89,92]){
 const upgraded=call(3,"sync",{delta:1,build})
 assert(upgraded.cursor)
 assert(call(3,"pulse",{build}).pulse)
 assert.equal(call(3,"sync",{delta:1,build,cursor:upgraded.cursor}).base,upgraded.cursor)
}
const first=sync()
assert.equal(first.peers.length,2)
assert.equal(first.base,undefined)
const pulse=call(1,'pulse')
assert(pulse.pulse&&pulse.quota&&!pulse.me&&!pulse.peers)
assert.equal(sync().peers.length,0)
call(2,'loc',{cell:[3601,11700],offlineHour:true})
const radar=call(1,'loc',{delta:1,cursor,cell:[3600,11700],offlineHour:true})
assert.equal(radar.base,cursor)
cursor=radar.cursor
assert.equal(radar.peers.length,1)
assert.equal(radar.peers[0].range,2)
assert(!radar.peers[0].area)
db.exec("INSERT INTO portraits VALUES(2,'v1','sample')")
assert.equal(sync().peers[0].jpeg,'sample')
assert.equal(sync({known:['2:v1']}).peers.length,0)
assert.equal(sync().peers[0].jpeg,'sample')
db.exec('DELETE FROM portraits')
assert.equal(sync().peers[0].rev,undefined)
const insert=db.prepare("INSERT INTO direct(sender,recipient,body,ts) VALUES(?,?,?,?)")
insert.run(1,2,'out',now)
insert.run(2,1,'in',now)
let m=sync().peers[0]
assert.equal(m.unread,1);assert.equal(m.recent.body,'in')
assert.equal(sync({target:2,read:2,readThrough:2}).peers[0].unread,0)
const unchanged=sync({target:2})
assert(unchanged.sameThread&&!unchanged.messages)
assert.equal(sync({target:3}).messages.length,0)
assert.equal(sync({target:2}).messages.length,2)
call(2,'recall',{target:1,messageId:2})
const recalled=sync({target:2})
assert.equal(recalled.peers[0].recent.body,'[消息已撤回]')
assert.equal(recalled.messages.at(-1).body,'[消息已撤回]')
assert(call(1,'pinChat',{target:2,pinned:true}).peers[0].pinnedAt)
assert.equal(call(1,'deleteMessage',{target:2,messageId:2}).peers[0].recent.body,'out')
assert.equal(call(1,'clearChat',{target:2,throughId:2}).peers[0].recent,undefined)
assert.equal(sync().base,undefined)
call(2,'block',{target:1})
assert.deepEqual(sync().removed,[2])
call(2,'unblock',{target:1})
assert.equal(sync().peers[0].id,2)
const lost=cursor
sync()
assert.equal(sync({cursor:lost}).peers.length,2)
assert.equal(call(3,'sync',{delta:1,cursor}).base,undefined)
const old=call(1,'sync',{build:74,delta:1,cursor})
assert.equal(old.peers.length,2);assert(!old.cursor)
assert.equal(sync().base,undefined)
const message={kind:'text',target:2,text:'delta delivery',clientId:rand(),delta:1,cursor}
const delivery=call(1,'send',message)
assert.equal(delivery.base,cursor)
assert.equal(delivery.peers.length,1)
assert.equal(delivery.peers[0].recent.body,message.text)
assert.equal(delivery.messages[0].id,delivery.ack.id)
cursor=delivery.cursor
assert(sync({target:2}).sameThread)
const stamp=Date.now
Date.now=()=>now+125000
assert.equal(sync().base,undefined)
Date.now=stamp
db.exec('INSERT INTO privileges(uid,suspended) VALUES(2,1)')
assert.deepEqual(sync().removed,[2])
assert.equal(call(2,'pulse'),423)
assert.equal(call(2,'sync',{delta:1}),423)
console.log('PASS delta, pulse, legacy, viewer isolation, radar, avatar, read, recall, pin, tombstones, expiry, blocks')
