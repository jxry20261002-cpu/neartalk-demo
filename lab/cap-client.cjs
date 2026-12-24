'use strict'
// A single low-rate E2E check against the configured lab only. No user data.
const https=require('node:https'),tls=require('node:tls'),WebSocket=require('ws'),fs=require('node:fs'),c=require('node:crypto'),assert=require('node:assert/strict')
const keys=JSON.parse(fs.readFileSync(process.argv[2]))
const local=process.argv[4]==='loopback'
const host=local?'127.0.0.1':process.env.HOST, port=18443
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
const level=Number(process.argv[5]),duration=({100:900})[level]
if(!duration||!local&&!host)throw Error('unexpected lab target')
const meta=require('./large.json'),pending=new Set(),planned=new Set()
let phase=0,startAt,expected=0,skips=0,stop='',switched=0
function http(i,path,data,stage){
 if(aborted&&path!=='/qa42/end')throw Error('stop')
 const start=t(),body=data?JSON.stringify({version:12,campus:true,build:75,reviewAware:true,roomPreview:true,...data}):''
 const headers=body?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)}:{}
 if(path!=='/health'){
  headers['X-Lab-Key']=keys[100]
  if(data?.op!=='login')headers.Authorization='Bearer '+keys[i]
 }
 if(stage!==undefined)headers['X-QA-Level']=String(stage)
 return new Promise((resolve,reject)=>{
  const req=https.request({host,port,agent,ca,path,headers,method:body?'POST':'GET',signal:AbortSignal.timeout(8000)},res=>{
   const a=[];res.on('data',part=>a.push(part));res.on('error',reject)
   res.on('end',()=>{
    const dt=ms(t()-start),raw=Buffer.concat(a)
    if(res.statusCode!==200)return reject(Error((data?.op||'http')+' '+res.statusCode))
    if(path==='/health'){result.health.push({dt,level,reused:req.reusedSocket});return raw.toString()==='NTLAB03_OK'?resolve():reject(Error('health'))}
    const op=data?.op||(path.endsWith('version')?'version':path.includes('/update/')?'update':null)
    if(op){
     result.requests.push({phase,op,kind:data?.kind,dt,up:Buffer.byteLength(body),down:raw.length,kept:req.reusedSocket})
     result.bytes.up+=Buffer.byteLength(body);result.bytes.down+=raw.length
    }
    if(op==='update')return raw.length===meta.wire&&c.createHash('sha256').update(raw).digest('hex')===meta.digest?resolve():reject(Error('update mismatch'))
    try{resolve(JSON.parse(raw))}catch{reject(Error('json'))}
   })
  })
  let socketAt,uses=0
  req.on('socket',socket=>{
   socketAt=t()
   socket.qaUses=(socket.qaUses||0)+1
   uses=socket.qaUses
  })
  req.on('error',e=>{
   result.failure??={operation:data?.op||'GET',code:e.code,reused:req.reusedSocket,uses,elapsed:ms(t()-start),sinceAssignment:ms(t()-socketAt),written:req.writableFinished,pending:pending.size}
   reject(e)
  })
  req.end(body)
 })
}
const snapshots=new Map()
result.retries=0
async function rpc(i,op,d={}){
 const state=snapshots.get(i)
 const incremental=['send','loc','sync'].includes(op)
 const call=()=>http(i,'/qa42/full',{op,...d,...(incremental?{delta:1,cursor:state?.cursor}:{})})
 let r
 try{r=await call()}catch(e){
  if(e.code!=='ECONNRESET'||!['sync','pulse'].includes(op))throw e
  result.retries++;r=await call()
 }
 if(!incremental)return r
 check(r.cursor&&r.me.id===i+2,'sync identity')
 if(r.base){
  check(state&&r.base===state.cursor,'cursor')
  if(r.sameThread){
   check(state.selected&&state.selected===r.selected,'thread')
   r.messages=state.messages
  }
  const peers=new Map(state.peers.map(p=>[p.id,p]))
  for(const id of r.removed)peers.delete(id)
  for(const p of r.peers)peers.set(p.id,p)
  r.peers=[...peers.values()]
 }
 snapshots.set(i,r)
 return r
}
function connect(i){
 return new Promise((resolve,reject)=>{
  const s=new WebSocket('wss://'+host+':'+port+'/qa42/events',{ca,headers:{'X-Lab-Key':keys[100],Authorization:'Bearer '+keys[i],'X-NearTalk-Rooms':'2'},handshakeTimeout:8000})
  const fail=setTimeout(()=>reject(Error('ready timeout')),9000)
  s.on('error',()=>reject(Error('ws')))
  s.on('close',()=>{if(!closed&&!planned.has(s))errors++})
  s.on('message',raw=>{
   const e=JSON.parse(raw)
   if(e.type==='ready'){clearTimeout(fail);peers[i]=s;resolve()}
   if(e.type==='message')events.push({i,at:t(),...e.msg})
  })
 })
}
async function until(fn){
 const limit=t()+5000
 while(!fn()&&t()<limit)await wait(30)
 check(fn(),'delivery timeout')
}
function media(){
 // Use tiny existing test fixtures with standards-defined metadata padding.
 const pic=fs.readFileSync('server/fixture.jpg'),voice=fs.readFileSync('server/fixture.m4a')
 const segment=Buffer.alloc(48000,32);segment.writeUInt16BE(0xffef);segment.writeUInt16BE(segment.length-2,2)
 const free=Buffer.alloc(36000);free.writeUInt32BE(free.length);free.write('free',4)
 return [Buffer.concat([pic.subarray(0,2),segment,pic.subarray(2)]),Buffer.concat([voice,free])]
}
async function direct(i,j,kind,buf){
 expected++
 const prop=kind==='voice'?'audio':'jpeg',v=buf?.toString('base64'),start=t()
 const sent=await rpc(i,'send',{target:j+2,clientId:random(),kind,...(buf?{[prop]:v}:{text:'联测 '+level+' '+i})})
 const up=ms(t()-start)
 const matches=()=>events.filter(e=>e.i===j&&e.peer===j+2&&e.id===i+2&&e.seq===sent.ack.id)
 await until(()=>matches().length>0)
 const notice=ms(matches()[0].at-start)
 result.events.push({level,kind,notice})
 if(buf){
  const a=t(),got=await rpc(j,kind,{target:i+2,messageId:sent.ack.id})
  check(got[prop]===v,'media mismatch')
  result.media.push({level,kind,bytes:buf.length,up,notice,down:ms(t()-a),all:ms(t()-start)})
 }else{
  const visible=await rpc(j,'sync',{target:i+2})
  check(visible.messages.some(m=>m.id===sent.ack.id),'direct readback')
 }
}
async function group(i,roomId){
 expected+=level-1
 const op=roomId===1?'room':'room2',peer=roomId===1?0:-1,start=t(),text='联测 '+level+' '+roomId+' '+expected
 const r=await rpc(i,op,{roomId,command:'send',clientId:random(),text})
 const id=r.messages.find(m=>m.text===text).seq
 const matching=()=>events.filter(e=>e.seq===id&&e.peer===peer&&e.id===i+2)
 await until(()=>new Set(matching().map(e=>e.i)).size>=level-1)
 for(const e of matching())result.events.push({level,kind:op,notice:ms(e.at-start)})
 const read=await rpc((i+1)%foreground,op,{roomId})
 check(read.messages.some(m=>m.seq===id&&m.text===text),'group readback')
}
const n=level,foreground=n,active=()=>peers.filter(s=>s?.readyState===1).length
async function batch(count,fn,width=4){
 for(let i=0;i<count;i+=width){
  await Promise.all(Array.from({length:Math.min(width,count-i)},(_,j)=>fn(i+j)))
  await wait(120)
 }
}
const loc=(i,k=0)=>rpc(i,'loc',{cell:[3022+(i+k)%3,12000+i%2],offlineHour:true})
function verify(d,i){
 check(d.me.id===i+2&&!d.me.admin,'identity')
 check(d.peers.filter(p=>p.range).length===n-1&&d.peers.every(p=>p.area===undefined),'distance')
}
// Foreground clients use delta sync or location every 2.5 seconds. Count
// completed work per client and minute, not merely connected sockets.
const busy=new Set(),actors=new Set(),polls=Array(n).fill(0),windows=[]
let peakPending=0
function launch(ids,fn){
 ids.forEach(i=>busy.add(i))
 const task=fn().catch(e=>{stop=stop||String(e.code||e.message).slice(0,64)}).finally(()=>{
  ids.forEach(i=>busy.delete(i));pending.delete(task)
 })
 pending.add(task);peakPending=Math.max(peakPending,pending.size)
}
async function post(i){
 const {post}=await rpc(i,'post',{text:'今天适合散步',clientId:random()})
 const postId=post.id,j=(i+1)%foreground
 check((await rpc(j,'like',{postId,on:true})).post.liked,'like')
 check((await rpc(j,'comment',{postId,text:'好呀',clientId:random()})).post.comments===1,'comment')
}
async function ota(i){
 const r=await http(i,'/qa42/lab/v2/version')
 check(r.digest===meta.digest&&r.code===75,'version')
 await http(i,'/qa42/lab/v2/update/'+meta.sha256)
}
async function run(){
 ca=await getCA();agent=new https.Agent({keepAlive:true,maxSockets:20,ca})
 for(let i=0;i<3;i++)await http(0,'/health')
 result.init=await http(0,'/qa42/start',null,n);opened=true
 if(!local)check(result.init.limits.cpuMax===2&&result.init.heap>=1024*1048576&&(!result.init.limits.memMax||result.init.limits.memMax>=1536*1048576),'resource settings')
 // Two genuine password logins. Remaining sessions simulate returning users.
 const pass='Qa'+random()
 await Promise.all([0,1].map(i=>rpc(i,'bind',{age:23,gender:'',visible:false,agree:true,pass})))
 await Promise.all([0,1].map(async i=>{
  const {session}=await rpc(i,'login',{name:'NT'+(100002+i),pass})
  check(session?.length===64,'auth');keys[i]=session
 }))
 await batch(n,connect)
 check(active()===n,'ready count')
 await batch(n,loc,2)
 // First sync includes people whose locations were registered AFTER
 // the caller's first fix. Measure that traffic at its actual staggered
 // rate, then probe repeated foreground sync from complete snapshots.
 result.foreground=foreground
 result.preflight=[]
 async function measurePass(name,run,projectMs){
  const index=result.requests.length,begin=t()
  await run()
  const elapsed=t()-begin,rows=result.requests.slice(index).filter(x=>x.op==='sync')
  const bytes=rows.reduce((a,x)=>a+x.down,0)
  const actual=bytes*8/(1000*elapsed),projected=bytes*8/(1000*(projectMs||elapsed))
  result.preflight.push({name,bytes,ms:ms(elapsed),actual,projected})
  check(rows.length===foreground&&active()===n,'preflight coverage')
  if(Math.max(actual,projected)>2.85)throw Error('forecast guard '+name)
  const status=await http(0,'/qa42/status')
  if(status.stopped)throw Error(status.stopped)
  return bytes
 }
 const checkSync=async i=>verify(await rpc(i,'sync'),i)
 result.warmBytes=await measurePass('initial',()=>batch(n,checkSync,2))
 result.warmOnline=active()
 // Keep the 2.85 Mbps threshold during ramp-up and in the projection
 // to a full 2.5-second cadence. All server-side safety checks stay on.
 for(const [name,spacing,next] of [['ramp',80,6000],['repeat',60,2500]]){
  await measurePass(name,async()=>{
   const jobs=new Set(),inflight=[]
   let failed
   for(let i=0;i<foreground;i++){
    if(failed)break
    if(jobs.size>=12)await Promise.race(jobs)
    if(failed)break
    const job=checkSync(i).catch(e=>{failed=e}).finally(()=>jobs.delete(job))
    jobs.add(job);inflight.push(job)
    await wait(spacing)
   }
   await Promise.all(inflight)
   if(failed)throw failed
  },next)
 }
 const before=await http(0,'/qa42/begin')
 result.before=before
 phase=1;startAt=t()
 const [pic,voice]=media(),end=startAt+1000*(local?12:duration)
 let tick=0,action=0,nextStatus=startAt+6000,reconnected=false,updated=false
 const interval=2500/foreground
 while(t()<end&&!stop){
  if(errors)throw Error('ws closed')
  const elapsed=t()-startAt
  if(t()>=nextStatus){
   nextStatus=t()+7000
   launch([],async()=>{const a=await http(0,'/qa42/status');if(a.stopped)throw Error(a.stopped)})
  }
  // Avoid overlap of two sends from the same user, including burst tests.
  if(!reconnected&&elapsed>=(local?8500:30000)&&!busy.has(n-1)&&pending.size<17){
   reconnected=true
   launch([n-1],async()=>{
    const old=peers[n-1];planned.add(old);old.terminate()
    const start=t();await connect(n-1);result.reconnect=ms(t()-start);switched++
   })
  }
  if(!updated&&!busy.has(2)&&!busy.has(3)&&elapsed>=(local?5200:75000)){
   updated=true;launch([2,3],()=>Promise.all([ota(2),ota(3)]))
  }
  const cycle=Math.floor(action/6),slot=action%6
  const offset=(local?[0,1100,2300,3600,4800,6500]:[1100,4800,8900,12800,16800,21100])[slot]
  if(elapsed>=cycle*24000+offset&&elapsed<(end-startAt)-1000){
   const i=(action*7)%foreground,j=(i+1)%foreground
   if(!busy.has(i)&&!busy.has(j)&&active()===n){
    actors.add(i);action++
    launch([i,j],()=>slot===0?Promise.all([direct(i,j,'text'),direct(j,i,'text')]):
     slot===1?group(i,1):slot===2?direct(i,j,'image',pic):slot===3?group(i,2):
     slot===4?direct(i,j,'voice',voice):post(i))
   }
  }
  if(elapsed>=interval*tick){
   const i=tick%foreground,k=Math.floor(tick/foreground)
   tick++
   if(busy.has(i)||pending.size>=18)skips++
   else launch([i],async()=>{
    const fix=(k+i)%24===23
    const d=fix?await loc(i,k):await rpc(i,'sync')
    verify(d,i)
    polls[i]++
    const minute=Math.floor(k/24)
    if(!windows[minute])windows[minute]=new Set()
    windows[minute].add(i)
   })
   if(elapsed>interval*tick+100)throw Error('client lag')
  }
  await wait(Math.max(1,Math.min(20,startAt+tick*interval-t())))
 }
 result.seconds=ms((t()-startAt)/1000)
 await Promise.allSettled([...pending])
 result.activity={actors:actors.size,peakPending,planned:tick,completed:polls.reduce((a,b)=>a+b,0),
  perClient:stats(polls),clientsByMinute:windows.map(w=>w.size)}
 if(stop)throw Error(stop)
 check(polls.every(count=>count>0)&&result.activity.completed+skips===tick,'coverage')
 if(!local)check(actors.size===n&&windows.length>=15&&windows.slice(0,15).every(w=>w.size===n),'foreground coverage')
 await http(0,'/health')
 check(active()===n&&!errors&&switched===1,'connections')
 check(events.length===expected&&result.events.length===expected,'missing or duplicate')
 check(skips<tick*.16,'sync backlog')
 check(result.requests.every(r=>r.dt<5000),'latency guard')
 check(result.media.length>=2&&updated&&action>=6,'mix')
}
function stats(rows){
 const x=rows.filter(Number.isFinite).sort((a,b)=>a-b)
 const p=f=>x[Math.ceil(x.length*f)-1]
 return x.length?[x.length,+(x.reduce((s,t)=>s+t,0)/x.length).toFixed(3),p(.5),p(.95),x.at(-1),x[0]]:[0]
}
function report(){
 const {init,before,server:s,requests,events:msgs,media,health,...out}=result
 const rows=requests.filter(x=>x.phase),samples=s?.samples.filter(v=>v.phase)||[]
 const sampleStats=arr=>Object.fromEntries(['tx','rx','cpu','proc','free','rss','mem','th'].map(k=>[k,stats(arr.map(v=>v[k]))]))
 const pick=(arr,key,val)=>stats(arr.map(v=>v[key]).filter((_,i)=>val(arr[i])))
 const series={}
 for(const op of new Set(requests.map(r=>r.op)))series[op]=stats(requests.filter(r=>r.op===op&&(r.phase||['login','bind'].includes(op))).map(r=>r.dt))
 const summary={...out,n,expected,got:events.length,errors,skips,active:result.active,limits:init?.limits,heap:init?.heap,
  health:stats(health.map(a=>a.dt)),serverStop:s?.stopped,clean:s?.cleaned,db:s?.size,wal:s?.wal,
  sql:s?.queries-(before?.queries||0),sqlms:ms(s?.sqlms-(before?.sqlms||0)),server:stats(s?.costs.filter(x=>x[0]).map(x=>x[1])||[]),
  series,feedback:stats(msgs.map(e=>e.notice)),classes:{},sample:sampleStats(samples),warm:sampleStats(s?.samples.filter(v=>!v.phase)||[]),
  up:rows.reduce((s,r)=>s+r.up,0),down:rows.reduce((s,r)=>s+r.down,0),requests:stats(rows.map(r=>r.dt)),warmRequests:requests.length-rows.length,
  syncBytes:stats(rows.filter(r=>r.op==='sync').map(r=>r.down)),over80:samples.filter(x=>x.tx>=2.4).length,
  minute:Array.from({length:Math.ceil(samples.length/60)},(_,i)=>{
   const a=samples.slice(i*60,i*60+60),v=stats(a.map(x=>x.tx))
   return [a.length,v[1],v[4],stats(a.map(x=>x.cpu))[4],stats(a.map(x=>x.rss))[4]]
  })}
 for(const k of ['text','room','room2','image','voice'])summary.classes[k]=pick(msgs,'notice',e=>e.kind===k)
 for(const k of ['image','voice'])for(const field of ['up','down','all'])summary.classes[k+field]=pick(media,field,e=>e.kind===k)
 return summary
}
;(async()=>{
 try{await run();result.ok=true}catch(e){result.error=String(e.code||e.message).slice(0,64);result.ok=false}
 finally{
  if(startAt&&!result.seconds)result.seconds=ms((t()-startAt)/1000)
  closed=true;result.active=active();aborted=true
  await Promise.allSettled([...pending])
  for(const s of peers)if(s)s.terminate()
  if(opened)try{const a=await http(0,'/qa42/end');result.server=a;result.ok=!!(result.ok&&a.cleaned&&!a.stopped)}catch{result.ok=false;result.closeFailed=true}
  agent?.destroy()
  result.end=new Date().toISOString()
  fs.writeFileSync(process.argv[3],JSON.stringify(report()),{mode:0o600})
  if(!result.ok)process.exitCode=1
 }
})()
