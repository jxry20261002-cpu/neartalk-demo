'use strict'
const {DatabaseSync}=require('node:sqlite'),fs=require('node:fs'),c=require('node:crypto')
process.umask(0o077)
const [cmd,...args]=process.argv.slice(2)
const db=new DatabaseSync('nt9.db')
db.exec('PRAGMA busy_timeout=5000')
const run=(s,...v)=>db.prepare(s).run(...v),get=(s,...v)=>db.prepare(s).get(...v),all=(s,...v)=>db.prepare(s).all(...v)
const show=v=>console.log(JSON.stringify(v,null,2))
const integer=x=>{if(!/^\d+$/.test(x||'')||!Number.isSafeInteger(Number(x))||Number(x)<1)throw Error('请输入正整数');return Number(x)}
function uid(){const id=integer(args[0]);if(!get('SELECT id FROM members WHERE id=?',id))throw Error('账号不存在');return id}
try{
 switch(cmd){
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
 default:console.log('users | reports | resolve 举报ID resolved/dismissed | grant 用户ID 天数 | revoke 用户ID | suspend 用户ID | resume 用户ID | invite | invites | revoke-invite 槽位')
 }
}catch(e){console.error(e.message);process.exitCode=1}finally{db.close()}
