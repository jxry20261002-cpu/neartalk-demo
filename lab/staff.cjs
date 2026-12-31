'use strict'
// Only server-side assignments for pre-existing, bound accounts. No client role claims.
const DAY=86400000
function prune(db,now){
 db.prepare('DELETE FROM events40 WHERE ts<?').run(now-200*DAY)
}
function create(db,settings=process.env){
 const allowed=new Map()
 const eligible=db.prepare(`SELECT 1 FROM members m JOIN users u ON u.id=m.id
  WHERE m.id=? AND m.pw IS NOT NULL AND NOT EXISTS
  (SELECT 1 FROM privileges WHERE uid=m.id AND suspended=1)`)
 const staff=[settings.NT_CN_REVIEW_UID,settings.NT_CN_AUDIT_UID]
 if(staff[0]!==staff[1])staff.forEach((s,i)=>{
  const n=Number(s)
  if(String(n)===s&&Number.isInteger(n)&&n>1&&n<=require('./limits.cjs').maxPeer&&eligible.get(n))allowed.set(n,i?'audit':'review')
 })
 db.exec('CREATE INDEX IF NOT EXISTS cn_events_ts ON events40(ts)')
 const log=db.prepare('INSERT INTO events40 VALUES(?,?,?,?,?)')
 const audit=(actor,op,target=0,ref=0)=>log.run(Date.now(),actor,op,target,ref)
 const role=id=>allowed.has(id)&&eligible.get(id)?allowed.get(id):undefined
 function limited(id,x){
  const scope=role(id),op=x.action,k=x.id
  function deny(){audit(id,'scopeDenied');return 403}
  if(!scope)return deny()
  if(op==='snapshot'){
   if(scope==='audit'){
    const events=db.prepare('SELECT ts,actor,op FROM events40 ORDER BY rowid DESC LIMIT 60').all().map(({ts,actor,op})=>({ts,actor,op}))
    audit(id,'auditView')
    return {scope,events}
   }
   const cases=db.prepare("SELECT id,target,ts,reason FROM social_reports WHERE status='pending' AND target<>? ORDER BY ts LIMIT 60").all(id)
   return {scope,cases:cases.map(({id,target,ts,reason})=>({kind:'social',id,target,ts,reason}))}
  }
  if(scope!=='review'||x.kind!=='social'||!Number.isSafeInteger(k)||k<=0||!['details','resolve','remove'].includes(op))return deny()
  // Only the reported public item. Never give review users a private report, account or contact list.
  const q=db.prepare(`SELECT s.content_id,s.target,s.kind,CASE WHEN s.kind='post' THEN p.body ELSE c.body END body,sm.jpeg media
    FROM social_reports s LEFT JOIN social_posts p ON s.kind='post' AND p.id=s.content_id
    LEFT JOIN social_media sm ON sm.post=p.id LEFT JOIN social_comments c ON s.kind='comment' AND c.id=s.content_id
    WHERE s.id=? AND s.status='pending' AND s.target<>? AND s.kind IN ('post','comment')`).get(k,id)
  if(!q)return 404
  if(op==='details'){
   audit(id,'details',q.target,k)
   return {target:q.target,body:q.body,media:q.media?Buffer.from(q.media).toString('base64'):undefined,kind:'image'}
  }
  db.exec('BEGIN IMMEDIATE')
  try{
   const ok=db.prepare("UPDATE social_reports SET status='resolved' WHERE id=? AND target=? AND content_id=? AND kind=? AND status='pending'").run(k,q.target,q.content_id,q.kind)
   if(!ok.changes){db.exec('ROLLBACK');return 409}
   if(op==='remove'){
    const table=q.kind==='post'?'social_posts':'social_comments'
    const changed=db.prepare('UPDATE '+table+' SET hidden=1 WHERE id=? AND author=?').run(q.content_id,q.target)
    if(!changed.changes){db.exec('ROLLBACK');return 409}
   }
   audit(id,op,q.target,k)
   db.exec('COMMIT')
   return {ok:true}
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 return {role,limited,audit}
}
module.exports={create,prune}
