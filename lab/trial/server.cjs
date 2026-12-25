'use strict'
const https=require('node:https'),fs=require('node:fs'),path=require('node:path')
const {WebSocketServer}=require('ws')
const {q,pool,transaction,hash,check}=require('./db.cjs')
const bearer=req=>/^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization||'')?.[1]||''
const authSQL=`SELECT id,zone,session,expires FROM users u WHERE session=$1 AND expires>$2
 AND NOT EXISTS(SELECT 1 FROM privileges WHERE uid=u.id AND suspended=1)`
async function start(port=0){
 const p=pool(),db=q(p),sockets=new Map(),zones=new Map(),stats={requests:0,errors:0,events:0,overflows:0}
 check(await db.one('SELECT 1 FROM nt_version WHERE build=50'),503)
 const files=await require('./files.cjs').store()
 const r=await require('./shared.cjs')(e=>dispatch(e).catch(()=>stats.errors++))
 const request=require('./service.cjs')(p,r,files)
 let upgrade
 const wss=new WebSocketServer({noServer:true,maxPayload:2048,perMessageDeflate:false,clientTracking:false})
 let flushing=false,closing=false
 async function flush(){
  if(flushing||closing)return
  flushing=true
  try{
   await transaction(p,async d=>{
    const events=await d.rows('SELECT * FROM nt_events ORDER BY seq LIMIT 64 FOR UPDATE SKIP LOCKED')
    if(!events.length)return
    await Promise.all(events.map(e=>r.publish(e)))
    await d.query('DELETE FROM nt_events WHERE seq=ANY($1::bigint[])',events.map(e=>e.seq))
   })
  }catch{stats.errors++}finally{flushing=false}
 }
 async function dispatch(e){
  const ids=e.target?[e.target]:Array.from(zones.get(e.zone)||[]).filter(id=>id!==e.sender)
  if(!ids.length||e.target&&!sockets.has(e.target))return
  const payload=JSON.stringify(e.kind==='message'?{type:'message',msg:{id:e.sender,seq:e.mid,peer:e.peer}}:{type:'refresh'})
  for(let i=0;i<ids.length;i+=512){
   const batch=ids.slice(i,i+512)
   const rows=await db.rows(`SELECT id,session,zone,expires,allowed(id,$2) ok FROM users u
    WHERE id=ANY($1::bigint[]) AND NOT EXISTS(SELECT 1 FROM privileges WHERE uid=u.id AND suspended=1)`,batch,e.sender)
   const users=new Map(rows.map(v=>[v.id,v]))
   for(const id of batch){
    const ws=sockets.get(id),u=users.get(id)
    if(!ws)continue
    if(!u||u.session!==ws.digest||u.expires<=Date.now()||ws.zone!==u.zone){ws.terminate();continue}
    if(e.kind==='auth'||(!e.target&&u.zone!==e.zone)||e.kind==='message'&&(!u.ok||e.peer===-1&&!ws.rooms))continue
    if(ws.bufferedAmount>65536){stats.overflows++;ws.terminate()}
    else if(ws.readyState===1){ws.send(payload);stats.events++}
   }
  }
 }
 upgrade=async(req,socket,head)=>{
  socket.on('error',()=>socket.destroy())
  try{
   check(!closing&&req.url==='/events'&&!req.headers.origin&&bearer(req)&&p.waitingCount<256,401)
   const u=await db.one(authSQL,hash(bearer(req)),Date.now())
   check(u&&await r.ready(),401)
   wss.handleUpgrade(req,socket,head,ws=>{
    const {id,zone}=u
    sockets.get(id)?.terminate()
    sockets.set(id,ws)
    if(!zones.has(zone))zones.set(zone,new Set())
    zones.get(zone).add(id)
    Object.assign(ws,{alive:true,zone,digest:u.session,expires:u.expires,rooms:req.headers['x-neartalk-rooms']==='2'})
    ws.on('error',()=>ws.terminate())
    ws.on('pong',()=>ws.alive=true)
    ws.on('close',()=>{
     if(sockets.get(id)!==ws)return
     sockets.delete(id);zones.get(zone).delete(id)
     if(!zones.get(zone).size)zones.delete(zone)
    })
    ws.send('{"type":"ready"}')
   })
  }catch{socket.destroy()}
 }
 const heartbeat=setInterval(()=>{
  for(const ws of sockets.values()){
   if(!ws.alive||ws.expires<=Date.now())ws.terminate()
   else{ws.alive=false;ws.ping()}
  }
 },25000)
 const drain=setInterval(flush,250)
 async function handle(req,res){
  stats.requests++

  res.setHeader('Cache-Control','no-store')
  res.setHeader('Content-Type','application/json;charset=utf-8')
  try{
   check(!closing&&p.waitingCount<256,503)
   check(req.method==='POST'&&req.url==='/full',404)
   check(req.headers['content-type']?.split(';')[0]==='application/json',415)
   const parts=[]
   let bytes=0
   for await(const chunk of req){bytes+=chunk.length;check(bytes<=224*1024,413);parts.push(chunk)}
   let x
   try{x=JSON.parse(Buffer.concat(parts))}catch{check(false)}
   const value=await request(x,bearer(req),req.socket.remoteAddress)
   await require('./response.cjs')(req,res,x.op,value)
   if(['room','room2','send','login','logout','block','recall','manage'].includes(x.op))void flush()
  }catch(err){
   const status=err.status||({NT423:423,23505:409,'22P02':400,'22003':400})[err.code]||503
   if(status>=500){
    stats.errors++
    console.error('Request failed',err.code||err.name,err.position||'',err.stack?.split('\n').find(s=>s.includes('/scale/')&&!s.includes('node_modules'))?.trim())
   }
   if(!res.headersSent)res.writeHead(status)
   res.end('{}')
  }
 }
 return {stats,handle,upgrade,sockets,p,async close(){
  closing=true;clearInterval(drain);clearInterval(heartbeat)
  for(const s of sockets.values())s.terminate()
  await p.end();r.close()
 }}
}
module.exports=start
