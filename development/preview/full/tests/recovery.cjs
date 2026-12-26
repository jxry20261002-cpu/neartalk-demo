// Use only the ephemeral TLS / SQLite instance created by full/check.cjs.
'use strict'
const https=require('node:https'),WebSocket=require('ws'),assert=require('node:assert/strict')
const {once}=require('node:events'),{randomBytes}=require('node:crypto')
const wait=require('node:timers/promises').setTimeout
module.exports=async({ca,tokens,proc})=>{
 const opts={host:'127.0.0.1',port:18443,ca,agent:false}
 function call(who,op,args={}){
  return new Promise((ok,no)=>{
   const req=https.request({...opts,path:'/full',method:'POST',headers:{
    Authorization:'Bearer '+tokens[who-1],'Content-Type':'application/json'}},res=>{
     let text=''
     res.on('data',chunk=>text+=chunk)
     res.on('end',()=>{
      if(res.statusCode!==200)return no(Error(op+' HTTP '+res.statusCode))
      try{ok(JSON.parse(text))}catch(e){no(e)}
     })
    })
   req.setTimeout(4000,()=>req.destroy(Error('request timeout')))
   req.on('error',no)
   req.end(JSON.stringify({version:12,op,campus:true,roomPreview:true,build:95,features:'delta1-room1',...args}))
  })
 }
 for(let i=0;i<60;i++){
  assert.equal(proc.exitCode,null)
  try{await call(2,'sync');break}catch(e){
   if(e.code!=='ECONNREFUSED'||i===59)throw e
   await wait(150)
  }
 }
 let socket
 const events=[],snapshots=[]
 async function connect(localAddress){
  socket=new WebSocket('wss://127.0.0.1:18443/events',{ca,localAddress,handshakeTimeout:4000,
   headers:{Authorization:'Bearer '+tokens[1],'X-NearTalk-Rooms':'2','X-NearTalk-Unread':'1'}})
  socket.on('message',raw=>{const e=JSON.parse(raw);if(e.type==='message')events.push(e.msg);if(e.type==='unread')snapshots.push(e.rows)})
  const [ready]=await once(socket,'message',{signal:AbortSignal.timeout(5000)})
  const r=JSON.parse(ready);assert.equal(r.type,'ready');return r.unread===true
 }
 async function deliver(roomId,text){
  const op=['send','room','room2'][roomId],clientId=randomBytes(16).toString('hex')
  const payload=roomId?{roomId,command:'send',clientId,text}:{clientId,text,target:2,kind:'text'}
  await wait(460)
  const result=await call(1,op,payload)
  const retry=await call(1,op,payload)
  if(!roomId){assert(result.ack?.id);assert.equal(retry.ack?.id,result.ack.id)}
 }
 const count=d=>[d.peers.find(p=>p.id===1).unread,...d.rooms.map(r=>r.unread)]
 try{
  await connect('127.0.0.2')
  const before=count(await call(2,'sync'))
  const done=once(socket,'close')
  socket.terminate();await done
  for(let i=0;i<3;i++)await deliver(i,'离线消息'+i)
  snapshots.length=0
  const supportsRecovery=await connect('127.0.0.3')
  if(process.env.NT_REQUIRE_UNREAD==='1')assert(supportsRecovery,'paired service did not advertise unread recovery')
  await wait(1200)
  if(supportsRecovery){
   assert.equal(snapshots.length,1,'expected one fresh unread snapshot')
   const rows=snapshots.at(-1)
   assert(rows,'server advertised recovery without a snapshot')
   assert.deepEqual([1,0,-1].map(peer=>rows.find(r=>r.peer===peer)?.unread||0),before.map(n=>n+1))
   assert.equal(events.length,0,'recovery must not replay live message events')
   console.log('PASS reconnect snapshot restores unread counts for 3/3 conversations')
   const closed=once(socket,'close');socket.terminate();await closed
   const prior=snapshots.length
   assert(await connect('127.0.0.2'));await wait(200)
   assert.equal(snapshots.length,prior+1)
   assert.deepEqual(snapshots.at(-1),rows,'repeated reconnect returns same watermarks')
  }else console.log('OBSERVED reconnect: background message events in 1200 ms =',events.length,'of 3')
  const state=await call(2,'sync',{target:1})
  assert.deepEqual(count(state),before.map(n=>n+1))
  assert.equal(state.messages.filter(m=>m.body==='离线消息0').length,1)
  for(const roomId of [1,2]){
   const r=await call(2,roomId===1?'room':'room2',{roomId})
   assert.equal(r.messages.filter(m=>m.text==='离线消息'+roomId).length,1)
  }
  console.log('PASS reconnect sync retrieves 3/3 messages once with correct unread deltas despite retries')
  events.length=0
  for(let i=0;i<3;i++)await deliver(i,'在线消息'+i)
  await wait(300)
  assert.deepEqual(events.map(e=>e.peer),[2,0,-1])
  assert.deepEqual(count(await call(2,'sync')),before.map(n=>n+2))
  console.log('PASS online event routing, 3/3, no duplicate delivery despite retries')
 }finally{socket?.terminate()}
}
