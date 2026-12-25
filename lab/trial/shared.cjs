'use strict'
const {createClient}=require('node:module').createRequire(process.env.PGHOST+'/main.cjs')('@redis/client')
const {schema,check}=require('./db.cjs')
const nearby=require('../nearby.cjs')
// All positions are coarse cells. Geo members are opaque uid strings. Expired
// members are filtered at read time, then removed atomically in small batches.
const prune=`local ids=redis.call('zrangebyscore',KEYS[1],'-inf',ARGV[1],'limit',0,512)
if #ids>0 then redis.call('zrem',KEYS[1],unpack(ids));redis.call('zrem',KEYS[2],unpack(ids)) end
return #ids`
async function shared(onEvent){
 const path=process.env.NT_REDIS_SOCKET,url=process.env.NT_REDIS_URL
 if(!path&&!url?.startsWith('rediss://'))throw Error('Private Redis socket or TLS required')
 const lua=require('./pulse.lua')
 const r=createClient({...(path?{socket:{path,reconnectStrategy:false}}:{url}),disableOfflineQueue:true,commandsQueueMaxLength:50000})
 const sub=r.duplicate(),prefix=schema+':',channel=prefix+'events'
 for(const client of [r,sub])client.on('error',()=>console.error('Redis unavailable'))
 await r.connect();await sub.connect()
 await sub.subscribe(channel,str=>{try{onEvent(JSON.parse(str))}catch{}})
 const geo=prefix+'geo',expiry=prefix+'expiry',pos=id=>prefix+'p:'+id,seen=id=>prefix+'s:'+id
 const timer=setInterval(()=>r.eval(prune,{keys:[expiry,geo],arguments:[String(Date.now())]}).catch(()=>{}),1000)
 async function limit(k,max,ms=60000){
  const count=await r.eval("local n=redis.call('incr',KEYS[1]); if n==1 then redis.call('pexpire',KEYS[1],ARGV[1]) end; return n",
   {keys:[prefix+'limit:'+k],arguments:[String(ms)]})
  check(count<=max,429)
 }
 async function update(id,x,now,zone){
  const key=pos(id),op=x.op,off=op==='logout'||op==='pause'
  let p
  if(op==='loc'){
   check(Array.isArray(x.cell)&&x.cell.length===2&&x.cell.every(Number.isInteger)&&Math.abs(x.cell[0])<=8505&&Math.abs(x.cell[1])<=18000)
   p=nearby.position({...x,shareArea:false},now)
  }else if(!['hide','logout'].includes(op)){
   const old=JSON.parse(await r.get(key))
   if(old&&nearby.deadline(old)>now){
    const m=new Map([[id,old]])
    if(off)nearby.pause(old,now);else nearby.active(m,id,now)
    p=m.get(id)
   }
  }
  const b=r.multi()
  if(off)b.del(seen(id));else b.set(seen(id),'1',{PX:nearby.ONLINE_MS})
  for(const room of [1,2]){
   const k=prefix+'room:'+zone+':'+room
   if(op==='room'&&(x.roomId||1)===room)b.zAdd(k,{score:now,value:String(id)}).expire(k,60)
   else if(off||op==='room'||(op==='sync'&&!x.viewingRoom))b.zRem(k,String(id))
  }
  if(p&&nearby.deadline(p)>now){
   const end=nearby.deadline(p)
   b.set(key,JSON.stringify(p),{PXAT:end}).zAdd(expiry,{score:end,value:String(id)})
   if(op==='loc')b.geoAdd(geo,{longitude:p.xy[1],latitude:p.xy[0],member:String(id)})
  }else if(op!=='pulse'||p){
   b.del(key).zRem(expiry,String(id)).zRem(geo,String(id))
  }
  await b.exec()
  return p
 }
 async function search(p){
  if(!p)return []
  const within=km=>r.sendCommand(['GEOSEARCH',geo,'FROMLONLAT',String(p.xy[1]),String(p.xy[0]),'BYRADIUS',km,'km','ASC','COUNT','81'])
  const close=await within('2')
  return (close.length===81?close:await within('20')).map(Number)
 }
 async function people(ids,mine){
  if(!ids.length)return new Map()
  const vals=await r.mGet(ids.flatMap(i=>[pos(i),seen(i)]))
  return new Map(ids.map((id,i)=>{
   const p=JSON.parse(vals[i*2])
   return [id,{online:!!vals[i*2+1],range:distance(mine?.xy,p?.xy)}]
  }))
 }
 async function viewers(zone,room,now){
  const k=prefix+'room:'+zone+':'+room
  await r.zRemRangeByScore(k,0,now-12000)
  return (await r.zRange(k,0,-1)).map(Number)
 }
 async function pulse(id,now){
  check(await r.eval(lua,{arguments:[prefix,String(id),String(now)]}),429)
 }
 async function connections(ids){
  const k=prefix+'sockets',now=Date.now()
  if(ids.length)await r.zAdd(k,ids.map(id=>({score:now,value:String(id)})))
  await r.zRemRangeByScore(k,0,now-15000)
 }
 async function online(){
  return new Set((await r.zRangeByScore(prefix+'sockets',Date.now()-15000,'+inf')).map(Number))
 }
 return {connections,online,update,search,people,limit,viewers,pulse,publish:e=>r.publish(channel,JSON.stringify(e)),
  ready:()=>sub.isReady&&r.isReady&&r.ping(),close(){clearInterval(timer);r.destroy();sub.destroy()}}
}
function distance(a,b){
 if(!a||!b)return null
 const d=Math.PI/180
 const km=12742*Math.asin(Math.min(1,Math.sqrt(Math.sin((a[0]-b[0])*d/2)**2+Math.cos(a[0]*d)*Math.cos(b[0]*d)*Math.sin((a[1]-b[1])*d/2)**2)))
 return [2,5,10,15,20].find(n=>km<=n)||null
}
module.exports=shared
