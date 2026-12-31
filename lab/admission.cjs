'use strict'
// Keep 100/s and 96 queued requests total. Separate one queued DM from
// the same sender's heartbeat/sync. Large sends share a four-item limit.
// Session, send rate, recipient and payload checks still run after admission.
module.exports=function admission(clock=Date.now){
 const queue=new Map()
 let second=-1,count=0,timer,large=0
 const stats={waits:0,media:0,overlap:0,full:0,busy:0,oversize:0,expired:0,gone:0}
 function deny(reason){stats[reason]++;return false}
 function roll(){
  const now=clock(),s=Math.floor(now/1000)
  if(s!==second){second=s;count=0}
  return now
 }
 function flush(){
  const now=roll()
  for(const [uid,item] of queue){
   const valid=!item.res.destroyed&&now-item.at<=1250
   if(valid&&count>=100)continue
   queue.delete(uid)
   if(item.large)large--
   if(valid)count++
   else deny(item.res.destroyed?'gone':'expired')
   item.resolve(valid)
  }
  if(!queue.size){clearTimeout(timer);timer=null}
  else if(!timer)timer=setTimeout(()=>{timer=null;flush()},1001-now%1000)
 }
 // Reserve the final four slots for sealed sends. Same-account ordering
 // and the shared 100/s budget still apply to all admitted requests.
 function permit(uid,res,bytes,op){
  flush()
  if(count<100){count++;return true}
  const dm=op==='send',read=op==='sync'||op==='pulse',big=bytes>32768
  if(queue.size>=(read?92:96))return deny('full')
  if(big&&(!dm||bytes>196608||large>=4))return deny('oversize')
  const key=dm?'dm'+uid:uid,other=queue.get(dm?uid:'dm'+uid)
  if(queue.has(key)||(other&&!(dm?other.read:read)))return deny('busy')
  if(other)stats.overlap++
  if(big){large++;stats.media++}
  stats.waits++
  return new Promise(resolve=>{
   queue.set(key,{at:clock(),res,resolve,read,large:big})
   flush()
  })
 }
 function stop(){
  clearTimeout(timer)
  for(const item of queue.values())item.resolve(false)
  queue.clear();large=0
 }
 return {permit,stop,stats}
}
