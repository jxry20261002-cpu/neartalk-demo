'use strict'
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto'),{DatabaseSync}=require('node:sqlite'),{execFile}=require('node:child_process')
process.umask(0o077)
const cfg=process.env.NT_CFG||'/opt/neartalk09/',port=Number(process.env.NT_DASH_PORT||18709)
const cred='dashboard-auth.json',rulesFile=path.resolve('dashboard-words.json')
const random=()=>crypto.randomBytes(32).toString('hex')
function atomic(file,obj){const t=file+'.'+random()+'.tmp';try{fs.writeFileSync(t,JSON.stringify(obj),{mode:0o600,flag:'wx'});fs.renameSync(t,file)}finally{try{fs.unlinkSync(t)}catch{}}}
if(process.argv[2]==='setup'){
 const password=crypto.randomBytes(18).toString('base64url'),salt=random()
 atomic(cred,{salt,hash:crypto.scryptSync(password,salt,64).toString('hex')})
 console.log('管理员账号: admin\n管理员密码: '+password+'\n仅自行保存；不要截图或发给他人。')
 process.exit(0)
}
const auth=JSON.parse(fs.readFileSync(cred,'utf8'))
if(!/^[a-f0-9]{64}$/.test(auth.salt)||!/^[a-f0-9]{128}$/.test(auth.hash))throw Error('Invalid admin credential')
if(!fs.existsSync('nt9.db'))throw Error('Database missing')
const db=new DatabaseSync('nt9.db')
db.exec('PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS admin_audit(id INTEGER PRIMARY KEY,command TEXT NOT NULL,target INTEGER,ts INTEGER NOT NULL)')
const review=require('./review.cjs').createReview(db,cfg,rulesFile)
const run=(s,...a)=>db.prepare(s).run(...a),get=(s,...a)=>db.prepare(s).get(...a),all=(s,...a)=>db.prepare(s).all(...a)
const html=fs.readFileSync(path.join(__dirname,'dashboard.html'))
const err=(message,status=400)=>Object.assign(Error(message),{status})
const idOf=v=>{if(!Number.isSafeInteger(v)||v<1)throw err('无效编号');return v}
const audit=(cmd,id=null)=>{run('INSERT INTO admin_audit(command,target,ts) VALUES(?,?,?)',cmd,id,Date.now());run('DELETE FROM admin_audit WHERE id NOT IN (SELECT id FROM admin_audit ORDER BY id DESC LIMIT 10000)')}
const transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const v=fn();db.exec('COMMIT');return v}catch(e){db.exec('ROLLBACK');throw e}}
const sessions=new Map();let failed=[],lastBackup=0,backupRunning=false
const validHost=h=>['localhost:'+port,'127.0.0.1:'+port].includes(h)
const token=q=>String(q.headers.cookie||'').match(/(?:^|;\s*)ntadmin=([a-f0-9]{64})(?:;|$)/)?.[1]
function session(q){const k=token(q),s=sessions.get(k);if(!s)return null;if(s.expires<=Date.now()||s.idle<=Date.now()){sessions.delete(k);return null} s.idle=Date.now()+30*60000;return s}
function response(r,status,value,headers={}){r.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'",...headers});r.end(typeof value==='string'||Buffer.isBuffer(value)?value:JSON.stringify(value))}
async function body(q){if(q.headers['content-type']!=='application/json')throw err('请求格式',415);let b=[],n=0;for await(const chunk of q){n+=chunk.length;if(n>128*1024)throw err('请求过大',413);b.push(chunk)}try{return JSON.parse(Buffer.concat(b).toString('utf8'))}catch{throw err('JSON 错误')}}
const count=(sql,...args)=>get(sql,...args).n
const backupList=()=>{try{return fs.readdirSync('auto-backups').filter(n=>/^nt9-[0-9TZ-]+\.db$/.test(n)).sort().reverse().slice(0,7).map(n=>({name:n,bytes:fs.statSync(path.join('auto-backups',n)).size}))}catch(e){if(e.code==='ENOENT')return [];throw e}}
function customRules(){try{return JSON.parse(fs.readFileSync(rulesFile,'utf8'))}catch(e){if(e.code==='ENOENT')return {};throw e}}
function dashboard(){
 const day=new Date(Date.now()+8*3600000).toISOString().slice(0,10)
 return {stats:{users:count('SELECT count(*) n FROM members'),active:count('SELECT count(*) n FROM usage_day WHERE day=? AND ms>0',day),messages:count('SELECT count(*) n FROM direct'),posts:count('SELECT count(*) n FROM social_posts WHERE hidden=0'),reports:count("SELECT count(*) n FROM moderation WHERE status='pending'")+count("SELECT count(*) n FROM social_reports WHERE status='pending'"),words:review.summary().words},
 users:all('SELECT m.id,m.login,m.age,m.visible,coalesce(p.suspended,0) suspended,coalesce(p.until_ms,0) until_ms,coalesce(u.ms,0) used FROM members m LEFT JOIN privileges p ON m.id=p.uid LEFT JOIN usage_day u ON u.uid=m.id AND u.day=? ORDER BY m.id LIMIT 200',day),
 reports:all('SELECT id,author,target,reason,note,ts,status FROM moderation ORDER BY id DESC LIMIT 100'),
 content:all("SELECT r.id,r.author,r.target,r.reason,r.note,r.ts,r.status,r.kind,r.content_id,CASE WHEN r.kind='post' THEN (SELECT body FROM social_posts WHERE id=r.content_id) ELSE (SELECT body FROM social_comments WHERE id=r.content_id) END body FROM social_reports r ORDER BY r.id DESC LIMIT 100"),
 events:all('SELECT id,owner,field,category,ts FROM review_text_events ORDER BY id DESC LIMIT 100'),
 audit:all('SELECT command,target,ts FROM admin_audit ORDER BY id DESC LIMIT 100'),invites:all('SELECT slot,expires FROM invites094 WHERE expires>? ORDER BY slot',Date.now()),rules:customRules(),backups:backupList(),backupRunning}
}
async function act(x){
 if(!x||typeof x!=='object')throw err('请求错误')
 const cmd=x.action
 if(cmd==='rules'){
  const category=String(x.category||'').trim(),word=String(x.word||'').trim()
  if(!category||category.length>40||['__proto__','constructor','prototype'].includes(category)||word.length>100||!word||!['add','remove'].includes(x.mode))throw err('请输入有效类别和词语')
  const data=customRules(),list=Object.hasOwn(data,category)?data[category]:[]
  if(!Array.isArray(list))throw err('词库格式')
  Object.defineProperty(data,category,{value:x.mode==='add'?[...new Set([...list,word])]:list.filter(w=>w!==word),enumerable:true,configurable:true,writable:true})
  if(!data[category].length)delete data[category]
  const candidate=rulesFile+'.validate-'+random()
  try{
   fs.writeFileSync(candidate,JSON.stringify(data),{mode:0o600,flag:'wx'})
   const tmp=new DatabaseSync(':memory:')
   try{require('./review.cjs').createReview(tmp,cfg,candidate).summary()}finally{tmp.close()}
   fs.renameSync(candidate,rulesFile)
  }finally{try{fs.unlinkSync(candidate)}catch{}}
  audit('dashboard:rules-'+x.mode);return {ok:true}
 }
 if(cmd==='backup'){
  if(backupRunning||Date.now()-lastBackup<60000)throw err('备份正在运行或操作过于频繁',429)
  backupRunning=true;lastBackup=Date.now()
  return await new Promise((resolve,reject)=>execFile(process.execPath,[path.join(__dirname,'backup.cjs')],{timeout:120000},(e)=>{backupRunning=false;if(e)return reject(err('备份失败',500));try{audit('dashboard:backup');resolve({ok:true})}catch(e){reject(e)}}))
 }
 if(cmd==='invite')return transaction(()=>{
  const now=Date.now();run('DELETE FROM invites094 WHERE expires<=?',now)
  const slot=Array.from({length:20},(_,i)=>i+1).find(i=>!get('SELECT id FROM members WHERE id=?',i)&&!get('SELECT slot FROM invites094 WHERE slot=?',i))
  if(!slot)throw err('暂无可用内测名额',409)
  let code,digest
  do{code=String(crypto.randomInt(10000000000)).padStart(10,'0');digest=crypto.createHash('sha256').update('invite094:'+code).digest('hex')}while(get('SELECT slot FROM invites094 WHERE digest=?',digest))
  run('INSERT INTO invites094(slot,digest,expires) VALUES(?,?,?)',slot,digest,now+15*60000)
  audit('dashboard:invite',slot);return {ok:true,code,slot,expires:now+15*60000}
 })
 const id=idOf(x.id)
 if(cmd==='revoke-invite')return transaction(()=>{if(!run('DELETE FROM invites094 WHERE slot=?',id).changes)throw err('邀请码已失效或已使用',404);audit('dashboard:revoke-invite',id);return {ok:true}})
 return transaction(()=>{
  if(['suspend','resume','grant','revoke'].includes(cmd)){
   if(!get('SELECT id FROM members WHERE id=?',id))throw err('账号不存在',404)
   if(cmd==='suspend'||cmd==='resume'){
    run('INSERT INTO privileges(uid,suspended) VALUES(?,?) ON CONFLICT(uid) DO UPDATE SET suspended=excluded.suspended',id,cmd==='suspend'?1:0)
    if(cmd==='suspend')run('UPDATE members SET session=NULL WHERE id=?',id)
   }else{
    const days=cmd==='grant'?idOf(x.days):0;if(days>365)throw err('最多365天')
    const until=days?Math.max(Date.now(),get('SELECT until_ms FROM privileges WHERE uid=?',id)?.until_ms||0)+days*86400000:0
    run('INSERT INTO privileges(uid,until_ms) VALUES(?,?) ON CONFLICT(uid) DO UPDATE SET until_ms=excluded.until_ms',id,until)
   }
  }else if(['resolve','dismiss','resolve-content','dismiss-content','hide-content'].includes(cmd)){
   const table=cmd==='resolve'||cmd==='dismiss'?'moderation':'social_reports'
   const row=get('SELECT * FROM '+table+' WHERE id=?',id);if(!row)throw err('举报不存在',404)
   if(cmd==='hide-content'){
    if(!['post','comment'].includes(row.kind))throw err('内容类型错误')
    run('UPDATE '+(row.kind==='post'?'social_posts':'social_comments')+' SET hidden=1 WHERE id=?',row.content_id)
   }
   run('UPDATE '+table+' SET status=? WHERE id=?',cmd.startsWith('dismiss')?'dismissed':'resolved',id)
  }else throw err('操作不存在',404)
  audit('dashboard:'+cmd,id);return {ok:true}
 })
}
const server=http.createServer(async(q,r)=>{
 try{
  if(!validHost(q.headers.host)||q.headers['x-forwarded-host']||q.headers['x-forwarded-for'])return response(r,403,{error:'仅允许本地访问'})
  if(q.method==='GET'&&q.url==='/')return response(r,200,html,{'Content-Type':'text/html; charset=utf-8'})
  if(q.method!=='POST')return response(r,404,{error:'不存在'})
  if(q.headers.origin!=='http://'+q.headers.host)return response(r,403,{error:'来源不允许'})
  if(q.url==='/login'){
   const now=Date.now();failed=failed.filter(t=>t>now-15*60000)
   if(failed.length>=8)return response(r,429,{error:'尝试过多，请15分钟后重试'})
   const x=await body(q)
   const password=typeof x.password==='string'&&x.password.length<=128?x.password:''
   const match=crypto.timingSafeEqual(crypto.scryptSync(password,auth.salt,64),Buffer.from(auth.hash,'hex'))
   if(x.user!=='admin'||!match){failed.push(now);return response(r,401,{error:'账号或密码错误'})}
   failed=[];for(const [k,s] of sessions)if(s.expires<=now||s.idle<=now)sessions.delete(k)
   const old=token(q);if(old)sessions.delete(old)
   while(sessions.size>=4)sessions.delete(sessions.keys().next().value)
   const k=random(),csrf=random();sessions.set(k,{csrf,expires:now+8*3600000,idle:now+30*60000})
   audit('dashboard:login');return response(r,200,{csrf},{'Set-Cookie':'ntadmin='+k+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800'})
  }
  const s=session(q);if(!s)return response(r,401,{error:'请重新登录'})
  if(q.url==='/session')return response(r,200,{csrf:s.csrf})
  if(q.headers['x-csrf-token']!==s.csrf)return response(r,403,{error:'请求校验失败'})
  if(q.url==='/logout-others'){const k=token(q);for(const key of sessions.keys())if(key!==k)sessions.delete(key);audit('dashboard:logout-others');return response(r,200,{ok:true})}
  if(q.url==='/logout'){sessions.delete(token(q));return response(r,200,{ok:true},{'Set-Cookie':'ntadmin=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'})}
  if(q.url==='/data')return response(r,200,dashboard())
  if(q.url==='/action')return response(r,200,await act(await body(q)))
  return response(r,404,{error:'不存在'})
 }catch(e){if(!e.status)console.error('dashboard operation failed:',e.message);if(!r.headersSent)response(r,e.status||500,{error:e.status?e.message:'操作失败，请检查后台日志'})}
})
server.requestTimeout=15000;server.headersTimeout=10000;server.maxConnections=20
server.listen(port,'127.0.0.1',()=>console.log('NearTalk admin loopback ready'))
