'use strict'
// A pause must not permanently shift every future heartbeat by the time
// lost. Keep a monotonic deadline. Cap catch-up work and skip duplicate
// laps if the writer itself was unavailable for a full revolution.
function beats(n,start=performance.now()){
 const period=20000/n
 let cursor=0
 return (now,visit)=>{
  const due=Math.floor((now-start)/period)
  cursor=Math.max(cursor,due-n)
  const limit=Math.min(due,cursor+10)
  while(cursor<limit)visit(cursor++%n)
 }
}
// An unlimited batch of request callbacks can block socket reads from both
// PostgreSQL and Redis. Admit a bounded burst with an elapsed time budget.
// The downstream call does not hold a lock while waiting for I/O.
function turns(clock=()=>performance.now()){
 // A small allowlist of actions can start a priority lane for an account.
 // Later requests queue in that same lane until the account drains. If
 // both queues are busy, priority gets one turn in four. The byte/count
 // ceilings are shared. No additional slots, retries or unbounded waiters.
 const line=[],actions=[],owners=new Map()
 let bytes=0,ordinary=3
 const length=()=>line.length+actions.length
 function tick(){
  const until=clock()+5
  let limit=8
  function step(){
   const urgent=actions.length&&(!line.length||ordinary>=3)
   const {size,grant,owner}=(urgent?actions:line).shift()
   ordinary=urgent?0:Math.min(3,ordinary+1)
   if(owner){
    const lane=owners.get(owner)
    lane.count--
    if(lane.count===0)owners.delete(owner)
   }
   bytes-=size
   grant(true)
   // Re-check after the granted request has executed its synchronous part.
   // At most eight grants in one turn even when the clock is coarse.
   if(length())queueMicrotask(()=>{
    if(--limit>0&&clock()<until)step()
    else setImmediate(tick)
   })
  }
  step()
 }
 return (size,owner,action=false)=>{
  if(length()>=512||bytes+size>8388608)return false
  return new Promise(grant=>{
   bytes+=size
   if(!length())setImmediate(tick)
   let lane=owner&&owners.get(owner)
   if(!lane){
    lane={count:0,queue:action?actions:line}
    if(owner)owners.set(owner,lane)
   }
   lane.count++
   lane.queue.push({size,grant,owner})
  })
 }
}
module.exports={beats,turns}
