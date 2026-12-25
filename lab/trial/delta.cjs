'use strict'
const {hash,token}=require('./db.cjs')

// A baseline contains fingerprints of the previous authorized result only.
// All reads, including removals after blocks, are still evaluated from live data.
module.exports=function snapshots(clock=Date.now,limit=6000){
 const cache=new Map()
 function retain(key,entry,now){
  // Spread expirations after a mass reconnect. Never extend the location,
  // presence, authentication or free-usage lifetime.
  entry.until=now+180000+parseInt(key.slice(0,4),16)%60000
  cache.delete(key)
  cache.set(key,entry)
  if(cache.size>limit)cache.delete(cache.keys().next().value)
 }
 return function delta(out,x,key){
  if(x.op==='logout'){cache.delete(key);return out}
  const now=clock()
  let old=cache.get(key)
  if(old&&old.until<=now){cache.delete(key);old=null}
  // Called only after the authenticated pulse transaction commits.
  if(x.op==='pulse'&&out.pulse&&old)retain(key,old,now)
  if(!out.me||x.delta!==1||!['sync','send','loc'].includes(x.op))return out
  const rows=new Map(out.peers.map(v=>[v.id,hash(JSON.stringify({...v,jpeg:undefined}))]))
  const thread=out.selected&&hash(JSON.stringify([out.selected,out.chatRevision,out.messages]))
  if(old&&old.cursor===x.cursor){
   out.base=x.cursor
   out.peers=out.peers.filter(v=>v.jpeg||rows.get(v.id)!==old.rows.get(v.id))
   out.removed=[...old.rows.keys()].filter(k=>!rows.has(k))
   if(thread&&thread===old.thread){delete out.messages;out.sameThread=true}
  }
  out.cursor=token(16)
  retain(key,{rows,thread,cursor:out.cursor},now)
  return out
 }
}
