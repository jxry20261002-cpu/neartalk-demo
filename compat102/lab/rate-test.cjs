'use strict'
const {DatabaseSync}=require('node:sqlite'),assert=require('node:assert/strict'),crypto=require('node:crypto')
const db=new DatabaseSync(':memory:'),sockets=new Map(),now=Date.now()
db.exec('CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,session TEXT,expires INTEGER,used INTEGER DEFAULT 0,day INTEGER,mute INTEGER DEFAULT 0);CREATE TABLE msgs(seq INTEGER PRIMARY KEY AUTOINCREMENT,id INTEGER,peer INTEGER,text TEXT,time INTEGER,report INTEGER DEFAULT 0)')
const tokens=Array.from({length:4},()=>crypto.randomBytes(32).toString('hex'))
for(let i=1;i<=4;i++)db.prepare('INSERT INTO users(id,name,session,expires) VALUES(?,?,?,?)').run(i,'Test'+i,crypto.createHash('sha256').update(tokens[i-1]).digest('hex'),now+86400000)
const events=[]
const core=require('./core.cjs')(db,{sockets,notify(e,to){
 if(e.reconcile)events.push([to,core.unreadSnapshot(to,true)])
}})
const call=(id,op,args={})=>core.request({version:12,build:84,campus:true,roomPreview:true,op,...args},tokens[id-1],'127.0.0.1')
// A fixed clock keeps budget rollover independent of runner speed.
const original=Date.now
let stamp=now
Date.now=()=>stamp
try{
 for(let i=0;i<90;i++)assert.equal(call(2,'pulse',{build:93,features:'delta1-room1'}).pulse,true)
 assert.equal(call(2,'follow',{target:1,on:true}),429)
 assert(call(3,'follow',{target:1,on:true}).profile)
 stamp+=60000
 assert(call(2,'follow',{target:1,on:true}).profile)
}finally{Date.now=original;db.close()}
console.log('PASS 90 requests per minute, follow 429 boundary, account isolation and recovery')
