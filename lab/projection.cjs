'use strict'
exports.peers=function peers(all,id){
 // Indexed directional lookups keep long threads out of the join. Apply the
 // viewer's tombstones and clear-through marker to both previews and counts.
 const visibleInThread='d.id>COALESCE(v.through_id,0) AND NOT EXISTS(SELECT 1 FROM chat_deleted h WHERE h.owner=:viewer AND h.message_id=d.id)'
 return all(`SELECT m.id,m.nickname,m.login,m.bio,m.face,m.visible,m.age,m.gender,av.rev,
  COALESCE(p.pinned_at,0) pinnedAt,COALESCE(v.revision,0) chatRevision,
  rd.id mid,rd.ts,rd.sender,CASE WHEN rd.recalled>0 THEN '[消息已撤回]' ELSE rd.body END body,
  CASE WHEN rd.recalled>0 THEN 'text' ELSE rd.kind END kind,
  (SELECT COUNT(*) FROM direct d WHERE sender=m.id AND recipient=:viewer AND d.recalled=0 AND d.id>COALESCE(r.last,0) AND ${visibleInThread}) unread
  FROM members m LEFT JOIN chat_pins p ON p.owner=:viewer AND p.peer=m.id
  LEFT JOIN chat_visibility v ON v.owner=:viewer AND v.peer=m.id LEFT JOIN read_marks r ON r.owner=:viewer AND r.peer=m.id
  LEFT JOIN portraits av ON av.id=m.id
  LEFT JOIN direct rd ON rd.id=MAX(
   COALESCE((SELECT MAX(d.id) FROM direct d WHERE sender=m.id AND recipient=:viewer AND ${visibleInThread}),0),
   COALESCE((SELECT MAX(d.id) FROM direct d WHERE sender=:viewer AND recipient=m.id AND ${visibleInThread}),0))
  WHERE m.id<>:viewer AND NOT EXISTS(SELECT 1 FROM privileges WHERE uid=m.id AND suspended=1)
  AND NOT EXISTS(SELECT 1 FROM peer_blocks WHERE (owner=:viewer AND target=m.id) OR (target=:viewer AND owner=m.id)) ORDER BY m.id`,
  {viewer:id})
}
