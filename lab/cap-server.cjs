'use strict'
const fs=require('node:fs'),os=require('node:os'),{performance}=require('node:perf_hooks')
const read=p=>{try{return fs.readFileSync(p,'utf8').trim()}catch{return ''}}
function counters(){
 const dev=read('/proc/net/route').split('\n').map(row=>row.split(/\s+/)).find(a=>a[1]==='00000000')?.[0]
 const cols=read('/proc/net/dev').split('\n').map(row=>row.trim().split(/[:\s]+/)).find(a=>a[0]===dev)
 const m=Number(read('/proc/meminfo').match(/MemAvailable:\s*(\d+)/)?.[1])*1024
 let idle=0,total=0
 for(const {times} of os.cpus()){idle+=times.idle;total+=Object.values(times).reduce((a,b)=>a+b,0)}
 const p=process.cpuUsage()
 return {t:performance.now(),idle,total,proc:p.user+p.system,free:m,rx:+cols?.[1],tx:+cols?.[9],rss:process.memoryUsage().rss}
}
function cg(){
 const groups=read('/proc/self/cgroup').split('\n').map(x=>x.split(':'))
 const get=(name,file,old)=>{
  const path=groups.find(a=>a[1]?.split(',').includes(name))?.[2]
  if(path)for(const dir of [name,'cpu,cpuacct','cpuacct,cpu']){
   const v=read('/sys/fs/cgroup/'+dir+path+'/'+old);if(v)return v
  }
  const v2=groups.find(a=>a[0]==='0')?.[2]
  return v2?read('/sys/fs/cgroup'+v2+'/'+file):''
 }
 const quota=get('cpu','cpu.max','cpu.cfs_quota_us').split(' ')
 const period=quota[1]||get('cpu','cpu.max','cpu.cfs_period_us')
 const cpuMax=quota[0]>0&&period>0?+quota[0]/+period:null
 const memMax=+get('memory','memory.max','memory.limit_in_bytes')||null
 return {cpuMax,memMax,mem:+get('memory','memory.current','memory.usage_in_bytes')||null,throttled:Number(get('cpu','cpu.stat','cpu.stat').match(/nr_throttled\s+(\d+)/)?.[1])}
}
const round=x=>Number.isFinite(x)?+x.toFixed(3):null
module.exports=function isolated({digests,until},service,database,hash){
 const {randomUUID}=require('node:crypto'),{getHeapStatistics}=require('node:v8')
 const stages=[100],time=()=>performance.now()
 let test,db,path,idx=0,stage,last,timer,risk,hot,stopped='',queries,sqlms,remaining=100000,at,phase,startIndex=0
 let samples=[],costs=[]
 const summary=()=>({stage,queries,sqlms:round(sqlms),stopped,cores:os.cpus().length,ram:os.totalmem(),limits:cg(),heap:getHeapStatistics().heap_size_limit,
  size:db?fs.statSync(path).size:0,wal:db&&fs.existsSync(path+'-wal')?fs.statSync(path+'-wal').size:0})
 function shutdown(){
  clearInterval(timer)
  if(!db)return
  test.shutdown();db.close();db=null
  for(const ext of ['-shm','-wal',''])try{fs.unlinkSync(path+ext)}catch{}
 }
 function sample(){
  const b=counters(),a=last,dt=b.t-a.t
  if(dt<600)return
  last=b
  const limits=cg(),cpu=round(100*(1-(b.idle-a.idle)/(b.total-a.total)))
  const proc=round((b.proc-a.proc)/(10*dt))
  const tx=round((b.tx-a.tx)*8/dt/1000),rx=round((b.rx-a.rx)*8/dt/1000)
  samples.push({phase,dt:Math.round(dt),cpu,proc,tx,rx,free:b.free,rss:b.rss,mem:limits.mem,th:limits.throttled})
  risk=tx>=2.55||cpu>85||proc>150?risk+1:0
  hot=tx>=2.9?hot+1:0
  if(tx==null||tx<0||cpu==null||dt>4500)stopped='sampling guard'
  if(b.free<300*1048576||b.rss>1050*1048576||limits.mem>1250*1048576)stopped='memory guard'
  if(risk>=10||hot>=5)stopped='resource guard'
  if(samples.length>1200||phase&&samples.length-startIndex>920)stopped='time guard'
  if(Date.now()-at>50000){stopped='idle';shutdown()}
 }
 function open(n){
  stage=n;phase=0;queries=sqlms=risk=hot=0;samples=[];costs=[]
  path='db/qa-'+randomUUID()+'.sqlite'
  db=database(path)
  const stmt=db.prepare('INSERT INTO users(id,name,session,expires) VALUES(?,?,?,?)')
  digests.slice(0,n).forEach((digest,i)=>stmt.run(i+2,'测试'+(i+2),digest,until))
  const prepare=db.prepare.bind(db)
  db.prepare=(...args)=>{
   const s=prepare(...args)
   for(const k of ['run','get','all']){
    const fn=s[k].bind(s)
    s[k]=(...params)=>{const t=time();try{return fn(...params)}finally{sqlms+=time()-t;queries++}}
   }
   return s
  }
  test=service(db)
  last=counters();timer=setInterval(sample,1000);timer.unref()
 }
 const expire=setTimeout(()=>{stopped='expired';shutdown()},Math.max(0,Math.min(3600000,until-Date.now())));expire.unref()
 process.once('SIGTERM',shutdown)
 return function route(req,out,head){
  if(!req.url.startsWith('/qa42/'))return false
  const reject=code=>{if(head)out.destroy();else {out.writeHead(code,{'Cache-Control':'no-store'});out.end('{}')}return true}
  if(Date.now()>until||hash(req.headers['x-lab-key']||'')!==digests[100])return reject(403)
  if(--remaining<0)return reject(429)
  at=Date.now()
  const route=req.url.slice(5)
  const send=obj=>{out.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});out.end(JSON.stringify(obj));return true}
  if(req.method==='GET'&&!head){
   if(route==='/start'){
    const n=+req.headers['x-qa-level']
    if(db||stopped||stages[idx]!==n)return reject(409)
    open(n);return send(summary())
   }
   if(!db)return reject(409)
   if(route==='/status')return send(summary())
   if(route==='/begin'){
    if(phase||stopped)return reject(409)
    sample();startIndex=samples.length;phase=1;last=counters();return send(summary())
   }
   if(route==='/end'){
    sample()
    const result={...summary(),samples,costs}
    shutdown();idx++
    result.cleaned=['','-wal','-shm'].every(x=>!fs.existsSync(path+x))
    return send(result)
   }
  }
  if(stopped||!db)return reject(503)
  if(head&&route==='/events'){req.url='/events';test.emit('upgrade',req,out,head);return true}
  if(head||!(req.method==='POST'&&route==='/full'||req.method==='GET'&&['/lab/v2/version','/lab/v2/update/'+require('./large.json').sha256].includes(route)))return reject(404)
  const t=time(),list=costs,mode=phase
  req.url=route
  out.on('finish',()=>list.push([mode,round(time()-t),out.statusCode]))
  test.emit('request',req,out)
  return true
 }
}
