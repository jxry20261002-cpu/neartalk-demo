const {clean}=require('./auth.cjs')
const {hash,token,check,valid,transaction}=require('./db.cjs')
const {sync,inbox}=require('./sync.cjs')
const {direct,send,room,mute,image}=require('./chat.cjs')
function service(pool,r,files,ops){
 const cache=new Map()
 function delta(out,x,digest){
  if(!out.me||x.delta!==1||!['sync','send','loc'].includes(x.op))return out
  const old=cache.get(digest)
  const rows=new Map(out.peers.map(v=>[v.id,hash(JSON.stringify({...v,jpeg:undefined}))]))
  const thread=out.selected&&hash(JSON.stringify([out.selected,out.chatRevision,out.messages]))
  if(old&&old.cursor===x.cursor&&old.until>Date.now()){
   out.base=x.cursor
   out.peers=out.peers.filter(v=>v.jpeg||rows.get(v.id)!==old.rows.get(v.id))
   out.removed=[...old.rows.keys()].filter(k=>!rows.has(k))
   if(thread&&thread===old.thread){delete out.messages;out.sameThread=true}
  }
  cache.delete(digest)
  out.cursor=token(16)
  cache.set(digest,{rows,thread,cursor:out.cursor,until:Date.now()+120000})
  while(cache.size>6000)cache.delete(cache.keys().next().value)
  return out
 }
 return async function request(x,session,ip){
  check(x?.version===12&&typeof x.op==='string',426)
  check(['pulse','sync','loc','send','room','room2','image','voice','inbox','pause'].includes(x.op),403)
  check(/^[0-9a-f]{64}$/.test(session),401)
  if(['manage2','room2'].includes(x.op)){check(x.roomId===2);x={...x,op:x.op.slice(0,-1)}}
  else check(x.roomId===undefined||x.roomId===1)
  const {op,target:t}=x,digest=hash(session)
  const out=await transaction(pool,async db=>{
   if(op==='pulse'){
    const data=await db.one('SELECT * FROM pulse($1)',digest)
    check(data,401)
    const {uid,stamp,...quota}=data
    await r.pulse(uid,stamp)
    return {pulse:true,quota}
   }
   const u=await db.one('SELECT id,zone FROM users WHERE session=$1 AND expires>$2 FOR UPDATE',digest,Date.now())
   check(u,401)
   const {id,zone}=u,now=Date.now()
   check(op==='logout'||!await db.one('SELECT 1 FROM privileges WHERE uid=$1 AND suspended=1',id),423)
   await r.limit('uid:'+id,90)
   const event=(kind,target,peer=null,mid=null)=>db.query('INSERT INTO nt_events(zone,target,sender,kind,peer,mid,at) VALUES($1,$2,$3,$4,$5,$6,$7)',zone,target,id,kind,peer,mid,now)
   const ctx={db,id,zone,now,r,x,files,event,digest}
   if(op==='inbox')return inbox(db,id)
   const active=!['pause','logout'].includes(op)
   ctx.quota=await db.one('SELECT * FROM charge($1,$2,$3)',id,now,active)
   ctx.p=await r.update(id,x,now,zone)
   if(!active){
    if(op==='logout'){await db.query('UPDATE users SET session=NULL WHERE id=$1',id);await event('auth',id);cache.delete(digest)}
    return {ok:true}
   }
   // Persist the last few seconds even when the submit itself exhausts
   // the allowance. The send check precedes any message insert.
   if(op==='room'){
    try{return await room(ctx)}catch(e){if(e.status===402)return {denied:402};throw e}
   }
   if(['image','voice','send'].includes(op)){
    const result=await direct(ctx)
    if(result)return result
   }
   if(valid(t)&&t===x.read&&valid(x.readThrough))
    await db.query(`INSERT INTO read_marks SELECT $1,$2,id FROM direct WHERE sender=$2 AND recipient=$1 AND id=$3 AND allowed($1,$2) AND shown($1,$2,id)
     ON CONFLICT(owner,peer) DO UPDATE SET last=greatest(read_marks.last,excluded.last)`,id,t,x.readThrough)
   let ack
   if(op==='send'){
    try{ack=await send(ctx)}catch(e){if(e.status===402)return {denied:402};throw e}
   }
   return sync(ctx,ack)
  })
  check(!out.denied,out.denied)
  return delta(out,x,digest)
 }
}
module.exports=service
