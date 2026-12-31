'use strict'
// Fixed, parameterised SQL for both the synchronous fallback and the SG
// query process. No IPC-supplied SQL, mutation, bearer, or location grid.
const visibleAuthor=`NOT EXISTS(SELECT 1 FROM privileges WHERE uid=m.id AND suspended=1)
 AND NOT EXISTS(SELECT 1 FROM peer_blocks WHERE (owner=:me AND target=m.id) OR (target=:me AND owner=m.id))`
const latestSQL=`SELECT p.id FROM social_posts p JOIN members m ON m.id=p.author
  WHERE p.hidden=0 AND ${visibleAuthor} ORDER BY p.id DESC LIMIT 1`

const displayName=m=>m?.nickname||m?.login||'已注销用户'
function projections({get,all}){
 const visibleMember=(me,id)=>!!get(`SELECT 1 FROM members m WHERE m.id=:id
  AND NOT EXISTS(SELECT 1 FROM privileges WHERE uid=m.id AND suspended=1)
  AND (:id=:me OR NOT EXISTS(SELECT 1 FROM peer_blocks WHERE (owner=:me AND target=m.id) OR (target=:me AND owner=m.id)))`,{id,me})
function feed(me,x){
 const before=Number.isSafeInteger(x.before)&&x.before>0?x.before:Number.MAX_SAFE_INTEGER
 const filter=x.filter==='following'?'following':'all'
 const target=Number.isSafeInteger(x.target)&&x.target>0?x.target:0
 if(target&&!visibleMember(me,target))return 403
 // One prepared query for the page, instead of 64 separate lookups.
 const detail=`,m.nickname,m.login,m.face,
   EXISTS(SELECT 1 FROM social_media WHERE post=p.id) image,
   EXISTS(SELECT 1 FROM social_likes WHERE post=p.id AND uid=:me) liked,
   (SELECT count(*) FROM social_likes l JOIN members m ON m.id=l.uid WHERE l.post=p.id AND ${visibleAuthor}) likes,
   (SELECT count(*) FROM social_comments c JOIN members m ON m.id=c.author WHERE c.post=p.id AND c.hidden=0 AND ${visibleAuthor}) comments`
 const rows=all(`SELECT p.*${detail} FROM social_posts p JOIN members m ON m.id=p.author
  WHERE p.hidden=0 AND p.id<:before AND (:target=0 OR p.author=:target)
  AND (:onlyFollowed=0 OR p.author=:me OR EXISTS(SELECT 1 FROM follows WHERE owner=:me AND target=p.author))
  AND ${visibleAuthor} ORDER BY p.id DESC LIMIT 17`,{me,before,target,onlyFollowed:+(filter==='following')})
 const items=rows.slice(0,16).map(p=>({
  id:p.id,author:{id:p.author,name:displayName(p),face:p.face},body:p.body,ts:p.ts,mine:p.author===me,
  image:!!p.image,likes:p.likes,liked:!!p.liked,comments:p.comments
 }))
 return {feed:true,items,hasMore:rows.length>16}
}
// Short-lived projection for a single synchronous SG refresh. The empty checks
// are covering index probes, not cached counters. A positive probe always uses
// the same per-message visibility, mute and moderation rules as a full refresh.
function projectSync(me,day){
 return get(`SELECT a.id,a.login,a.nickname,a.age,a.visible,a.face,a.gender,a.bio,a.tags,
   a.pw IS NOT NULL AS pw,av.rev AS avatar,k.fp AS device,
   e.status AS ticket,e.opened,e.updated,:day AS day,t.build AS activity,
   EXISTS(SELECT 1 FROM sg_pairs WHERE a=:me) OR EXISTS(SELECT 1 FROM sg_pairs WHERE b=:me)
    OR EXISTS(SELECT 1 FROM chat_visibility WHERE owner=:me)
    OR EXISTS(SELECT 1 FROM chat_pins WHERE owner=:me) AS hasThreads,
   EXISTS(SELECT 1 FROM direct WHERE recipient=:me) AS received,
   EXISTS(SELECT 1 FROM peer_blocks WHERE owner=:me) AS ownBlocks,
   EXISTS(SELECT 1 FROM social_alerts WHERE recipient=:me) OR
    EXISTS(SELECT 1 FROM social_stars WHERE recipient=:me) AS hasSignals,
   (${latestSQL}) AS latest
   FROM members a LEFT JOIN portraits av ON av.id=a.id
   LEFT JOIN nt104_keys k ON k.uid=a.id
   LEFT JOIN exit_requests e ON e.uid=a.id
   LEFT JOIN activity t ON t.uid=a.id AND t.day=:day
   WHERE a.id=:me`,{me,day})
}

 function query(job){
  const {op,me,day,now,city}=job
  if(op==='feed')return feed(me,job)
  if(op!=='sync')throw Error('Unknown projection')
  const info=projectSync(me,day)
  if(!info)return null
  const flags=get(`SELECT (SELECT v FROM sg_catalog_version) version,
   EXISTS(SELECT 1 FROM sg_agreements WHERE uid=? AND revision=110) agreed`,me)
  const deny=all('SELECT target id FROM peer_blocks WHERE owner=? UNION ALL SELECT owner FROM peer_blocks WHERE target=?',me,me).map(row=>row.id)
  let room
  if(city){
   const after=now-86400000
   const count=get(`SELECT COUNT(*) unread,MIN(time) oldest FROM msgs WHERE peer=? AND id<>? AND retracted=0
     AND seq>COALESCE((SELECT cursor FROM city_room WHERE uid=? AND code=?),0) AND time>?
     AND NOT EXISTS(SELECT 1 FROM peer_blocks WHERE (owner=? AND target=msgs.id) OR (target=? AND owner=msgs.id))
     AND NOT EXISTS(SELECT 1 FROM privileges WHERE uid=msgs.id AND suspended=1)`,-city,me,me,city,after,me,me)
   const last=get(`SELECT r.seq,r.id,r.text,r.time FROM msgs r JOIN members m ON m.id=r.id
     WHERE r.peer=? AND r.time>? AND NOT EXISTS(SELECT 1 FROM privileges WHERE uid=r.id AND suspended=1)
      AND NOT EXISTS(SELECT 1 FROM peer_blocks WHERE (owner=? AND target=r.id) OR (target=? AND owner=r.id))
     ORDER BY r.seq DESC LIMIT 1`,-city,after,me,me)
   room={city,at:now,unread:count.unread,oldest:count.oldest,last}
  }
  return {info,deny,...flags,room}
 }
 return Object.assign(query,{projectSync,feed})
}
module.exports=Object.assign(projections,{visibleAuthor,latestSQL})
