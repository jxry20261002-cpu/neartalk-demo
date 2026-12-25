'use strict'
// A single low-rate E2E check against the configured lab only. No user data.
const https=require('node:https'),tls=require('node:tls'),WebSocket=require('ws'),fs=require('node:fs'),c=require('node:crypto'),assert=require('node:assert/strict')
const keys=fs.readFileSync(process.argv[2],'utf8')
const local=process.argv[4]==='loopback'
const host=local?'127.0.0.1':process.env.HOST, port=local?19753:18443
const pin='52:7B:CC:4A:67:74:9B:14:A9:BF:B1:DE:02:AC:33:B0:49:D7:3D:25:C8:F5:AE:7C:E8:23:80:FD:C2:BF:46:6F'
const result={start:new Date().toISOString(),local,health:[],requests:[],events:[],stages:[],bytes:{up:0,down:0},media:[],checks:0}
let ca,agent,aborted=false,closed=false,opened=false,errors=0
const peers=[],events=[],wait=n=>new Promise(r=>setTimeout(r,n)),t=()=>performance.now(),ms=x=>+x.toFixed(1)
const check=(cond,reason)=>{if(!cond)throw Error(reason);result.checks++}
const random=()=>c.randomBytes(16).toString('hex')
function getCA(){
 const start=t()
 return new Promise((resolve,reject)=>{
  const s=tls.connect({host,port,rejectUnauthorized:false,signal:AbortSignal.timeout(8000)})
  s.on('error',reject);s.once('connect',()=>result.tcp=ms(t()-start))
  s.once('secureConnect',()=>{
   result.tls=ms(t()-start)
   const cert=s.getPeerCertificate();s.destroy()
   if(!local&&cert.fingerprint256!==pin)return reject(Error('pin mismatch'))
   resolve(cert.raw.toString('base64').match(/.{1,64}/g).join('\n').replace(/^/,'-----BEGIN CERTIFICATE-----\n')+'\n-----END CERTIFICATE-----\n')
  })
 })
}
function media(){
 // Use tiny existing test fixtures with standards-defined metadata padding.
 const pic=fs.readFileSync('server/fixture.jpg'),voice=fs.readFileSync('server/fixture.m4a')
 const segment=Buffer.alloc(48000,32);segment.writeUInt16BE(0xffef);segment.writeUInt16BE(segment.length-2,2)
 const free=Buffer.alloc(81000);free.writeUInt32BE(free.length);free.write('free',4)
 return [Buffer.concat([pic.subarray(0,2),segment,pic.subarray(2)]),Buffer.concat([voice,free])]
}
const [pic,voice]=media(),out=process.argv[3]
const save=()=>fs.writeFileSync(out,JSON.stringify(result))
const secret=i=>c.createHmac('sha256',keys).update(String(i)).digest('hex')
let halted='',current,deadline=t()+2400000
const pending=new Set(),cursors=[],deliveries=new Map()
const fail=reason=>{if(!halted)halted=reason}
const quant=values=>{
 const v=[...values].sort((a,b)=>a-b)
 return v.length?{n:v.length,mean:ms(v.reduce((a,b)=>a+b,0)/v.length),p50:ms(v[Math.floor(.5*v.length)]),p95:ms(v[Math.ceil(.95*v.length)-1]),max:ms(v.at(-1))}:{n:0}
}
function request(path,i=-1,data=null,extra={}){
 const bundle=path==='begin'
 const payload=bundle?data:data?JSON.stringify({version:12,build:82,campus:true,roomPreview:true,reviewAware:true,...data}):''
 const headers={'X-Lab-Key':keys,'Accept-Encoding':'gzip',...extra}
 if(i>=0)headers.Authorization='Bearer '+secret(i)
 if(data)Object.assign(headers,{'Content-Type':bundle?'application/octet-stream':'application/json','Content-Length':Buffer.byteLength(payload)})
 if(path==='health')delete headers['X-Lab-Key']
 const start=t(),post=['begin','full','mark','end'].includes(path)
 return new Promise((resolve,reject)=>{
  const req=https.request({host,port,agent,ca,headers,path:path==='health'?'/health':'/qa50/'+path,
   method:post?'POST':'GET',signal:AbortSignal.timeout(12000)},res=>{
    const b=[]
    res.on('data',buf=>b.push(buf));res.on('error',reject)
    res.on('end',()=>{
     const buf=Buffer.concat(b)
     if(res.statusCode!==200)return reject(Error('HTTP '+res.statusCode+' '+path))
     const dt=t()-start
     if(path==='health'){
      result.health.push(ms(dt))
      if(buf.toString()!=='NTLAB03_OK')return reject(Error('health'))
      return resolve()
     }
     if(i>=0){
      const k=data.kind||data.op
      ;(current.ops[k]??=[]).push(ms(dt))
      if(current.bucket)current.bucket(start).http.push(ms(dt))
      current.up+=Buffer.byteLength(payload);current.down+=buf.length
      if(dt>4500)fail('request latency')
     }
     try{
      const decoded=res.headers['content-encoding']==='gzip'?require('node:zlib').gunzipSync(buf,{maxOutputLength:9000000}):buf
      if(i>=0&&decoded!==buf){
       current.zipped=(current.zipped||0)+1
       current.saved=(current.saved||0)+decoded.length-buf.length
      }
      resolve(JSON.parse(decoded))
     }catch{reject(Error('invalid response'))}
    })
   })
  req.on('error',reject);req.end(payload)
 })
}
async function rpc(i,op,extra={}){
 const inc=['send','sync','loc'].includes(op),cursor=cursors[i]
 const call=()=>request('full',i,{op,...extra,...inc?{delta:1,cursor}:{}})
 let v
 try{v=await call()}catch(e){
  if(!['pulse','sync'].includes(op)||e.code!=='ECONNRESET'||halted)throw e
  result.retries=(result.retries||0)+1;v=await call()
 }
 if(inc){
  check(v.me?.id===i+1&&v.cursor&&(!v.base||v.base===cursor),'cursor')
  current[v.base?'delta':'initial']++
  cursors[i]=v.cursor
 }
 if(op==='pulse')check(v.pulse&&v.quota,'pulse')
 return v
}
function connect(i){
 return new Promise((resolve,reject)=>{
  const ws=new WebSocket('wss://'+host+':'+port+'/qa50/events',{ca,headers:{
   'X-Lab-Key':keys,Authorization:'Bearer '+secret(i),'X-NearTalk-Rooms':'2'},handshakeTimeout:10000,
   perMessageDeflate:false})
  peers[i]=ws
  const expiry=setTimeout(()=>reject(Error('WSS ready')),13000)
  ws.on('message',raw=>{
   const e=JSON.parse(raw)
   if(e.type==='ready'){clearTimeout(expiry);resolve();return}
   if(!e.msg)return
   const {peer,id,seq}=e.msg
   const k=[id,peer,seq].join(',')
   if(peer>0?peer!==i+1:i===id-1||Math.floor(i/500)!==Math.floor((id-1)/500))fail('delivery isolation')
   if(!deliveries.has(k))deliveries.set(k,new Map())
   const batch=deliveries.get(k)
   if(batch.has(i))fail('duplicate')
   batch.set(i,t())
  })
  ws.on('error',()=>{if(!closed)fail('WSS error');reject(Error('WSS error'))})
  ws.on('close',()=>{clearTimeout(expiry);if(!closed)fail('WSS closed');reject(Error('WSS closed'))})
 })
}
function task(p){
 pending.add(p)
 p.catch(e=>fail(e.code||e.message)).finally(()=>pending.delete(p))
}
const grid=i=>({cell:[3650+(i%6),11688+(i%7)],offlineHour:true})
async function send(i,kind){
 const start=t(),clientId=random(),target=i+2,text='测试消息 '+clientId.slice(0,10)
 let row,peer=target,seq,count=1
 if(kind==='room'||kind==='room2'){
  peer=kind==='room'?0:-1
  count=Math.min(current.n,500)-1
  const v=await rpc(i,kind,{command:'send',text,roomId:1-peer,clientId})
  seq=v.messages.find(m=>m.text===text)?.seq
 }else{
  const blob=kind==='image'?pic:kind==='voice'?voice:null
  const k=kind==='image'?'jpeg':'audio'
  row=await rpc(i,'send',{clientId,kind,target,text,...blob?{[k]:blob.toString('base64')}:{}})
  seq=row.ack?.id
  if(blob){
   const media=await rpc(target-1,kind,{messageId:seq,target:i+1})
   check(media[k]===blob.toString('base64'),'media integrity')
   current.media.push({kind,ms:ms(t()-start),bytes:blob.length})
  }
 }
 check(!!seq,'send receipt')
 current.acks.push({key:[i+1,peer,seq].join(','),count,kind,start})
}
async function status(){
 const s=await request('state')
 result.last=s
 if(s.stop||s.phase!=='ready')fail(s.stop||s.phase)
 if(s.stats?.errors||s.stats?.overflows)fail('server errors')
 return s
}
async function stage(n){
 current={n,ops:{},up:0,down:0,initial:0,delta:0,acks:[],media:[],ticks:0,skipped:0,notice:[],expected:0,received:0}
 result.stages.push(current)
 await request('mark',-1,null,{'X-Lab-Stage':n})
 const begin=peers.length
 current.from=(await status()).samples
 let next=t()
 for(let i=begin;i<n&&!halted;i++){
  const k=i
  task((async()=>{await connect(k);await rpc(k,'loc',grid(k))})())
  next+=local?45:145
  await wait(Math.max(0,next-t()))
  if(pending.size>26)fail('ramp backlog')
  if(i%36===35)await status()
 }
 await Promise.allSettled([...pending])
 if(!halted){
  current.rampBytes=current.down;current.rampSaved=current.saved||0;current.saved=current.zipped=0
  current.rampLoc=quant(current.ops.loc||[])
  current.ops={};current.down=current.up=0
  // Pace a preparatory round of real foreground heartbeats. Keep both the
  // same maximum socket count and the 64 outstanding task stop condition.
  const warm=t(),span=local?3000:15000
  let step=0
  while(!halted&&t()-warm<span){
   const elapsed=t()-warm
   const target=n/5000*(0.1*elapsed+0.45*elapsed*elapsed/span)
   while(step<target&&!halted){
    if(pending.size>=64){fail('warm concurrency guard');break}
    task(rpc(step++%n,'pulse'))
   }
   await wait(10)
  }
  await Promise.allSettled([...pending])
  current.warm=quant(current.ops.pulse||[])
  current.ops={};current.down=current.up=0
  const before=await status()
  current.measure=before.samples
  if(before.ws!==n)fail('socket count')
 }
 const base=t(),duration=local?15000:1800000
 const actors=new Set(),busy=new Set()
 const buckets=Array.from({length:30},()=>({http:[],notice:[],actors:new Set()}))
 const bucket=at=>buckets[Math.max(0,Math.min(29,Math.floor((at-base)/60000)))]
 current.bucket=bucket
 let tick=0,msg=0,monitor=base+3000,nextSend=base+900
 while(!halted&&t()-base<duration){
  if(t()>deadline){fail('time limit');break}
  if(t()>=monitor){
   monitor+=4000
   task(status());task(request('health'))
  }
  if(t()>=nextSend){
   const kind=['text','room','image','room2','voice','text'][msg%6]
   // Distribute senders across the first zone. Keep the exact same
   // group fanout, media sizes, per-stage rates and membership rules.
   const i=2*(msg%Math.min(149,n/2))
   if(!busy.has(i)&&!busy.has(i+1)){
    busy.add(i);busy.add(i+1)
    task(send(i,kind).finally(()=>{busy.delete(i);busy.delete(i+1)}))
    nextSend+=local?1900:Math.max(1100,Math.min(3000,150000/n));msg++
   }
  }
  while(t()>=base+5000*tick/n&&!halted){
   const i=tick%n,turn=Math.floor(tick/n)
   tick++
   if(busy.has(i)){current.skipped++;continue}
   if(pending.size>=64){fail('client concurrency guard');break}
   const index=bucket(t())
   const op=(turn+i)%4?'pulse':(turn+Math.floor(i/4))%3?'sync':'loc'
   busy.add(i)
   task(rpc(i,op,op==='loc'?grid(i):{}).then(()=>{actors.add(i);index.actors.add(i);current.ticks++}).finally(()=>busy.delete(i)))
  }
  await wait(10)
 }
 await Promise.allSettled([...pending])
 current.extraFull=current.initial-(current.rampLoc?.n||0)
 current.seconds=ms((t()-base)/1000)
 current.actors=actors.size
 const until=t()+5000
 for(const a of current.acks){
  while(!halted&&t()<until&&(deliveries.get(a.key)?.size||0)<a.count)await wait(50)
  const list=deliveries.get(a.key)||new Map()
  current.expected+=a.count;current.received+=list.size
  for(const v of list.values()){current.notice.push(ms(v-a.start));bucket(a.start).notice.push(ms(v-a.start))}
  if(a.count!==list.size)fail('incomplete notifications')
 }
 current.perMinute=buckets.filter(b=>b.http.length).map(b=>({http:quant(b.http),notice:quant(b.notice),actors:b.actors.size}))
 delete current.bucket
 const after=await status()
 current.to=after.samples
 current.clients=after.ws
 const samples=[]
 for(let k=current.from;k<after.samples;k+=100)samples.push(...await request('series/'+k))
 const window=samples.slice((current.measure??current.from)-current.from)
 current.minutes=[]
 for(let offset=0;offset<window.length;offset+=60){
  const slice=window.slice(offset,offset+60)
  current.minutes.push({n:slice.length,cpu:quant(slice.map(s=>s.cpu)).mean,tx:quant(slice.map(s=>s.tx)).mean,free:Math.round(Math.min(...slice.map(s=>s.free))/1048576),rss:Math.round(Math.max(...slice.map(s=>s.rss))/1048576),ws:Math.min(...slice.map(s=>s.ws))})
 }
 current.tail=window.slice(-8).map(({cpu,tx,ws,queue})=>[cpu,tx,ws,queue])
 current.livePeak=Math.max(0,...samples.map(s=>s.ws||0))
 current.readings=window.length
 for(const field of ['cpu','app','tx','rx','queue'])current[field]=quant(window.map(s=>s[field]))
 if(window.length){
  current.minFreeMiB=ms(Math.min(...window.map(s=>s.free))/1048576)
  current.peakServiceMiB=ms(Math.max(...window.map(s=>s.mem))/1048576)
  current.peakRssMiB=ms(Math.max(...window.map(s=>s.rss))/1048576)
  current.dbQueries=window.at(-1).sql-window[0].sql
  current.dbMs=ms((window.at(-1).ms-window[0].ms)/Math.max(1,current.dbQueries))
  current.meanMbps=+(window.reduce((a,s)=>a+s.tx*s.dt,0)/window.reduce((a,s)=>a+s.dt,0)).toFixed(3)
 }
 current.notice=quant(current.notice)
 const total=Object.values(current.ops).flat()
 current.http=quant(total)
 current.messages=current.acks.length
 delete current.acks
 current.ops=Object.fromEntries(Object.entries(current.ops).map(([k,v])=>[k,quant(v)]))
 if(!halted&&(current.perMinute.some(b=>b.actors!==n||b.http.p95>1600||b.notice.p95>1800)||current.notice.p95>1800||current.http.p95>1600||current.meanMbps>=2.4||current.cpu.mean>80||
   current.skipped>tick*.08||current.clients!==n||current.actors!==n||current.readings<duration/1000*.8))fail('quality guard')
 current.stop=halted;current.pass=!halted
 save()
}
async function run(){
 ca=await getCA()
 agent=new https.Agent({keepAlive:true,maxSockets:56,maxFreeSockets:56,ca})
 await request('health')
 const archives=await require('./packages.cjs').download()
 opened=true
 for(let pos=0;pos<archives.length;pos+=262144){
  const piece=archives.subarray(pos,pos+262144)
  const ack=await request('begin',-1,piece,{'X-Lab-Offset':pos})
  check(ack.offset===pos+piece.length,'transfer')
 }
 const by=t()+210000
 while(t()<by){
  await wait(2000)
  const s=await request('state');result.last=s;save()
  if(s.stop)throw Error(s.stop)
  if(s.phase==='ready')break
 }
 check(result.last.phase==='ready','setup timeout')
 for(const n of (local?[50,100]:[300])){
  await stage(n)
  if(halted)break
  await wait(3000)
 }
}
run().catch(e=>fail(e.code||e.message)).finally(async()=>{
 closed=true
 for(const ws of peers)ws?.terminate()
 try{
  if(opened){
   await request('end')
   for(let i=0;i<40;i++){
    await wait(1000)
    result.final=await request('state')
    if(result.final.phase==='done')break
   }
  }
  await request('health')
 }catch{result.cleanupCheck=false}
 agent?.destroy()
 result.stop=halted;result.end=new Date().toISOString();result.health=quant(result.health)
 save()
 process.exitCode=result.final?.clean&&result.stages.some(x=>x.pass)?0:1
})
