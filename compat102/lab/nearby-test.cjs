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
 const current=()=>send(0,'loc',{...fix,areas:true,build:98}).peers[0]
 assert.equal(current().range,1)
 assert.equal(current().area,undefined)
 assert.equal(send(0,'loc',{...fix,build:97}).peers[0].fix,undefined)
 send(1,'loc',{...fix,build:98,coarse:true,cell:[3022,12003]})
 assert.equal(current().range,5)
 assert.equal(current().sector,2)
 assert.deepEqual(current().fix,{age:0,uncertain:true})
 send(1,'pause')
 now+=6*minute
 assert.equal(current().online,false)
 assert.deepEqual(current().fix,{age:6,uncertain:true})
 send(1,'loc',{...fix,build:98})
 assert.deepEqual(current().fix,{age:0,uncertain:false})
 assert.equal(current().sector,null)
 assert.equal(current().range,1)
 console.log('PASS coarse and refreshed fixes, offline age and pre-98 compatibility')
 send(1,'logout')
 absent()
 console.log('PASS real peer list before and at expiry, inactive notification check, old clients and logout')
}finally{Date.now=realNow;db.close()}

{
 const {sector,band}=require('./nearby.cjs'),check=require('node:assert/strict')
 for(let i=0;i<8;i++){
  const a=i*Math.PI/4
  check.equal(sector([36,117],[36+.02*Math.cos(a),117+.02*Math.sin(a)]),i)
 }
 check.equal(sector([36,117],[36,117]),null)
 check.equal(sector(null,[36,117]),null)
 check.equal(sector([0,179.99],[0,-179.99]),2)
 const distances=[0,1,1.01,2,4,9,12,20,20.01]
 check.deepEqual(distances.map(k=>band(k,96)),[2,2,2,2,5,10,15,20,null])
 check.deepEqual(distances.map(k=>band(k,97)),[1,1,2,2,5,10,20,20,null])
 console.log('PASS coarse sectors, coincident cells, old and new bands')
}
const sky=require('./nearby.cjs')
assert.equal(sky.band(20.1,100),null)
assert.equal(sky.band(20.1,99,true),null)
assert.equal(sky.band(20.1,100,true),50)
assert.equal(sky.band(50,100,true),50)
assert.equal(sky.band(50.001,100,true),null)
assert.equal(position({...fix,build:99,sky50:true},0).sky50,false)
assert.equal(position({...fix,build:100},0).sky50,false)
console.log('PASS legacy and opt-in 50 km boundaries')
{
 const {DatabaseSync}=require('node:sqlite'),c=require('node:crypto')
 const db=new DatabaseSync(':memory:')
 db.exec('CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT UNIQUE,session TEXT UNIQUE,expires INTEGER,used INTEGER DEFAULT 0,day INTEGER,mute INTEGER DEFAULT 0);CREATE TABLE msgs(seq INTEGER PRIMARY KEY AUTOINCREMENT,id INTEGER,peer INTEGER,text TEXT,time INTEGER,report INTEGER DEFAULT 0)')
 const tokens=[null,c.randomBytes(32).toString('hex'),c.randomBytes(32).toString('hex')]
 for(const id of [1,2])db.prepare('INSERT INTO users(id,name,session,expires) VALUES(?,?,?,?)').run(id,'Test'+id,c.createHash('sha256').update(tokens[id]).digest('hex'),Date.now()+86400000)
 const core=require('./core.cjs')(db,{sockets:new Map(),notify(){}})
 const loc=(id,sky50,build=100,y=11732)=>core.request({op:'loc',version:12,build,sky50,cell:[3600,id===1?11700:y]},tokens[id],'127.0.0.1')
 loc(1,true)
 assert.equal(loc(2,false).peers[0].range,null)
 assert.equal(loc(2,true,99).peers[0].range,null)
 const both=loc(2,true)
 assert.equal(both.skyRadius,50)
 assert.equal(both.peers[0].range,50)
 assert.equal(both.peers[0].area,undefined)
 assert.equal(loc(2,true,100,11765).peers[0].range,null)
 db.close()
 console.log('PASS two-party distance consent, legacy client and outside 50 km')
}
