'use strict'
// A single low-rate E2E check against the configured lab only. No user data.
const https=require('node:https'),tls=require('node:tls'),WebSocket=require('ws'),fs=require('node:fs'),c=require('node:crypto'),assert=require('node:assert/strict')
const keys=JSON.parse(fs.readFileSync(process.argv[2]))
const local=process.argv[4]==='loopback'
const host=local?'127.0.0.1':process.env.HOST, port=18443
const pin='52:7B:CC:4A:67:74:9B:14:A9:BF:B1:DE:02:AC:33:B0:49:D7:3D:25:C8:F5:AE:7C:E8:23:80:FD:C2:BF:46:6F'
const result={start:new Date().toISOString(),local,health:[],requests:[],events:[],stages:[],bytes:{up:0,down:0},media:[],checks:0}
let ca,agent,level=0,aborted=false,closed=false,opened=false,errors=0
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
function http(i,path,data,stage){
 if(aborted&&path!=='/qa41/end')throw Error('stop')
 const start=t(),body=data?JSON.stringify({version:12,campus:true,build:73,reviewAware:true,roomPreview:true,...data}):''
 const headers=body?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)}:{}
 if(path!=='/health')headers.Authorization='Bearer '+keys[i]
 if(stage!==undefined)headers['X-QA-Level']=String(stage)
 return new Promise((resolve,reject)=>{
  const req=https.request({host,port,agent,ca,path,headers,method:body?'POST':'GET',signal:AbortSignal.timeout(8000)},res=>{
   const a=[];res.on('data',part=>a.push(part));res.on('error',reject)
   res.on('end',()=>{
    const dt=ms(t()-start),raw=Buffer.concat(a)
    if(res.statusCode!==200)return reject(Error('status '+res.statusCode))
    if(path==='/health'){result.health.push({dt,level,reused:req.reusedSocket});return raw.toString()==='NTLAB03_OK'?resolve():reject(Error('health'))}
    if(body){
     result.requests.push({level,op:data.op,kind:data.kind,dt,up:Buffer.byteLength(body),down:raw.length,kept:req.reusedSocket})
     result.bytes.up+=Buffer.byteLength(body);result.bytes.down+=raw.length
    }
    try{resolve(JSON.parse(raw))}catch{reject(Error('json'))}
   })
  });req.on('error',reject);req.end(body)
 })
}
const rpc=(i,op,d={})=>http(i,'/qa41/full',{op,...d})
function connect(i){
 return new Promise((resolve,reject)=>{
  const s=new WebSocket('wss://'+host+':'+port+'/qa41/events',{ca,headers:{Authorization:'Bearer '+keys[i],'X-NearTalk-Rooms':'2'},handshakeTimeout:8000})
  const fail=setTimeout(()=>reject(Error('ready timeout')),9000)
  s.on('error',()=>reject(Error('ws')))
  s.on('close',()=>{if(!closed)errors++})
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
const checkpoint=async n=>{
 const a=await http(0,'/qa41/status',null,n)
 opened=true
 if(a.stopped)throw Error(a.stopped)
 check(!errors,'unexpected ws close')
 return a
}
function media(){
 // Use tiny existing test fixtures with standards-defined metadata padding.
 const pic=fs.readFileSync('server/fixture.jpg'),voice=fs.readFileSync('server/fixture.m4a')
 const segment=Buffer.alloc(48000,32);segment.writeUInt16BE(0xffef);segment.writeUInt16BE(segment.length-2,2)
 const free=Buffer.alloc(36000);free.writeUInt32BE(free.length);free.write('free',4)
 return [Buffer.concat([pic.subarray(0,2),segment,pic.subarray(2)]),Buffer.concat([voice,free])]
}
async function direct(i,j,kind,buf){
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
 const op=roomId===1?'room':'room2',peer=roomId===1?0:-1,start=t(),text='联测 '+level+' '+roomId
 const r=await rpc(i,op,{roomId,command:'send',clientId:random(),text})
 const id=r.messages.find(m=>m.text===text).seq
 const matching=()=>events.filter(e=>e.seq===id&&e.peer===peer&&e.id===i+2)
 await until(()=>new Set(matching().map(e=>e.i)).size>=level-1)
 for(const e of matching())result.events.push({level,kind:op,notice:ms(e.at-start)})
 const read=await rpc((i+1)%level,op,{roomId,paged:true})
 check(read.messages.some(m=>m.seq===id&&m.text===text),'group readback')
}
async function batch(n,fn){
 for(let i=0;i<n;i+=3){
  await Promise.all(Array.from({length:Math.min(3,n-i)},(_,j)=>fn(i+j)))
  await wait(220)
 }
}
async function run(){
 ca=await getCA();agent=new https.Agent({keepAlive:true,maxSockets:4,ca})
 for(let i=0;i<5;i++){await http(0,'/health');await wait(250)}
 const initial=await checkpoint(0)
 result.init={cpuCount:initial.cpuCount,ram:initial.ram,limits:initial.limits}
 await wait(4200);await checkpoint()
 let expected=0
 const [pic,voice]=media()
 for(level of [2,5,10]){
  const n=level,idx=result.requests.length,before=await checkpoint(n),start=t()
  await batch(n,async i=>{if(!peers[i])await connect(i)})
  check(peers.filter(s=>s.readyState===1).length===n,'ready count')
  await batch(n,i=>rpc(i,'loc',{cell:[3022+(i%3),12000+i%2],offlineHour:true}))
  const sync=()=>batch(n,async i=>{
   const d=await rpc(i,'sync')
   check(d.me.id===i+2&&!d.me.admin,'identity')
   check(d.peers.filter(p=>p.range).length===n-1&&d.peers.every(p=>p.area===undefined),'distance')
  })
  await sync();await checkpoint()
  await wait(600)
  await Promise.all([direct(0,1,'text'),direct(1,0,'text')])
  await wait(600);await group(0,1)
  await wait(600);await group(1,2)
  await checkpoint();await sync()
  await wait(500);await direct(0,1,'image',pic)
  await wait(750);await direct(1,0,'voice',voice)
  await sync();await wait(1100);await http(0,'/health')
  const after=await checkpoint(),seconds=ms((t()-start)/1000)
  expected+=4+2*(n-1)
  const rows=result.requests.slice(idx)
  result.stages.push({n,seconds,expected:4+2*(n-1),received:events.length-(expected-4-2*(n-1)),active:peers.filter(s=>s.readyState===1).length,queries:after.queries-before.queries,sqlms:ms(after.sqlms-before.sqlms),size:after.size,wal:after.wal,up:rows.reduce((s,x)=>s+x.up,0),down:rows.reduce((s,x)=>s+x.down,0)})
  check(events.length===expected,'duplicate or missing')
  check(Math.max(...rows.map(x=>x.dt))<4500,'latency guard')
  await wait(950)
 }
}
;(async()=>{
 try{await run();result.ok=true}catch(e){result.error=String(e.code||e.message).slice(0,70);result.ok=false}
 finally{
  closed=true
  for(const s of peers)if(s)s.terminate()
  if(opened)try{const a=await http(0,'/qa41/end');result.server=a;result.ok=result.ok&&a.cleaned&&!a.stopped}catch{result.ok=false;result.closeFailed=true}
  agent?.destroy()
  result.end=new Date().toISOString()
  fs.writeFileSync(process.argv[3],JSON.stringify(result),{mode:0o600})
  if(!result.ok)process.exitCode=1
 }
})()
