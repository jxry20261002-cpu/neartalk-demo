'use strict'
const DAY=86400000
// Keep already hidden media for a full grace period from first observation.
// Pending reports about the post or any of its comments override reclamation.
function maintainContent(db,now){
 const run=(sql,...args)=>db.prepare(sql).run(...args)
 db.exec('BEGIN IMMEDIATE')
 try{
  run('DELETE FROM msgs WHERE seq IN (SELECT seq FROM msgs WHERE peer IN (0,-1) AND time<=? ORDER BY time LIMIT 500)',now-DAY)
  run('DELETE FROM room_media WHERE ts<=?',now-DAY)
  run('DELETE FROM group_sends WHERE ts<?',now-DAY)
  run('INSERT OR IGNORE INTO media_retire SELECT m.post,? FROM social_media m JOIN social_posts p ON p.id=m.post WHERE p.hidden=1',now)
  run('DELETE FROM media_retire WHERE NOT EXISTS(SELECT 1 FROM social_posts p WHERE p.id=post AND p.hidden=1)')
  run(`DELETE FROM social_media WHERE post IN (
    SELECT r.post FROM media_retire r WHERE r.since<=?
    AND NOT EXISTS(SELECT 1 FROM social_reports s WHERE s.status='pending' AND
      ((s.kind='post' AND s.content_id=r.post) OR (s.kind='comment' AND s.content_id IN
       (SELECT id FROM social_comments WHERE post=r.post)))) LIMIT 100)`,now-7*DAY)
  run('DELETE FROM media_retire WHERE post NOT IN (SELECT post FROM social_media)')
  db.exec('COMMIT')
 }catch(e){db.exec('ROLLBACK');throw e}
}
function trend(db,storage,now){
 const day=Math.floor((now+28800000)/DAY)
 for(const item of storage){
  db.prepare('INSERT OR IGNORE INTO media_usage(bucket,kind,bytes) VALUES(?,?,?)').run(day,item.key,item.used)
  const base=db.prepare('SELECT bytes FROM media_usage WHERE bucket=? AND kind=?').get(day-7,item.key)
  if(base){
   item.weekGrowth=item.used-base.bytes
   if(item.weekGrowth>0)item.daysLeft=Math.max(0,Math.ceil((item.cap-item.used)*7/item.weekGrowth))
  }
  if(item.key==='social_media')item.retained=db.prepare('SELECT COALESCE(SUM(m.raw_bytes),0) n FROM social_media m JOIN social_posts p ON p.id=m.post WHERE p.hidden=1').get().n
 }
 db.prepare('DELETE FROM media_usage WHERE bucket<?').run(day-7)
}
module.exports={maintainContent,trend}
