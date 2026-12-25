'use strict'
const {check,hash,valid}=require('./db.cjs')
const {clean}=require('./auth.cjs')
const {jpegBytes}=require('./files.cjs')
const {conversation,page,roomViewers}=require('./sync.cjs')
const nonce=k=>check(typeof k==='string'&&/^[a-f0-9]{32}$/.test(k))
const midnight=t=>Math.floor((t+28800000)/86400000)*86400000-28800000
function reason(x){
 check(['骚扰','诈骗','不当内容','冒充他人','其他'].includes(x.reason)&&typeof x.note==='string'&&x.note.length<=200)
}
async function image(db,jpeg){
 const bytes=jpegBytes(jpeg)
 check(bytes)
 check(!await db.one('SELECT 1 FROM review_banned_images WHERE digest=$1',hash(bytes)),451)
 return bytes
}
async function permit({db,id,now,quota}){
 check(quota.vip||quota.left>0,402)
 check((await db.query('UPDATE nt_state SET last_send=$2 WHERE uid=$1 AND last_send<=$3',id,now,now-400)).rowCount,429)
}
async function send(ctx){
 const {db,id,x,files,now,event}=ctx,{target:t,kind,clientId}=x
 nonce(clientId)
 let body,data
 if(kind==='text')body=clean(x.text,500)
 else if(kind==='image'){
  body='[图片]';data=await image(db,x.jpeg)
 }else{
  check(kind==='voice'&&typeof x.audio==='string'&&x.audio.length<=135000)
  data=Buffer.from(x.audio,'base64')
  check(data.length>=100&&data.length<=100000&&data.toString('base64')===x.audio&&data.toString('ascii',4,8)==='ftyp')
  body='[语音]'
 }
 const digest=hash(data||'text:'+body)
 const prior=await db.one('SELECT * FROM direct WHERE sender=$1 AND client_id=$2',id,clientId)
 if(prior){
  check(prior.recipient===t&&prior.kind===kind&&prior.content_hash===digest,409)
  return {id:prior.id,clientId}
 }
 await permit(ctx)
 if(data){
  check(!await db.one("SELECT 1 FROM review_jobs WHERE owner=$1 AND kind='chat' AND nonce=$2",id,clientId),409)
  check((await db.one('SELECT count(*) n FROM direct WHERE sender=$1 AND kind=$2 AND ts>=$3',id,kind,midnight(now))).n<(kind==='image'?20:30),422)
 }
 const row=await db.one('INSERT INTO direct(sender,recipient,body,ts,kind,client_id,content_hash) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id',id,t,body,now,kind,clientId,digest)
 if(data)await files.save(db,kind,row.id,data)
 await event('message',t,t,row.id)
 return {id:row.id,clientId}
}
async function direct(ctx){
 const {x,db,id,files,now,event}=ctx,{target:t,op,messageId:mid}=x
 check(valid(t)&&id!==t&&await db.one('SELECT 1 FROM members WHERE id=$1',t))
 if(op==='block'){
  await db.query('INSERT INTO peer_blocks VALUES($1,$2) ON CONFLICT DO NOTHING',id,t)
  await db.query('DELETE FROM follows WHERE (owner=$1 AND target=$2) OR (owner=$2 AND target=$1)',id,t)
  await event('refresh',t)
 }else if(op==='unblock')await db.query('DELETE FROM peer_blocks WHERE owner=$1 AND target=$2',id,t)
 else if(op==='report'){
  reason(x)
  check(!await db.one('SELECT 1 FROM moderation WHERE author=$1 AND target=$2 AND ts>$3',id,t,now-60000),429)
  const rid=await db.one('INSERT INTO moderation(author,target,reason,note,ts) VALUES($1,$2,$3,$4,$5) RETURNING id',id,t,x.reason,x.note,now)
  if(x.reportMid!=null){
   check(valid(x.reportMid))
   const row=await db.one('SELECT * FROM direct WHERE sender=$2 AND recipient=$1 AND id=$3 AND recalled=0 AND shown($1,$2,id)',id,t,x.reportMid)
   check(row,404)
   await db.query('INSERT INTO case_media VALUES($1,$2,$3,$4,$5)',rid.id,row.id,row.kind,row.body,row.kind==='text'?null:await files.read(db,row.kind,row.id))
  }
 }else if(op==='clearChat'){
  check(Number.isSafeInteger(x.throughId)&&x.throughId>=0)
  const row=await db.one('SELECT id FROM direct WHERE '+conversation+' AND id<=$3 ORDER BY id DESC LIMIT 1',id,t,x.throughId)
  if(row)await db.query(`INSERT INTO chat_visibility VALUES($1,$2,$3,1) ON CONFLICT(owner,peer)
  DO UPDATE SET through_id=$3,revision=chat_visibility.revision+1 WHERE chat_visibility.through_id<$3`,id,t,row.id)
  if(x.removeConversation)await db.query('DELETE FROM chat_pins WHERE owner=$1 AND peer=$2',id,t)
 }else if(op==='deleteMessage'){
  check(valid(mid)&&await db.one('SELECT 1 FROM direct WHERE '+conversation+' AND id=$3',id,t,mid),404)
  if((await db.query('INSERT INTO chat_deleted VALUES($1,$2) ON CONFLICT DO NOTHING',id,mid)).rowCount)
   await db.query('INSERT INTO chat_visibility(owner,peer,revision) VALUES($1,$2,1) ON CONFLICT(owner,peer) DO UPDATE SET revision=chat_visibility.revision+1',id,t)
 }else{
  check((await db.one('SELECT allowed($1,$2) ok',id,t)).ok,403)
  if(op==='history'){
   check(valid(x.before));return {history:true,target:t,...await page(db,id,t,x.before)}
  }
  if(op==='voice'||op==='image'){
   check(valid(mid)&&await db.one('SELECT 1 FROM direct WHERE '+conversation+' AND id=$3 AND kind=$4 AND recalled=0 AND shown($1,$2,id)',id,t,mid,op),404)
   return {messageId:mid,[op==='voice'?'audio':'jpeg']:(await files.read(db,op,mid)).toString('base64')}
  }
  if(op==='pinChat'){
   check(typeof x.pinned==='boolean')
   if(x.pinned){
    check(await db.one('SELECT 1 FROM direct WHERE '+conversation+' AND shown($1,$2,id) LIMIT 1',id,t),404)
    await db.query('INSERT INTO chat_pins VALUES($1,$2,$3) ON CONFLICT DO NOTHING',id,t,now)
   }else await db.query('DELETE FROM chat_pins WHERE owner=$1 AND peer=$2',id,t)
  }else if(op==='recall'){
   check(valid(mid))
   const m=await db.one('SELECT * FROM direct WHERE sender=$1 AND recipient=$2 AND id=$3 AND shown($1,$2,id)',id,t,mid)
   check(m,404)
   if(!m.recalled){
    check(now>=m.ts&&now-m.ts<=120000,409)
    await db.query("UPDATE direct SET recalled=$1,body='[消息已撤回]' WHERE id=$2",now,mid)
    await db.query('DELETE FROM direct_media WHERE message_id=$1',mid)
    await db.query('DELETE FROM direct_voice WHERE message_id=$1',mid)
    await db.query('DELETE FROM nt_files WHERE slot=$1 AND ref=$2',m.kind,mid)
    await event('refresh',t)
   }
  }else check(op==='send')
 }
}
async function mute(db,id,peer,until){
 await db.query(peer===0?'UPDATE users SET mute=$2 WHERE id=$1':'INSERT INTO lilac_state(uid,mute) VALUES($1,$2) ON CONFLICT(uid) DO UPDATE SET mute=$2',id,until)
}
async function room(ctx){
 const {id,x,db,now,quota,zone,event}=ctx,peer=x.roomId===2?-1:0
 const table=peer===0?'room_marks':'lilac_state'
 let muted=(await db.one(peer===0?'SELECT mute FROM users WHERE id=$1':'SELECT mute FROM lilac_state WHERE uid=$1',id))?.mute>now
 if(x.command==='report'){
  check(valid(x.seq)&&(await db.query('UPDATE msgs SET report=1 WHERE zone=$1 AND peer=$2 AND seq=$3 AND id<>$4 AND allowed($4,id)',zone,peer,x.seq,id)).rowCount,403)
  await event('refresh',1)
 }
 if(x.command==='send'){
  const text=clean(x.text,300)
  check(!/刷单返利|加微|代开发票/.test(text),451)
  if(x.clientId!=null)nonce(x.clientId)
  const prior=await db.one('SELECT * FROM group_sends WHERE uid=$1 AND nonce=$2',id,x.clientId)
  if(prior)check(prior.digest===hash(text)&&prior.peer===peer,409)
  else{
   check(!muted,403);await permit(ctx)
   if((await db.one('SELECT count(*) n FROM msgs WHERE id=$1 AND peer=$2 AND text=$3 AND time>$4',id,peer,text,now-10000)).n>=2){
    await mute(db,id,peer,now+600000);muted=true
   }else{
    // Serialize only this room. A read cursor must never skip a later commit.
    await db.query('SELECT pg_advisory_xact_lock($1::int,$2::int)',zone,peer)
    const m=await db.one('INSERT INTO msgs(id,peer,text,time,zone) VALUES($1,$2,$3,$4,$5) RETURNING seq',id,peer,text,now,zone)
    if(x.clientId)await db.query('INSERT INTO group_sends VALUES($1,$2,$3,$4,$5,$6)',id,x.clientId,peer,hash(text),m.seq,now)
    await event('message',null,peer,m.seq)
    await db.query('DELETE FROM msgs WHERE zone=$1 AND peer=$2 AND seq<=(SELECT seq FROM msgs WHERE zone=$1 AND peer=$2 ORDER BY seq DESC OFFSET 3000 LIMIT 1)',zone,peer)
   }
  }
 }
 if(valid(x.readSeq)&&await db.one('SELECT 1 FROM msgs WHERE seq=$1 AND peer=$2 AND zone=$3 AND allowed($4,id)',x.readSeq,peer,zone,id))
  await db.query(`INSERT INTO ${table}(uid,seq) VALUES($1,$2) ON CONFLICT(uid) DO UPDATE SET seq=greatest(${table}.seq,$2)`,id,x.readSeq)
 const sql=`SELECT r.id,seq,time,text,coalesce(nullif(nickname,''),login) name FROM msgs r JOIN members m ON m.id=r.id
 WHERE r.zone=$1 AND peer=$2 AND time>$3 AND allowed($4,r.id)`
 const args=[zone,peer,now-86400000,id]
 const first=x.paged?await db.rows(sql+` AND seq>coalesce((SELECT seq FROM ${table} WHERE uid=$4),0) ORDER BY seq LIMIT 51`,...args):[]
 const more=first.length>50
 const messages=more?first.slice(0,50):(await db.rows(sql+' ORDER BY seq DESC LIMIT 50',...args)).reverse()
 return {messages,more,muted,quota,roomId:1-peer,online:(await roomViewers(ctx,peer)).length}
}
module.exports={direct,send,room,mute,nonce,image,midnight,reason}
