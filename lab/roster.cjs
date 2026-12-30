'use strict'
exports.overlay=function overlay(all,id){
 // Indexed directional lookups keep long threads out of the join. Apply the
 // viewer's tombstones and clear-through marker to both previews and counts.
 const visibleInThread='d.id>COALESCE(v.through_id,0) AND NOT EXISTS(SELECT 1 FROM chat_deleted h WHERE h.owner=:viewer AND h.message_id=d.id)'
 return all(`WITH interested(id) AS (
   SELECT sender FROM direct WHERE recipient=:viewer
   UNION SELECT recipient FROM direct WHERE sender=:viewer
   UNION SELECT peer FROM chat_visibility WHERE owner=:viewer
   UNION SELECT peer FROM chat_pins WHERE owner=:viewer
   UNION SELECT target FROM peer_blocks WHERE owner=:viewer
   UNION SELECT owner FROM peer_blocks WHERE target=:viewer
  )
  SELECT m.id,
  EXISTS(SELECT 1 FROM peer_blocks WHERE (owner=:viewer AND target=m.id) OR (target=:viewer AND owner=m.id)) blocked,
  COALESCE(p.pinned_at,0) pinnedAt,COALESCE(v.revision,0) chatRevision,
  rd.id mid,rd.ts,rd.sender,CASE WHEN rd.recalled>0 THEN '[消息已撤回]' ELSE rd.body END body,
  CASE WHEN rd.recalled>0 THEN 'text' ELSE rd.kind END kind,
  (SELECT COUNT(*) FROM direct d WHERE sender=m.id AND recipient=:viewer AND d.recalled=0 AND d.id>COALESCE(r.last,0) AND ${visibleInThread}) unread
  FROM interested m LEFT JOIN chat_pins p ON p.owner=:viewer AND p.peer=m.id
  LEFT JOIN chat_visibility v ON v.owner=:viewer AND v.peer=m.id LEFT JOIN read_marks r ON r.owner=:viewer AND r.peer=m.id
  LEFT JOIN direct rd ON rd.id=MAX(
   COALESCE((SELECT MAX(d.id) FROM direct d WHERE sender=m.id AND recipient=:viewer AND ${visibleInThread}),0),
   COALESCE((SELECT MAX(d.id) FROM direct d WHERE sender=:viewer AND recipient=m.id AND ${visibleInThread}),0))
  WHERE m.id<>:viewer ORDER BY m.id`,{viewer:id})
}

// Cache only public account fields in this DB instance. No personal overlays,
// location, presence, key, image data or hidden age belongs in the directory.
exports.directory=function directory(db){
 const revision=db.prepare('SELECT catalog FROM cn_rev')
 const external=db.prepare('PRAGMA data_version')
 const query=db.prepare(`SELECT m.id,COALESCE(NULLIF(m.nickname,''),NULLIF(m.login,''),'已注销用户') nickname,
   m.bio,m.face,m.visible,CASE WHEN m.visible THEN m.age END age,m.gender,av.rev
   FROM members m LEFT JOIN portraits av ON av.id=m.id
   WHERE NOT EXISTS(SELECT 1 FROM privileges WHERE uid=m.id AND suspended=1) ORDER BY m.id`)
 let tag,catalog
 return function join(viewer,rows){
  const key=revision.get().catalog+':'+external.get().data_version
  if(tag!==key){
   const list=query.all()
   for(const r of list){delete r._metadata;r.unread=0;r.chatRevision=0;r.pinnedAt=0;Object.freeze(r)}
   catalog=list;tag=key
  }
  const overrides=new Map()
  for(const r of rows){
   if(!Number.isInteger(r.id)||overrides.has(r.id)||![0,1].includes(r.blocked))return null
   overrides.set(r.id,r)
  }
  const peers=[]
  for(const p of catalog){
   if(p.id===viewer)continue
   const r=overrides.get(p.id)
   if(!r)peers.push(p)
   else if(!r.blocked)peers.push({...p,...r})
  }
  return peers
 }
}
