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
module.exports={counters,cg,round}
