// Run only after full-test.cjs against the disposable loopback service.
const https=require('node:https'),fs=require('node:fs'),assert=require('node:assert/strict'),c=require('node:crypto')
const {DatabaseSync}=require('node:sqlite')
const WebSocket=require('ws')
function openStream(localAddress,campus=false){
 return new Promise((ok,bad)=>{
  const socket=new WebSocket('wss://127.0.0.1:18443/events',{
   ca,localAddress,headers:{Authorization:'Bearer '+session,...(campus?{'X-NearTalk-Rooms':'2'}:{})},handshakeTimeout:3000
  })
  socket.on('error',bad)
  socket.once('message',raw=>JSON.parse(raw).type==='ready'?ok(socket):bad(Error('Missing ready')))
 })
}
const db=new DatabaseSync('db/devices.sqlite'),ca=fs.readFileSync('cert.pem')
const session=c.randomBytes(32).toString('hex')
const digest=c.createHash('sha256').update(session).digest('hex')
function request(localAddress,auth,body={},path='/full'){
 const headers={'Content-Type':'application/json','Accept-Encoding':'gzip'}
 if(auth)headers.Authorization='Bearer '+auth
 return new Promise((ok,bad)=>{
  const req=https.request({host:'127.0.0.1',port:18443,localAddress,ca,method:'POST',headers,path},res=>{
   let raw=''
   const compressed=res.headers['content-encoding']==='gzip'
   const stream=compressed?res.pipe(require('node:zlib').createGunzip()):res
   stream.on('error',bad)
   stream.setEncoding('utf8')
   stream.on('data',s=>raw+=s)
   stream.on('end',()=>ok({compressed,status:res.statusCode,retry:res.headers['retry-after'],raw}))
  })
  req.on('error',bad)
  req.end(JSON.stringify({version:12,op:'sync',...body}))
 })
}
;(async()=>{
 const wifi='127.0.0.2',mobile='127.0.0.3'
 db.prepare('UPDATE users SET session=?,expires=? WHERE id=2').run(digest,Date.now()+60000)
 const snapshot=await request(wifi,session,{build:92,campus:true,roomPreview:true})
 assert(snapshot.compressed&&JSON.parse(snapshot.raw).me.id===2)
 const first=await openStream(wifi)
 const closed=new Promise((ok,bad)=>{
  const timer=setTimeout(()=>bad(Error('Stale socket')),3000)
  first.once('close',()=>{clearTimeout(timer);ok()})
 })
 const second=await openStream(mobile)
 await closed
 assert.equal(second.readyState,WebSocket.OPEN)
 const owner=c.randomBytes(32).toString('hex')
 db.prepare('UPDATE users SET session=?,expires=? WHERE id=1').run(c.createHash('sha256').update(owner).digest('hex'),Date.now()+60000)
 async function checkEvents(s,expected){
  const peers=[]
  const done=new Promise((resolve,reject)=>{
   const timeout=setTimeout(()=>reject(Error('Missing group event')),4000)
   s.on('message',raw=>{
    const event=JSON.parse(raw)
    if(event.msg)peers.push(event.msg.peer)
    if(event.msg?.peer===0){clearTimeout(timeout);resolve()}
   })
  })
  for(const roomId of [2,1]){
   await new Promise(r=>setTimeout(r,450))
   assert.equal((await request(wifi,owner,{op:roomId===2?'room2':'room',roomId,command:'send',text:'group '+roomId+' '+expected.length})).status,200)
  }
  await done
  assert.deepEqual(peers,expected)
  s.terminate()
 }
 await checkEvents(second,[0])
 await checkEvents(await openStream(wifi,true),[-1,0])
 console.log('PASS campus WSS routing and legacy compatibility')
 console.log('PASS WSS address change with stale connection replacement')
 // An opt-in client receives the DB unread snapshot after ready. It is not
 // forwarded as a live message, and no private message text is exposed.
 const recovery=new WebSocket('wss://127.0.0.1:18443/events',{
  ca,localAddress:mobile,headers:{Authorization:'Bearer '+session,'X-NearTalk-Rooms':'2','X-NearTalk-Unread':'1'},handshakeTimeout:3000
 })
 const frames=await new Promise((ok,bad)=>{
  const events=[],timer=setTimeout(()=>bad(Error('Missing unread snapshot')),4000)
  recovery.on('error',bad)
  recovery.on('message',raw=>{
   events.push(JSON.parse(raw))
   if(events.length===2){clearTimeout(timer);ok(events)}
  })
 })
 assert.equal(frames[0].type,'ready');assert.equal(frames[0].unread,true)
 assert.equal(frames[1].type,'unread')
 assert(frames[1].rows.some(r=>r.peer===0&&r.unread>0))
 assert(frames[1].rows.some(r=>r.peer===-1&&r.unread>0))
 assert(frames[1].rows.every(r=>Object.keys(r).sort().join(',')==='peer,seq,unread'))
 // The receiving socket stays open during deletion from the list.
 await new Promise(resolve=>setTimeout(resolve,450))
 const opts={build:93,features:'delta1-room1',roomPreview:true,campus:true}
 const sent=await request(wifi,owner,{...opts,op:'send',target:2,kind:'text',text:'local',clientId:c.randomBytes(16).toString('hex')})
 assert.equal(sent.status,200)
 assert(sent.compressed,'large send response should negotiate gzip')
 console.log('PASS send gzip negotiation and decoded acknowledgement')
 const throughId=JSON.parse(sent.raw).ack.id
 const result=await request(mobile,session,{...opts,op:'clearChat',target:1,throughId,removeConversation:true,read:null,readThrough:0})
 assert.equal(result.status,200)
 assert.equal(JSON.parse(result.raw).peers.find(p=>p.id===1).unread,0)
 const deadline=Date.now()+3000
 while(frames.length<5&&Date.now()<deadline)await new Promise(r=>setTimeout(r,20))
 assert.deepEqual(frames.slice(2).map(e=>e.type),['message','refresh','unread'])
 assert.deepEqual(frames[4].rows.map(r=>r.peer),[0,-1])
 console.log('PASS live delete corrects recipient snapshot, both rooms preserved')
 recovery.terminate()
 // Two real TLS sessions: only the currently selected city may deliver events.
 const regional=new WebSocket('wss://127.0.0.1:18443/events',{ca,localAddress:mobile,headers:{Authorization:'Bearer '+session,'X-NearTalk-Region':'1','X-NearTalk-Unread':'1'}})
 const changes=[]
 regional.on('message',raw=>changes.push(JSON.parse(raw)))
 async function cityCall(user,op,body){
  const result=await request(wifi,user,{...opts,regional:true,op,...body})
  assert.equal(result.status,200)
  return JSON.parse(result.raw)
 }
 const until=async fn=>{
  for(let i=0;i<100;i++){if(fn())return;await new Promise(r=>setTimeout(r,30))}
  assert.fail('city event timeout')
 }
 try{
  await until(()=>changes.length>=2)
  assert(!changes[1].rows.some(x=>x.peer<=0))
  await cityCall(owner,'citySelect',{code:370100,previous:0})
  await cityCall(session,'citySelect',{code:310000,previous:0})
  const sendCity=async text=>{
   await new Promise(r=>setTimeout(r,500))
   await cityCall(owner,'cityRoom',{city:370100,roomId:1,command:'send',text,clientId:c.randomBytes(16).toString('hex')})
  }
  await sendCity('isolated text')
  await cityCall(session,'citySelect',{code:370100,previous:310000})
  await sendCity('local text')
  await until(()=>changes.some(e=>e.msg))
  const delivered=changes.filter(e=>e.msg)
  assert.equal(delivered.length,1)
  assert.equal(delivered[0].msg.peer,0)
  assert(!delivered[0].msg.text)
  assert.equal((await cityCall(session,'sync',{})).roomUnread,1)
  await cityCall(session,'citySelect',{code:0,previous:370100})
  assert.equal((await cityCall(session,'sync',{})).roomUnread,0)
  console.log('PASS real WSS city isolation, same-city event, cursor on switch, leave')
 }finally{regional.terminate()}
 console.log('PASS opt-in reconnect unread metadata over WSS')

 for(const ip of [wifi,mobile,wifi]){
  const r=await request(ip,session)
  assert.equal(r.status,200);assert.equal(JSON.parse(r.raw).me.id,2)
 }
 assert.equal((await request(mobile,null,{pad:'a'.repeat(25000)})).status,413)
 assert.equal((await request(mobile,null,{op:'manage',command:'invite'})).status,401)
 const stop=Date.now()+5000
 let limited=false
 for(let i=0;i<125&&Date.now()<stop;i++){
  const r=await request(mobile,null)
  if(r.status===429){assert.equal(r.retry,'10');limited=true;break}
  assert.equal(r.status,401)
 }
 assert(limited)
 assert.equal((await request(mobile,session)).status,200)
 assert.equal((await request(wifi,null)).status,401)
 db.prepare('UPDATE users SET expires=0 WHERE id=2').run()
 assert.equal((await request(wifi,session)).status,401)
 console.log('PASS full session across address changes, anonymous limits, shared egress, expiry and privileged access')
})().finally(()=>db.close())

