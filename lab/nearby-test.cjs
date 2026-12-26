'use strict'
const assert=require('node:assert/strict')
const {position,deadline,active,pause,ONLINE_MS}=require('./nearby.cjs')
const minute=60000,hour=60*minute
const fix={cell:[3022,12000],shareArea:true,offlineHour:true}
const p=position(fix,0),pos=new Map([[1,p]])
for(let t=0;t<3*minute;t+=2500)active(pos,1,t)
pause(p,3*minute)
pause(p,6*minute)
assert.equal(deadline(p),3*minute+hour)
assert.ok(deadline(p)>3*minute+hour-1)
active(pos,1,8*minute)
assert.equal(deadline(p),8*minute+ONLINE_MS+hour)
pause(p,9*minute)
assert.equal(deadline(p),8*minute+ONLINE_MS+hour)
active(pos,1,20*minute)
assert.equal(pos.has(1),false)
const old=position({...fix,offlineHour:undefined},0)
pause(old,minute)
assert.equal(deadline(old),15*minute)
const stale=position(fix,0)
pos.set(1,stale)
active(pos,1,15*minute-1)
assert.equal(deadline(stale),15*minute)
console.log('PASS nearby pause, lost heartbeat, resume, freshness, old consent and 1-hour cutoff')

// Exercise the actual peer list on an isolated DB without waiting an hour.
const db=new (require('node:sqlite').DatabaseSync)(':memory:')
const crypto=require('node:crypto')
const realNow=Date.now
let now=realNow()
Date.now=()=>now
try{
 db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,session TEXT,expires INTEGER,used INTEGER DEFAULT 0,day INTEGER,mute INTEGER DEFAULT 0);
 CREATE TABLE msgs(seq INTEGER PRIMARY KEY,id INTEGER,peer INTEGER,text TEXT,time INTEGER,report INTEGER DEFAULT 0)`)
 const tokens=[1,2].map(()=>crypto.randomBytes(32).toString('hex'))
 tokens.forEach((token,i)=>db.prepare('INSERT INTO users(id,name,session,expires) VALUES(?,?,?,?)')
  .run(i+1,'Test'+(i+1),crypto.createHash('sha256').update(token).digest('hex'),now+86400000))
 const core=require('./core.cjs')(db,{sockets:new Map(),notify(){}})
 const send=(i,op,extra={})=>core.request({version:12,op,...extra},tokens[i],'127.0.0.1')
 const observe=()=>send(0,'loc',{...fix,areas:true}).peers[0]
 const visible=()=>{
  const peer=observe()
  assert.equal(peer.online,false);assert.equal(peer.range,2);assert.deepEqual(peer.area,[30.22,120])
 }
 const absent=()=>{
  const peer=observe()
  assert.equal(peer.range,null);assert.equal(peer.area,undefined)
 }
 send(1,'loc',fix)
 now+=2*minute
 send(1,'sync')
 now+=500
 send(1,'pause')
 now+=hour-1000
 visible()
 send(1,'inbox')
 now+=1000
 absent()
 send(1,'loc',fix)
 now+=ONLINE_MS+hour-1
 visible()
 now++
 absent()
 send(1,'loc',{...fix,offlineHour:false})
 send(1,'pause')
 now+=15*minute
 absent()
 send(1,'loc',fix)
 send(1,'logout')
 absent()
 console.log('PASS real peer list before and at expiry, inactive notification check, old clients and logout')
}finally{Date.now=realNow;db.close()}
