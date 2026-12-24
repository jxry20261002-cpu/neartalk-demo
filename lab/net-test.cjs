// Run only after full-test.cjs against the disposable loopback service.
const https=require('node:https'),fs=require('node:fs'),assert=require('node:assert/strict'),c=require('node:crypto')
const {DatabaseSync}=require('node:sqlite')
const WebSocket=require('ws')
function openStream(localAddress){
 return new Promise((ok,bad)=>{
  const socket=new WebSocket('wss://127.0.0.1:18443/events',{
   ca,localAddress,headers:{Authorization:'Bearer '+session},handshakeTimeout:3000
  })
  socket.on('error',bad)
  socket.once('message',raw=>JSON.parse(raw).type==='ready'?ok(socket):bad(Error('Missing ready')))
 })
}
const db=new DatabaseSync('db/devices.sqlite'),ca=fs.readFileSync('cert.pem')
const session=c.randomBytes(32).toString('hex')
const digest=c.createHash('sha256').update(session).digest('hex')
function request(localAddress,auth,body={},path='/full'){
 const headers={'Content-Type':'application/json'}
 if(auth)headers.Authorization='Bearer '+auth
 return new Promise((ok,bad)=>{
  const req=https.request({host:'127.0.0.1',port:18443,localAddress,ca,method:'POST',headers,path},res=>{
   let raw=''
   res.setEncoding('utf8')
   res.on('data',s=>raw+=s)
   res.on('end',()=>ok({status:res.statusCode,retry:res.headers['retry-after'],raw}))
  })
  req.on('error',bad)
  req.end(JSON.stringify({version:12,op:'sync',...body}))
 })
}
;(async()=>{
 const wifi='127.0.0.2',mobile='127.0.0.3'
 db.prepare('UPDATE users SET session=?,expires=? WHERE id=2').run(digest,Date.now()+60000)
 const first=await openStream(wifi)
 const closed=new Promise((ok,bad)=>{
  const timer=setTimeout(()=>bad(Error('Stale socket')),3000)
  first.once('close',()=>{clearTimeout(timer);ok()})
 })
 const second=await openStream(mobile)
 await closed
 assert.equal(second.readyState,WebSocket.OPEN)
 second.terminate()
 console.log('PASS WSS address change with stale connection replacement')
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
