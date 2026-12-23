'use strict'
const {DatabaseSync}=require('node:sqlite'),fs=require('node:fs'),c=require('node:crypto')
process.umask(0o077)
const [cmd,...args]=process.argv.slice(2)
const db=new DatabaseSync('nt9.db')
db.exec('PRAGMA busy_timeout=5000')
const run=(s,...v)=>db.prepare(s).run(...v),get=(s,...v)=>db.prepare(s).get(...v),all=(s,...v)=>db.prepare(s).all(...v)
const review=()=>require('./review.cjs').createReview(db,process.env.NT_CFG||(__dirname+'/'))
const show=v=>console.log(JSON.stringify(v,null,2))
const integer=x=>{if(!/^\d+$/.test(x||'')||!Number.isSafeInteger(Number(x))||Number(x)<1)throw Error('请输入正整数');return Number(x)}
function uid(){const id=integer(args[0]);if(!get('SELECT id FROM members WHERE id=?',id))throw Error('账号不存在');return id}
db.exec('CREATE TABLE IF NOT EXISTS admin_audit(id INTEGER PRIMARY KEY,command TEXT NOT NULL,target INTEGER,ts INTEGER NOT NULL)')
const audited=new Set(['resolve','hide-post','hide-comment','resolve-content','grant','revoke','suspend','resume','review-approve','review-reject','invite','revoke-invite'])
try{
 switch(cmd){
 case 'review-list':{
  review().expire()
  show(all("SELECT j.id,j.owner,m.login,j.kind,j.target,j.ts,j.status,j.body,length(j.jpeg) AS bytes FROM review_jobs j LEFT JOIN members m ON m.id=j.owner WHERE j.status='pending' ORDER BY j.id LIMIT 200"));break
 }
 case 'review-export':{
  const id=integer(args[0]);review().expire()
  const j=get("SELECT jpeg FROM review_jobs WHERE id=? AND status='pending'",id)
  if(!j?.jpeg)throw Error('审核图片不存在')
  const name='review-'+id+'.jpg'
  fs.writeFileSync(name,j.jpeg,{mode:0o600,flag:'wx'});console.log(process.cwd()+'/'+name);break
 }
 case 'review-approve':case 'review-reject':{
  const id=integer(args[0]);show(review().decide(id,cmd==='review-approve'))
  try{fs.unlinkSync('review-'+id+'.jpg')}catch{}
  break
 }
 case 'review-events':{
  review().expire();show(all('SELECT id,owner,field,category,ts FROM review_text_events ORDER BY id DESC LIMIT 100'));break
 }
 case 'review-words':show(review().rules().map(([category,word])=>({category,word})));break
 case 'stats':{
  const day=new Date(Date.now()+8*3600000).toISOString().slice(0,10)
  const count=(sql,...a)=>get(sql,...a).n
  show({users:count('SELECT COUNT(*) n FROM members'),activeToday:count('SELECT COUNT(*) n FROM usage_day WHERE day=? AND ms>0',day),messages:count('SELECT COUNT(*) n FROM direct'),posts:count('SELECT COUNT(*) n FROM social_posts WHERE hidden=0'),pendingReports:count("SELECT COUNT(*) n FROM moderation WHERE status='pending'")+count("SELECT COUNT(*) n FROM social_reports WHERE status='pending'"),blockedTextToday:count('SELECT COUNT(*) n FROM review_text_events WHERE ts>=?',Math.floor((Date.now()+8*3600000)/86400000)*86400000-8*3600000)});break
 }
 case 'audit':show(all('SELECT command,target,ts FROM admin_audit ORDER BY id DESC LIMIT 100'));break
 case 'users':
  show(all('SELECT m.id,m.login,m.age,m.visible,COALESCE(p.suspended,0) AS suspended,COALESCE(p.until_ms,0) AS vip_until FROM members m LEFT JOIN privileges p ON p.uid=m.id ORDER BY m.id').map(r=>({...r,vip_until:r.vip_until?new Date(r.vip_until).toISOString():null})));break
 case 'reports':
  show(all('SELECT r.id,r.author,a.login AS reporter,r.target,b.login AS reported,r.reason,r.note,r.ts,r.status FROM moderation r LEFT JOIN members a ON a.id=r.author LEFT JOIN members b ON b.id=r.target ORDER BY r.id DESC').map(r=>({...r,ts:new Date(r.ts).toISOString()})));break
 case 'resolve':{
  const n=integer(args[0]),status=args[1]
  if(!['resolved','dismissed'].includes(status))throw Error('请选择 resolved 或 dismissed')
  if(!run('UPDATE moderation SET status=? WHERE id=?',status,n).changes)throw Error('举报不存在')
  console.log('OK');break
 }
 case 'content-reports':
  show(all("SELECT r.*,m.login AS reported,CASE WHEN r.kind='post' THEN (SELECT body FROM social_posts WHERE id=r.content_id) ELSE (SELECT body FROM social_comments WHERE id=r.content_id) END AS body FROM social_reports r LEFT JOIN members m ON m.id=r.target ORDER BY r.id DESC").map(r=>({...r,ts:new Date(r.ts).toISOString()})));break
 case 'hide-post':case 'hide-comment':{
  const n=integer(args[0]),table=cmd==='hide-post'?'social_posts':'social_comments'
  if(!run('UPDATE '+table+' SET hidden=1 WHERE id=?',n).changes)throw Error('内容不存在')
  console.log('OK');break
 }
 case 'resolve-content':{
  const n=integer(args[0]),status=args[1]
  if(!['resolved','dismissed'].includes(status))throw Error('请选择 resolved 或 dismissed')
  if(!run('UPDATE social_reports SET status=? WHERE id=?',status,n).changes)throw Error('举报不存在')
  console.log('OK');break
 }
 case 'grant':{
  const id=uid(),days=integer(args[1]);if(days>365)throw Error('单次最多365天')
  const start=Math.max(Date.now(),get('SELECT until_ms FROM privileges WHERE uid=?',id)?.until_ms||0),until=start+days*86400000
  run('INSERT INTO privileges(uid,until_ms) VALUES(?,?) ON CONFLICT(uid) DO UPDATE SET until_ms=excluded.until_ms',id,until)
  show({id,until:new Date(until).toISOString()});break
 }
 case 'revoke':{
  const id=uid();run('INSERT INTO privileges(uid,until_ms) VALUES(?,0) ON CONFLICT(uid) DO UPDATE SET until_ms=0',id);console.log('OK');break
 }
 case 'suspend':case 'resume':{
  const id=uid(),value=cmd==='suspend'?1:0
  db.exec('BEGIN IMMEDIATE')
  run('INSERT INTO privileges(uid,suspended) VALUES(?,?) ON CONFLICT(uid) DO UPDATE SET suspended=excluded.suspended',id,value)
  if(value)run('UPDATE members SET session=NULL WHERE id=?',id)
  db.exec('COMMIT');console.log('OK');break
 }
 case 'invite':{
  const now=Date.now()
  db.exec('BEGIN IMMEDIATE')
  try{
   run('DELETE FROM invites094 WHERE expires<=?',now)
   const id=Array.from({length:20},(_,i)=>i+1).find(i=>!get('SELECT id FROM members WHERE id=?',i)&&!get('SELECT slot FROM invites094 WHERE slot=?',i))
   if(!id)throw Error('暂无可用名额。请检查 invites 或 users（上限20人）')
   let code,digest
   do{code=String(c.randomInt(10000000000)).padStart(10,'0');digest=c.createHash('sha256').update('invite094:'+code).digest('hex')}while(get('SELECT slot FROM invites094 WHERE digest=?',digest))
   run('INSERT INTO invites094(slot,digest,expires) VALUES(?,?,?)',id,digest,now+15*60000)
   db.exec('COMMIT')
   console.log('邀请码 · 15分钟内有效 · 一次性使用')
   console.log(code);break
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 case 'invites':
  show(all('SELECT slot,expires FROM invites094 WHERE expires>? ORDER BY slot',Date.now()).map(r=>({...r,expires:new Date(r.expires).toISOString()})));break
 case 'revoke-invite':{
  const id=integer(args[0]);run('DELETE FROM invites094 WHERE slot=?',id);console.log('OK');break
 }
 default:console.log('stats | audit | users | reports | resolve 举报ID resolved/dismissed | grant 用户ID 天数 | revoke 用户ID | suspend 用户ID | resume 用户ID | invite | invites | revoke-invite 槽位 | content-reports | hide-post ID | hide-comment ID | resolve-content ID resolved/dismissed | review-list | review-export ID | review-approve ID | review-reject ID | review-events | review-words')
 }
 if(audited.has(cmd)){
  run('INSERT INTO admin_audit(command,target,ts) VALUES(?,?,?)',cmd,cmd==='invite'?null:/^\d+$/.test(args[0]||'')?Number(args[0]):null,Date.now())
  run('DELETE FROM admin_audit WHERE id NOT IN (SELECT id FROM admin_audit ORDER BY id DESC LIMIT 10000)')
 }
}catch(e){console.error(e.message);process.exitCode=1}finally{db.close()}
