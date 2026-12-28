'use strict'
const fs=require('node:fs')
const {performance}=require('node:perf_hooks')
const STEP=5000,DAY=86400000,LIMIT=3
function counters(routes,devices){
 const route=routes.trim().split('\n').map(line=>line.trim().split(/\s+/))
  .filter(r=>r[0]!=='lo'&&r[1]==='00000000'&&r[7]==='00000000'&&(parseInt(r[3],16)&1)&&Number.isFinite(+r[6]))
  .sort((a,b)=>a[6]-b[6])[0]
 if(!route)return null
 const name=route[0]
 for(const line of devices.split('\n')){
  const i=line.lastIndexOf(':')
  if(i<0||line.slice(0,i).trim()!==name)continue
  const fields=line.slice(i+1).trim().split(/\s+/)
  const rx=+fields[0],tx=+fields[8]
  if([rx,tx].every(n=>Number.isSafeInteger(n)&&n>=0))return {name,rx,tx}
 }
 return null
}
function read(){
 return counters(fs.readFileSync('/proc/net/route','utf8'),fs.readFileSync('/proc/net/dev','utf8'))
}
// One bounded, process-local series for all administrators. No addresses or payloads.
function create(source=read){
 const capacity=DAY/STEP,ring=new Float64Array(capacity*3)
 let previous=null,current=null,high=0,head=0,count=0,cache
 function sample(now=Date.now(),tick=performance.now()){
  let raw
  try{raw=source()}catch{}
  const prev=previous
  previous=raw?{...raw,tick,now}:null
  cache=null
  current={at:now,state:raw?'waiting':'missing',out:null,in:null,pct:null,remaining:null,warning:false}
  if(prev&&now<=prev.now){head=count=0}
  const dt=tick-prev?.tick
  if(!raw||!prev||prev.name!==raw.name||raw.tx<prev.tx||raw.rx<prev.rx||
    !(dt>0&&dt<=STEP*2)||Math.abs(now-prev.now-dt)>1000||now<=prev.now){high=0;return}
  const out=(raw.tx-prev.tx)*8/dt/1000,inbound=(raw.rx-prev.rx)*8/dt/1000
  high=out>=LIMIT*8/10?high+1:0
  Object.assign(current,{state:'ok',out,in:inbound,pct:Math.round(1000*out/LIMIT)/10,remaining:Math.max(0,LIMIT-out),warning:high>=3})
  ring[3*head]=now;ring[3*head+1]=out;ring[3*head+2]=inbound
  head=(head+1)%capacity;count=Math.min(capacity,count+1)
 }
 function snapshot(){
  if(cache)return cache
  const recent=Array(60).fill(null),daily=Array(48).fill(null)
  const add=(series,age,out,rx)=>{
   if(age>=series.length)return
   const j=series.length-1-age,prev=series[j]
   series[j]=[Math.max(prev?.[0]||0,out),Math.max(prev?.[1]||0,rx)]
  }
  for(let k=0;k<count;k++){
   const i=3*((head-1-k+capacity)%capacity),age=current.at-ring[i]
   if(age<0||age>=DAY)continue
   add(recent,Math.round(age/STEP),ring[i+1],ring[i+2])
   add(daily,Math.floor(age/(DAY/48)),ring[i+1],ring[i+2])
  }
  const round=n=>n===null?null:+n.toFixed(5)
  const compact=arr=>arr.map(p=>p&&p.map(round))
  return cache={...current,limit:LIMIT,out:round(current.out),in:round(current.in),remaining:round(current.remaining),
   recent:compact(recent),daily:compact(daily)}
 }
 sample()
 return {sample,snapshot,latest:()=>current}
}
module.exports={create,counters}
