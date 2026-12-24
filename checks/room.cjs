// Run from ntlab03 worktree after bash lab/bundle.sh. Loopback only.
const fs=require('node:fs'),{execFileSync,fork}=require('node:child_process'),crypto=require('node:crypto')
const {DatabaseSync}=require('node:sqlite'),https=require('node:https'),{WebSocket}=require('../lab/node_modules/ws')
const {once}=require('events'),sleep=require('timers/promises').setTimeout,assert=require('assert/strict')
const tmp=fs.mkdtempSync('/tmp/room-')
const bundle=fs.readFileSync('lab/release.cjs','utf8')
const target=/\.listen\(18443, ["']0\.0\.0\.0["']\)/
assert(target.test(bundle))
fs.writeFileSync(tmp+'/server.cjs',bundle.replace(target,'.listen(0,"127.0.0.1",function(){process.send(this.address().port)})')+
 '\nprocess.on("message",()=>process.send({cpu:process.cpuUsage(),rss:process.memoryUsage().rss}))')
fs.mkdirSync(tmp+'/db')
execFileSync('openssl','req -new -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 1 -subj /CN=localhost -addext subjectAltName=IP:127.0.0.1 -keyout key.pem -out cert.pem'.split(' '),{cwd:tmp})
const ca=fs.readFileSync(tmp+'/cert.pem'),tokens=Array.from({length:200},()=>crypto.randomBytes(32).toString('hex'))
const group=async(n,f)=>Promise.all(Array.from({length:n},(_,i)=>f(i)))
const step=async(n)=>{
 const proc=fork(tmp+'/server.cjs',[],{cwd:tmp,stdio:['ignore','ignore','inherit','ipc']})
 const clients=[],agent=new https.Agent({keepAlive:true,maxSockets:48})
 try{
 const [port]=await once(proc,'message')
 const db=new DatabaseSync(tmp+'/db/devices.sqlite')
 db.exec('DELETE FROM users; DELETE FROM msgs; BEGIN')
 const add=db.prepare('INSERT INTO users(id,name,session,expires) VALUES(?,?,?,?)')
 for(let i=0;i<n;i++)add.run(i+1,'用户'+i,crypto.createHash('sha256').update(tokens[i]).digest('hex'),Date.now()+600000)
 db.exec('COMMIT');db.close()
 const metrics=async()=>{proc.send(1);return (await once(proc,'message'))[0]}
 const opts=i=>({ca,headers:{'Accept-Encoding':'gzip',Authorization:'Bearer '+tokens[i],'Content-Type':'application/json'}})
 function call(i,data={action:'read'}){
  return new Promise((ok,reject)=>{
   const req=https.request({...opts(i),agent,host:'127.0.0.1',port,path:'/sync',method:'POST'},r=>{
    const parts=[];r.on('data',b=>parts.push(b));r.on('end',()=>{
    const wire=Buffer.concat(parts)
    const raw=r.headers['content-encoding']==='gzip'?require('zlib').gunzipSync(wire):wire
    ok({...JSON.parse(raw),status:r.statusCode,bytes:wire.length,plain:raw.length})
   })
   })
   req.on('error',reject);req.end(JSON.stringify({room:'group',...data}))
  })
 }
 const received=new Set(),starts=new Map(),times=[]
 let bytes=0,duplicates=0
 async function open(i){
  const socket=new WebSocket('wss://127.0.0.1:'+port+'/events',opts(i));clients[i]=socket
  socket.on('message',data=>{
   const m=JSON.parse(data).msg
   if(!m||!starts.has(m.text))return
   const k=i+'-'+m.seq
   if(received.has(k))duplicates++
   received.add(k);times.push(performance.now()-starts.get(m.text));bytes+=data.length
  })
  await once(socket,'message')
 }
 for(let i=0;i<n;i+=10)await group(Math.min(10,n-i),j=>open(i+j))
 const before=await metrics(),t0=performance.now()
 let out=0
 for(let j=0;j<20;j++){
  const text='周六下午一起去看摄影展吗？我准备带相机，想去的朋友举个手 👋 '+j
  starts.set(text,performance.now())
  const ack=await call(j%n,{action:'send',text})
  assert.equal(ack.status,200);assert(!ack.error);out+=ack.bytes
  await sleep(Math.max(0,t0+(j+1)*200-performance.now()))
 }
 const elapsed=performance.now()-t0,after=await metrics()
 times.sort((a,b)=>a-b)
 const total=20*(n-1)
 const row={n,total,received:received.size,duplicates,p95ms:+times[Math.ceil(times.length*.95)-1].toFixed(2),
 cpuOneCorePct:+((after.cpu.user-before.cpu.user+after.cpu.system-before.cpu.system)/elapsed/10).toFixed(2),
 rssMiB:+(after.rss/1048576).toFixed(1),payloadMbps:+((out+bytes)*8/elapsed/1000).toFixed(3)}
 assert.equal(total,received.size);assert.equal(duplicates,0)
 const half=n/2
 for(let i=0;i<half;i++)clients[i].terminate()
 await sleep(100)
 const missed='断线期间'+n
 await call(n-1,{action:'send',text:missed})
 await group(half,open)
 await sleep(1050-Date.now()%1000)
 const burst=await group(n,i=>call(i))
 row.burst429=burst.filter(x=>x.status===429).length
 assert(burst.every(r=>r.status===200))
 row.uncompressedMB=+(burst.reduce((a,b)=>a+b.plain,0)/1e6).toFixed(3)
 row.burstMB=+(burst.reduce((a,b)=>a+b.bytes,0)/1e6).toFixed(3)
 await sleep(1050)
 let recovered=0
 for(let i=0;i<half;i+=25){
  const results=await group(Math.min(25,half-i),j=>call(i+j))
  recovered+=results.filter(r=>r.messages?.some(m=>m.text===missed)).length
  await sleep(320)
 }
 row.recovered=recovered;assert.equal(recovered,half)
 console.log(JSON.stringify(row));return row
 }finally{agent.destroy();clients.forEach(s=>s.terminate());proc.kill();await once(proc,'exit')}
}
;(async()=>{try{for(const n of [10,50,100,200])await step(n)}finally{fs.rmSync(tmp,{recursive:true,force:true})}})()
