'use strict'
const {valid}=require('./db.cjs')
const conversation='((sender=$1 AND recipient=$2) OR (sender=$2 AND recipient=$1))'
async function page(db,id,t,before=Number.MAX_SAFE_INTEGER){
 const messages=await db.rows(`SELECT id,sender=$1 mine,body,ts,CASE WHEN recalled>0 THEN 'text' ELSE kind END kind,
 recalled,CASE WHEN sender=$1 THEN client_id END "clientId" FROM direct WHERE ${conversation}
 AND id<$3 AND shown($1,$2,id) ORDER BY id DESC LIMIT 41`,id,t,before)
 const marks=await db.one(`SELECT coalesce((SELECT revision FROM chat_visibility WHERE owner=$1 AND peer=$2),0) "chatRevision",
 coalesce((SELECT last FROM read_marks WHERE owner=$2 AND peer=$1),0) "peerRead"`,id,t)
 return {...marks,messages:messages.slice(0,40).reverse(),hasMore:messages.length>40}
}
async function inbox(db,id){
 return db.one(`SELECT true "notificationSupport",count(*) unread,coalesce(max(d.id),0) latest,
 coalesce((array_agg(sender ORDER BY d.id DESC))[1],0) peer FROM direct d LEFT JOIN read_marks r ON r.owner=$1 AND r.peer=d.sender
 WHERE recipient=$1 AND d.id>coalesce(r.last,0) AND shown($1,sender,d.id) AND allowed($1,sender)`,id)
}
const fields=`m.id,coalesce(nullif(m.nickname,''),m.login) name,'NT'||(100000+m.id) number,
 CASE WHEN m.visible=1 THEN m.age END age,m.bio,m.face,m.gender,a.rev`
