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
module.exports=function isolated(config,service,database,hash){
 const {digests,until}=config
 let db,test,path,stage=0,last,timer,risk=0,stopped='',queries=0,sqlms=0,remaining=320
 const samples=[],costs=[]
 const time=()=>performance.now()
 const info=()=>({stage,samples,costs,queries,sqlms:round(sqlms),stopped,cpuCount:os.cpus().length,ram:os.totalmem(),limits:cg(),
  size:db?fs.statSync(path).size:null,wal:db&&fs.existsSync(path+'-wal')?fs.statSync(path+'-wal').size:0})
 function shutdown(){
  clearInterval(timer)
  if(!db)return
  test?.shutdown()
  db.close();db=null
  for(const ext of ['-shm','-wal',''])try{fs.unlinkSync(path+ext)}catch{}
 }
 function sample(){
  const b=counters(),a=last,dt=b.t-a.t
  if(dt<700)return
  last=b
  const limits=cg()
  const cpu=round(100*(1-(b.idle-a.idle)/(b.total-a.total)))
  const proc=round((b.proc-a.proc)/(10*dt))
  const tx=round((b.tx-a.tx)*8/dt/1000)
  const rx=round((b.rx-a.rx)*8/dt/1000)
  samples.push({stage,dt:Math.round(dt),cpu,proc,tx,rx,free:b.free,rss:b.rss,mem:limits.mem,th:limits.throttled})
  const bad=tx>2.25||cpu>85||proc>100*(limits.cpuMax||0.4)*.85
  risk=bad?risk+1:0
  if(b.free<180*1024*1024||b.rss>148*1024*1024||limits.mem>0.87*(limits.memMax||192*1024*1024))stopped='memory guard'
  if(risk>=3)stopped='resource guard'
  if(samples.length>210)stopped='time guard'
 }
 function open(){
  path='db/qa-'+require('node:crypto').randomUUID()+'.sqlite'
  db=database(path)
  const stmt=db.prepare('INSERT INTO users(id,name,session,expires) VALUES(?,?,?,?)')
  digests.forEach((digest,index)=>stmt.run(index+2,'测试'+(index+2),digest,until))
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
 const expire=setTimeout(()=>{stopped='expired';shutdown()},Math.max(0,Math.min(270000,until-Date.now())));expire.unref()
 return function route(req,out,head){
  if(!req.url.startsWith('/qa41/'))return false
  const reject=(code)=>{if(head)out.destroy();else {out.writeHead(code,{'Cache-Control':'no-store'});out.end('{}')}return true}
  const auth=req.headers.authorization||''
  if(Date.now()>until||!/^Bearer [a-f0-9]{64}$/.test(auth)||!digests.includes(hash(auth.slice(7))))return reject(403)
  if(--remaining<0)return reject(429)
  if(req.method==='GET'&&!head&&['/qa41/status','/qa41/end'].includes(req.url)){
   if(!db&&!stopped)open()
   const n=Number(req.headers['x-qa-level'])
   if([0,2,5,10].includes(n)&&n!==stage){sample();stage=n;last=counters()}
   const result=info()
   if(req.url==='/qa41/end'){stopped='complete';shutdown();result.cleaned=!fs.existsSync(path)}
   out.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});out.end(JSON.stringify(result));return true
  }
  if(stopped||!db)return reject(503)
  if(head&&req.url==='/qa41/events'){req.url='/events';test.emit('upgrade',req,out,head);return true}
  if(head||req.method!=='POST'||req.url!=='/qa41/full')return reject(404)
  const t=time()
  req.url='/full'
  out.on('finish',()=>costs.push({stage,t:round(time()-t),status:out.statusCode}))
  test.emit('request',req,out)
  return true
 }
}