async function sync(ctx,ack){
 const {db,id,x,now,r,zone,p,quota}=ctx
 const search=typeof x.search==='string'?x.search.trim().slice(0,32):''
 const target=valid(x.target)?x.target:0
 const ids=new Set((await r.search(p)).filter(k=>k!==id).slice(0,80))
 // Keyset pagination for conversations; pins and the selected person stay accessible.
 const recent=await db.rows('SELECT peer,mid FROM nt_threads WHERE owner=$1 AND mid<$2 AND allowed($1,peer) ORDER BY mid DESC LIMIT 41',id,valid(x.beforeThread)?x.beforeThread:Number.MAX_SAFE_INTEGER)
 for(const row of recent.slice(0,40))ids.add(row.peer)
 for(const row of await db.rows('SELECT peer FROM chat_pins WHERE owner=$1 ORDER BY pinned_at DESC LIMIT 20',id))ids.add(row.peer)
 if(search){
  const n=/^NT\d{6,12}$/i.test(search)?Number(search.slice(2))-100000:0
  for(const row of await db.rows('SELECT id FROM members WHERE id=$1 OR login=$2 OR nickname=$2 ORDER BY id LIMIT 16',n,search))ids.add(row.id)
 }
 if(target)ids.add(target)
 ids.delete(id)
 const me=await db.one(`SELECT ${fields},m.login account,m.pw IS NOT NULL bound,m.tags,m.age,m.visible=1 visible,
 (SELECT status FROM exit_requests WHERE uid=$1) exit FROM members m LEFT JOIN portraits a USING(id) WHERE m.id=$1`,id)
 const visible=`WHERE m.id=ANY($2::bigint[]) AND NOT EXISTS (SELECT 1 FROM privileges WHERE uid=m.id AND suspended=1)
 AND NOT EXISTS(SELECT 1 FROM peer_blocks WHERE owner=$1 AND target=m.id)
 AND NOT EXISTS(SELECT 1 FROM peer_blocks WHERE target=$1 AND owner=m.id) ORDER BY m.id`
 const peers=recent.length===0&&!x.beforeThread&&!target?
 await db.rows(`SELECT ${fields},0 "chatRevision",0 "pinnedAt",0 unread,null recent FROM members m LEFT JOIN portraits a USING(id) ${visible}`,id,[...ids]):
 await db.rows(`SELECT ${fields},coalesce(v.revision,0) "chatRevision",coalesce(pin.pinned_at,0) "pinnedAt",
 CASE WHEN t.mid IS NULL THEN 0 ELSE (SELECT count(*) FROM direct WHERE sender=m.id AND recipient=$1 AND id>coalesce(r.last,0) AND shown($1,m.id,id)) END unread,
 CASE WHEN d.id IS NOT NULL THEN json_build_object('id',d.id,'sender',d.sender,'body',d.body,'ts',d.ts,'kind',CASE WHEN d.recalled>0 THEN 'text' ELSE d.kind END) END recent
 FROM members m LEFT JOIN portraits a USING(id) LEFT JOIN nt_threads t ON t.owner=$1 AND t.peer=m.id
 LEFT JOIN chat_pins pin ON pin.owner=$1 AND pin.peer=m.id LEFT JOIN chat_visibility v ON v.owner=$1 AND v.peer=m.id
 LEFT JOIN read_marks r ON r.owner=$1 AND r.peer=m.id LEFT JOIN direct d ON d.id=CASE WHEN t.mid IS NULL THEN NULL WHEN shown($1,m.id,t.mid) THEN t.mid ELSE
 (SELECT id FROM direct WHERE ((sender=$1 AND recipient=m.id) OR (recipient=$1 AND sender=m.id)) AND shown($1,m.id,id) ORDER BY id DESC LIMIT 1) END
 ${visible}`,id,[...ids])
 const status=await r.people(peers.map(m=>m.id),p)
 for(const m of peers)Object.assign(m,status.get(m.id))
 const known=new Set(Array.isArray(x.known)?x.known:[])
 const photos=[me,...peers].filter(m=>m.rev&&!known.has(m.id+':'+m.rev)).slice(0,8)
 if(photos.length)for(const row of await db.rows('SELECT * FROM portraits WHERE id=ANY($1::bigint[])',photos.map(m=>m.id))){
  const m=photos.find(m=>m.id===row.id);if(m.rev===row.rev)m.jpeg=row.jpeg
 }
 const selected=peers.some(m=>m.id===target)?target:null
 const batch=selected?await page(db,id,target):{messages:[],hasMore:false,peerRead:0}
 const ownedBlocks=await db.rows("SELECT id,coalesce(nullif(nickname,''),login) name FROM peer_blocks JOIN members ON id=target WHERE owner=$1",id)
 const totals=recent.length>40||x.beforeThread?await inbox(db,id):null
 const latest=await db.one('SELECT id FROM direct WHERE recipient=$1 AND allowed($1,sender) AND shown($1,sender,id) ORDER BY id DESC LIMIT 1',id)
 const rooms=[]
 for(const peer of [0,-1]){
  const cursor=peer===0?'room_marks':'lilac_state'
  const row=await db.one(`SELECT count(*) FILTER (WHERE id<>$1 AND seq>coalesce((SELECT seq FROM ${cursor} WHERE uid=$1),0)) unread,
  (array_agg(id ORDER BY seq DESC))[1] id,(array_agg(left(text,80) ORDER BY seq DESC))[1] text,max(time) time
  FROM msgs WHERE zone=$2 AND peer=$3 AND time>$4 AND allowed($1,id)`,id,zone,peer,now-86400000)
  const viewers=await roomViewers(ctx,peer)
  rooms.push({roomId:1-peer,unread:row.unread,preview:row.id?{id:row.id,text:row.text}:null,time:row.time||0,online:viewers.length,faces:viewers.filter(v=>v===id||status.has(v)).slice(0,3)})
 }
 await db.query(`INSERT INTO activity VALUES($1,$2,$3,$4) ON CONFLICT(uid,day) DO UPDATE SET stamp=excluded.stamp,build=excluded.build
 WHERE activity.stamp<excluded.stamp-60000 OR activity.build<>excluded.build`,id,quota.day,now,Number.isInteger(x.build)?x.build:0)
 const response={version:12,scale:true,conversationMenuSupport:true,nicknameSupport:true,voiceSupport:true,deleteSupport:true,recallSupport:true,
 reviewSupport:true,imageReview:'off',socialSupport:true,notificationSupport:true,radius:20,areaSupport:true,photoSupport:true,
 exit:me.exit||'none',me:{...me,tags:JSON.parse(me.tags),admin:id===1},peers,ownedBlocks,selected,...batch,ack,latestIncoming:latest?.id||0,
 quota,dmUnread:totals?.unread,cell:p?.xy,minutes:Math.ceil(((p?.freshUntil||now)-now)/60000),rooms,roomUnread:rooms[0].unread+rooms[1].unread,
 roomPreview:rooms[0].preview,nextThread:recent.length>40?recent[39].mid:null}
 return response
}
async function roomViewers({r,db,zone,id,now},peer){
 const ids=await r.viewers(zone,1-peer,now)
 if(!ids.length)return []
 return (await db.rows('SELECT v FROM unnest($1::bigint[]) v WHERE allowed($2,v)',ids,id)).map(m=>m.v)
}
module.exports={page,inbox,sync,conversation,roomViewers}
