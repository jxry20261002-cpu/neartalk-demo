'use strict'
const {DatabaseSync}=require('node:sqlite'),fs=require('node:fs'),c=require('node:crypto'),https=require('node:https'),net=require('node:net')
process.umask(0o077)
const cfg=process.env.NT_CFG||'./'
const ip=fs.readFileSync(cfg+'ip','utf8').trim()
if(!net.isIPv4(ip))throw Error('IPv4')
const gateDigest=fs.readFileSync(cfg+'gate.sha256','utf8').trim()
if(!/^[a-f0-9]{64}$/.test(gateDigest))throw Error('Missing deployment access configuration')
const gateBytes=Buffer.from(gateDigest,'hex')
function gateOk(header){
 return typeof header==='string'&&/^[a-f0-9]{64}$/.test(header)&&c.timingSafeEqual(c.createHash('sha256').update(header).digest(),gateBytes)
}

const cert=fs.readFileSync(cfg+'cert'),key=fs.readFileSync(cfg+'key')
const pin=new c.X509Certificate(cert).fingerprint256.replaceAll(':','').toLowerCase()
const random=()=>c.randomBytes(16).toString('hex'),hash=v=>c.createHash('sha256').update(v).digest('hex')
const db=new DatabaseSync('nt9.db')
db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;
CREATE TABLE IF NOT EXISTS members(id INTEGER PRIMARY KEY,login TEXT UNIQUE,salt TEXT,pw BLOB,session TEXT,expires INTEGER,age INTEGER,visible INTEGER DEFAULT 1,face TEXT,gender TEXT,bio TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS chat(id INTEGER PRIMARY KEY,author INTEGER,body TEXT,ts INTEGER);
CREATE TABLE IF NOT EXISTS portraits(id INTEGER PRIMARY KEY,rev TEXT,jpeg TEXT);
CREATE TABLE IF NOT EXISTS blocks(id INTEGER PRIMARY KEY);
CREATE TABLE IF NOT EXISTS reports(id INTEGER PRIMARY KEY,author INTEGER,target INTEGER,ts INTEGER);
CREATE TABLE IF NOT EXISTS direct(id INTEGER PRIMARY KEY,sender INTEGER NOT NULL,recipient INTEGER NOT NULL,body TEXT NOT NULL,ts INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS chat_visibility(owner INTEGER NOT NULL,peer INTEGER NOT NULL,through_id INTEGER NOT NULL DEFAULT 0,revision INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(owner,peer));
CREATE TABLE IF NOT EXISTS chat_pins(owner INTEGER NOT NULL,peer INTEGER NOT NULL,pinned_at INTEGER NOT NULL,PRIMARY KEY(owner,peer));
CREATE TABLE IF NOT EXISTS chat_deleted(owner INTEGER NOT NULL,message_id INTEGER NOT NULL,PRIMARY KEY(owner,message_id));
CREATE INDEX IF NOT EXISTS direct_pair ON direct(sender,recipient,id);
CREATE INDEX IF NOT EXISTS direct_inbox ON direct(recipient,sender,id);
CREATE TABLE IF NOT EXISTS peer_blocks(owner INTEGER,target INTEGER,PRIMARY KEY(owner,target));
CREATE TABLE IF NOT EXISTS read_marks(owner INTEGER,peer INTEGER,last INTEGER,PRIMARY KEY(owner,peer));
CREATE TABLE IF NOT EXISTS usage_day(uid INTEGER,day TEXT,ms INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(uid,day));
CREATE TABLE IF NOT EXISTS privileges(uid INTEGER PRIMARY KEY,until_ms INTEGER NOT NULL DEFAULT 0,suspended INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS moderation(id INTEGER PRIMARY KEY,author INTEGER,target INTEGER,reason TEXT,note TEXT,ts INTEGER,status TEXT NOT NULL DEFAULT 'pending');
CREATE TABLE IF NOT EXISTS migration093(done INTEGER PRIMARY KEY);
CREATE TABLE IF NOT EXISTS invites094(slot INTEGER PRIMARY KEY,digest TEXT NOT NULL UNIQUE,expires INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS member_session ON members(session);
CREATE TABLE IF NOT EXISTS follows(owner INTEGER NOT NULL,target INTEGER NOT NULL,PRIMARY KEY(owner,target));
CREATE TABLE IF NOT EXISTS social_posts(id INTEGER PRIMARY KEY,author INTEGER NOT NULL,body TEXT NOT NULL,ts INTEGER NOT NULL,hidden INTEGER NOT NULL DEFAULT 0,nonce TEXT NOT NULL,UNIQUE(author,nonce));
CREATE TABLE IF NOT EXISTS social_media(post INTEGER PRIMARY KEY,jpeg BLOB NOT NULL,raw_bytes INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS social_likes(post INTEGER NOT NULL,uid INTEGER NOT NULL,PRIMARY KEY(post,uid));
CREATE TABLE IF NOT EXISTS social_comments(id INTEGER PRIMARY KEY,post INTEGER NOT NULL,author INTEGER NOT NULL,body TEXT NOT NULL,ts INTEGER NOT NULL,hidden INTEGER NOT NULL DEFAULT 0,nonce TEXT NOT NULL,UNIQUE(author,nonce));
CREATE TABLE IF NOT EXISTS social_reports(id INTEGER PRIMARY KEY,author INTEGER NOT NULL,kind TEXT NOT NULL,content_id INTEGER NOT NULL,target INTEGER NOT NULL,reason TEXT NOT NULL,note TEXT NOT NULL,ts INTEGER NOT NULL,status TEXT NOT NULL DEFAULT 'pending');
CREATE INDEX IF NOT EXISTS social_post_author ON social_posts(author,id);
CREATE INDEX IF NOT EXISTS social_comment_post ON social_comments(post,id);
CREATE TABLE IF NOT EXISTS direct_voice(message_id INTEGER PRIMARY KEY REFERENCES direct(id) ON DELETE CASCADE,audio BLOB NOT NULL,raw_bytes INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS direct_media(message_id INTEGER PRIMARY KEY REFERENCES direct(id) ON DELETE CASCADE,jpeg BLOB NOT NULL,raw_bytes INTEGER NOT NULL);
`)
const run=(s,...a)=>db.prepare(s).run(...a),get=(s,...a)=>db.prepare(s).get(...a),all=(s,...a)=>db.prepare(s).all(...a)
if(!get('SELECT done FROM migration093 WHERE done=1')){
 db.exec(`BEGIN IMMEDIATE;
 INSERT INTO direct(id,sender,recipient,body,ts) SELECT id,author,3-author,body,ts FROM chat WHERE author IN (1,2);
 INSERT OR IGNORE INTO peer_blocks SELECT id,3-id FROM blocks WHERE id IN (1,2);
 INSERT INTO moderation(author,target,reason,note,ts) SELECT author,target,'其他','旧版举报',ts FROM reports;
 INSERT INTO migration093 VALUES(1);COMMIT;`)
}
// Idempotent migration: existing messages remain text and keep their IDs.
const cols=all('PRAGMA table_info(direct)').map(r=>r.name)
db.exec('BEGIN IMMEDIATE')
try{
 if(!all('PRAGMA table_info(members)').some(m=>m.name==='nickname'))db.exec("ALTER TABLE members ADD COLUMN nickname TEXT NOT NULL DEFAULT ''")
 if(!cols.includes('kind'))db.exec("ALTER TABLE direct ADD COLUMN kind TEXT NOT NULL DEFAULT 'text'")
 if(!cols.includes('client_id'))db.exec('ALTER TABLE direct ADD COLUMN client_id TEXT')
 if(!cols.includes('recalled'))db.exec('ALTER TABLE direct ADD COLUMN recalled INTEGER NOT NULL DEFAULT 0')
 if(!cols.includes('content_hash'))db.exec('ALTER TABLE direct ADD COLUMN content_hash TEXT')
 db.exec('CREATE UNIQUE INDEX IF NOT EXISTS direct_nonce ON direct(sender,client_id); CREATE INDEX IF NOT EXISTS direct_sender_ts ON direct(sender,ts); COMMIT')
}catch(e){db.exec('ROLLBACK');throw e}
const review=require('./review.cjs').createReview(db,cfg)
const imageReviewMode=fs.existsSync(cfg+'image-review-mode')?fs.readFileSync(cfg+'image-review-mode','utf8').trim():'off'
if(!['off','manual'].includes(imageReviewMode))throw Error('Invalid image review mode')
const manualImages=imageReviewMode==='manual'
review.expire();setInterval(()=>{try{review.expire()}catch{}},3600000).unref()
const MAX_PHOTO=128*1024, PAGE=40
function jpegBytes(value){
 if(typeof value!=='string'||value.length>Math.ceil(MAX_PHOTO/3)*4||!/^[/]9j[/][a-zA-Z0-9+/]+=*$/.test(value))return null
 const b=Buffer.from(value,'base64')
 if(b.length<100||b.length>MAX_PHOTO||b.toString('base64')!==value||b.readUInt16BE(0)!==0xffd8||b.readUInt16BE(b.length-2)!==0xffd9)return null
 // Bound decoded dimensions before storage; only ordinary baseline/progressive JPEG.
 let at=2
 while(at+4<b.length){
  if(b[at++]!==255)return null
  while(at<b.length&&b[at]===255)at++
  const mark=b[at++]
  if(mark===0xda||mark===0xd9||at+2>b.length)return null
  const len=b.readUInt16BE(at)
  if(len<2||at+len>b.length)return null
  if(mark===0xc0||mark===0xc2){
   if(len<8||b[at+2]!==8)return null
   const height=b.readUInt16BE(at+3),width=b.readUInt16BE(at+5)
   return width>=1&&height>=1&&width<=1024&&height<=1024&&width*height<=1048576?b:null
  }
  at+=len
 }
 return null
}
// Visibility is per authenticated viewer; never delete another participant's history.
const visibleSQL=' NOT EXISTS (SELECT 1 FROM chat_deleted h WHERE h.owner=? AND h.message_id=d.id) AND NOT EXISTS (SELECT 1 FROM chat_visibility c WHERE c.owner=? AND c.peer=CASE WHEN d.sender=c.owner THEN d.recipient ELSE d.sender END AND d.id<=c.through_id)'
const revision=(id,peer)=>get('SELECT revision FROM chat_visibility WHERE owner=? AND peer=?',id,peer)?.revision||0
function page(id,peer,before){
 const rows=all("SELECT id,sender=? AS mine,CASE WHEN recalled>0 THEN '[消息已撤回]' ELSE body END AS body,ts,CASE WHEN recalled>0 THEN 'text' ELSE kind END AS kind,recalled,CASE WHEN sender=? THEN client_id ELSE NULL END AS clientId FROM direct d WHERE ((sender=? AND recipient=?) OR (sender=? AND recipient=?)) AND id<? AND "+visibleSQL+" ORDER BY id DESC LIMIT ?",id,id,id,peer,peer,id,before,id,id,PAGE+1)
 return {messages:rows.slice(0,PAGE).reverse(),hasMore:rows.length>PAGE,chatRevision:revision(id,peer),peerRead:get('SELECT last FROM read_marks WHERE owner=? AND peer=?',peer,id)?.last||0}
}
const pos=new Map(),seen=new Map(),last=new Map(),ticks=new Map()
const reqIP=new Map(),reqGlobal=new Map(),reqMember=new Map(),authIP=new Map(),authName=new Map(),authGlobal=new Map()
const windows=[reqIP,reqGlobal,reqMember,authIP,authName,authGlobal]
function take(map,key,limit,period){
 const now=Date.now();let w=map.get(key)
 if(!w||w.end<=now){
  if(map.size>=2048&&!map.has(key))return false
  w={n:0,end:now+period};map.set(key,w)
 }
 if(w.n>=limit)return false
 w.n++;return true
}

const faces=['🌸','🧢','🎧','🐱','🌻','🏀'], reasons=['骚扰','诈骗','不当内容','冒充他人','其他']
const code=n=>'NT9:'+ip+':'+pin+':'+n
fs.writeFileSync('address',code('0'.repeat(32))+'\n')
const member=id=>get('SELECT * FROM members WHERE id=?',id)
const suspended=id=>!!get('SELECT suspended FROM privileges WHERE uid=?',id)?.suspended
const blocked=(a,b)=>!!get('SELECT 1 FROM peer_blocks WHERE (owner=? AND target=?) OR (owner=? AND target=?)',a,b,b,a)
function clean(){
 const now=Date.now()
 for(const [id,p] of pos)if(p.until<=now)pos.delete(id)
 for(const map of windows)for(const [k,w] of map)if(w.end<=now)map.delete(k)
}
setInterval(clean,10000).unref()
const displayName=m=>m?.nickname||m?.login||'已注销用户'
function publicInfo(m,x){
 const pic=get('SELECT * FROM portraits WHERE id=?',m.id)
 return {id:m.id,rev:pic?.rev,jpeg:pic&&!(Array.isArray(x.known)&&x.known.includes(m.id+':'+pic.rev))?pic.jpeg:undefined,name:displayName(m),age:m.visible?m.age:null,face:m.face,gender:m.gender,bio:m.bio}}
function distance(a,b){
 if(!a||!b)return null
 const d=Math.PI/180
 const km=12742*Math.asin(Math.min(1,Math.sqrt(Math.sin((a[0]-b[0])*d/2)**2+Math.cos(a[0]*d)*Math.cos(b[0]*d)*Math.sin((a[1]-b[1])*d/2)**2)))
 return [2,5,10,15,20].find(n=>km<=n)||null
}
const dateKey=n=>new Date(n+8*3600000).toISOString().slice(0,10)
function quota(id,now,active){
 const day=dateKey(now),prior=ticks.get(id)
 if(prior&&now-prior<=10000&&now>=prior){
  const midnight=Math.floor((now+8*3600000)/86400000)*86400000-8*3600000
  const delta=now-Math.max(prior,midnight)
  if(delta>0)run('INSERT INTO usage_day(uid,day,ms) VALUES(?,?,?) ON CONFLICT(uid,day) DO UPDATE SET ms=MIN(3600000,ms+excluded.ms)',id,day,delta)
 }
 if(active)ticks.set(id,now);else ticks.delete(id)
 const ms=get('SELECT ms FROM usage_day WHERE uid=? AND day=?',id,day)?.ms||0
 const until=get('SELECT until_ms FROM privileges WHERE uid=?',id)?.until_ms||0
 return {day,left:Math.ceil((3600000-ms)/1000),vip:until>now,until}
}
// Root-installed release manifest; only the exact preapproved APK can be published.
const MAX_APK=8*1024*1024
const releaseAttempts=new Map(),releaseGlobal=new Map()
windows.push(releaseAttempts,releaseGlobal)
function releasePlan(){
 try{
  const p=JSON.parse(fs.readFileSync(cfg+'release-plan.json','utf8'))
  if(!Number.isSafeInteger(p.code)||p.code<20||p.code>2147483647||typeof p.name!=='string'||!/^\d+\.\d+\.\d+$/.test(p.name)||!Number.isInteger(p.size)||p.size<1||p.size>MAX_APK||typeof p.sha256!=='string'||! /^[a-f0-9]{64}$/.test(p.sha256)||typeof p.notes!=='string'||p.notes.length>500)return null
  return p
 }catch{return null}
}
function releasePath(p){return 'release-'+p.sha256+'.apk'}
function releaseBytes(p){
 try{
  const path=releasePath(p)
  if(fs.statSync(path).size!==p.size)return null
  const b=fs.readFileSync(path)
  return b.length===p.size&&hash(b)===p.sha256?b:null
 }catch{return null}
}
function publishAllowed(code,p){
 try{
  if(typeof code!=='string'||!/^\d{10}$/.test(code))return false
  const permit=JSON.parse(fs.readFileSync(cfg+'release-permit.json','utf8'))
  return permit.sha256===p.sha256&&permit.expires>Date.now()&&typeof permit.digest==='string'&&/^[a-f0-9]{64}$/.test(permit.digest)&&c.timingSafeEqual(Buffer.from(hash('release:'+code),'hex'),Buffer.from(permit.digest,'hex'))
 }catch{return false}
}
function releaseMember(token){
 const m=get('SELECT id FROM members WHERE session=? AND expires>?',hash(token),Date.now())
 return m&&!suspended(m.id)?m:null
}
// Invited-member feed, independent of approximate location. All access checks are server-side.
const socialOps=new Set(['feed','profileView','follow','post','postImage','like','comments','comment','deletePost','deleteComment','reportContent'])
const visibleMember=(me,id)=>!!member(id)&&!suspended(id)&&(me===id||!blocked(me,id))
const visiblePost=(me,id)=>{const p=get('SELECT * FROM social_posts WHERE id=? AND hidden=0',id);return p&&visibleMember(me,p.author)?p:null}
function socialPerson(me,id){
 const m=member(id)
 if(!m||!visibleMember(me,id))return null
 const followers=all('SELECT owner FROM follows WHERE target=?',id).filter(r=>visibleMember(me,r.owner)&&visibleMember(id,r.owner)).length
 const following=all('SELECT target FROM follows WHERE owner=?',id).filter(r=>visibleMember(me,r.target)&&visibleMember(id,r.target)).length
 return {id,name:displayName(m),face:m.face,gender:m.gender,age:m.visible?m.age:null,bio:m.bio,following,followers,follows:!!get('SELECT 1 FROM follows WHERE owner=? AND target=?',me,id),followsMe:!!get('SELECT 1 FROM follows WHERE owner=? AND target=?',id,me),online:nowOnline(id)}
}
function nowOnline(id){return Date.now()-(seen.get(id)||0)<12000}
function postView(me,p){
 const author=member(p.author)
 const likes=all('SELECT uid FROM social_likes WHERE post=?',p.id).filter(r=>visibleMember(me,r.uid)).length
 const comments=all('SELECT author FROM social_comments WHERE post=? AND hidden=0',p.id).filter(r=>visibleMember(me,r.author)).length
 return {id:p.id,author:{id:p.author,name:displayName(author),face:author.face},body:p.body,ts:p.ts,mine:p.author===me,image:!!get('SELECT post FROM social_media WHERE post=?',p.id),likes,liked:!!get('SELECT 1 FROM social_likes WHERE post=? AND uid=?',p.id,me),comments}
}
function feed(me,x){
 const before=Number.isSafeInteger(x.before)&&x.before>0?x.before:Number.MAX_SAFE_INTEGER
 const filter=x.filter==='following'?'following':'all'
 const target=Number.isSafeInteger(x.target)&&x.target>0?x.target:0
 if(target&&!visibleMember(me,target))return 403
 const rows=all('SELECT * FROM social_posts WHERE hidden=0 AND id<? ORDER BY id DESC LIMIT 1000',before).filter(p=>visibleMember(me,p.author)&&(!target||p.author===target)&&(filter!=='following'||p.author===me||get('SELECT 1 FROM follows WHERE owner=? AND target=?',me,p.author)))
 const items=rows.slice(0,16).map(p=>postView(me,p))
 return {feed:true,items,hasMore:rows.length>16}
}
function socialHandle(id,x,q,now){
 const op=x.op,dayStart=now-24*3600000
 const nonceOk=typeof x.clientId==='string'&&/^[a-f0-9]{32}$/.test(x.clientId)
 if(op==='feed')return feed(id,x)
 if(op==='profileView'){const p=socialPerson(id,x.target);return p?{profile:p}:403}
 if(op==='follow'){
  const t=x.target
  if(!Number.isSafeInteger(t)||t===id||!visibleMember(id,t)||typeof x.on!=='boolean')return 403
  if(x.on)run('INSERT OR IGNORE INTO follows VALUES(?,?)',id,t);else run('DELETE FROM follows WHERE owner=? AND target=?',id,t)
  return {profile:socialPerson(id,t)}
 }
 if(op==='post'){
  if(!nonceOk||typeof x.text!=='string'||x.text.trim().length<1||x.text.trim().length>500)return 400
  if(review.rejectText(id,'post',x.text,now))return 451
  const jpg=x.jpeg===undefined?null:jpegBytes(x.jpeg)
  if(x.jpeg!==undefined&&!jpg)return 400
  const old=get('SELECT * FROM social_posts WHERE author=? AND nonce=?',id,x.clientId)
  if(old){
   const pic=get('SELECT jpeg FROM social_media WHERE post=?',old.id)
   return old.hidden||old.body!==x.text.trim()||!!pic!==!!jpg||(pic&&hash(pic.jpeg)!==hash(jpg))?409:{post:postView(id,old)}
  }
  const rjob=get("SELECT id FROM review_jobs WHERE owner=? AND kind='post' AND nonce=?",id,x.clientId)
  if(rjob&&!jpg)return 409
  if(jpg&&(manualImages||rjob)&&x.reviewAware!==true)return 426
  if(rjob)return review.queue(id,'post',0,x.clientId,x.text.trim(),jpg,now)
  if(!q.vip&&!q.left)return 402
  if(get('SELECT COUNT(*) n FROM social_posts WHERE author=? AND ts>?',id,dayStart).n>=10||get('SELECT COUNT(*) n FROM social_posts').n>=1000)return 429
  if(jpg&&review.isBanned(jpg))return 451
  if(jpg&&manualImages)return review.queue(id,'post',0,x.clientId,x.text.trim(),jpg,now)
  if(jpg&&(get('SELECT SUM(raw_bytes) n FROM social_media').n||0)+jpg.length>64*1024*1024)return 507
  db.exec('BEGIN IMMEDIATE')
  try{
   const p=Number(run('INSERT INTO social_posts(author,body,ts,nonce) VALUES(?,?,?,?)',id,x.text.trim(),now,x.clientId).lastInsertRowid)
   if(jpg)run('INSERT INTO social_media VALUES(?,?,?)',p,jpg,jpg.length)
   db.exec('COMMIT');return {post:postView(id,get('SELECT * FROM social_posts WHERE id=?',p))}
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 if(op==='deleteComment'){
  const item=get('SELECT * FROM social_comments WHERE id=? AND hidden=0',x.commentId)
  if(!item||item.author!==id)return 403
  run('UPDATE social_comments SET hidden=1 WHERE id=?',item.id);return {ok:true}
 }
 if(op==='reportContent'){
  if(!['post','comment'].includes(x.kind)||!Number.isSafeInteger(x.contentId)||!reasons.includes(x.reason)||typeof x.note!=='string'||x.note.length>200)return 400
  const item=x.kind==='post'?visiblePost(id,x.contentId):get('SELECT * FROM social_comments WHERE id=? AND hidden=0',x.contentId)
  if(!item||item.author===id||!visibleMember(id,item.author)||(x.kind==='comment'&&!visiblePost(id,item.post)))return 403
  if(get('SELECT 1 FROM social_reports WHERE author=? AND kind=? AND content_id=? AND status=?',id,x.kind,x.contentId,'pending'))return {ok:true}
  if(get('SELECT COUNT(*) n FROM social_reports WHERE author=? AND ts>?',id,dayStart).n>=30)return 429
  run('INSERT INTO social_reports(author,kind,content_id,target,reason,note,ts) VALUES(?,?,?,?,?,?,?)',id,x.kind,x.contentId,item.author,x.reason,x.note,now);return {ok:true}
 }
 const p=visiblePost(id,x.postId);if(!p)return 404
 if(op==='postImage'){
  const pic=get('SELECT jpeg FROM social_media WHERE post=?',p.id)
  return pic?{postId:p.id,jpeg:Buffer.from(pic.jpeg).toString('base64')}:404
 }
 if(op==='deletePost'){
  if(p.author!==id)return 403
  run('UPDATE social_posts SET hidden=1 WHERE id=?',p.id);return {ok:true}
 }
 if(op==='like'){
  if(typeof x.on!=='boolean')return 400
  if(x.on)run('INSERT OR IGNORE INTO social_likes VALUES(?,?)',p.id,id);else run('DELETE FROM social_likes WHERE post=? AND uid=?',p.id,id)
  return {post:postView(id,p)}
 }
 if(op==='comment'){
  if(!nonceOk||typeof x.text!=='string'||!x.text.trim()||x.text.trim().length>200)return 400
  if(review.rejectText(id,'comment',x.text,now))return 451
  const old=get('SELECT id,post,body,hidden FROM social_comments WHERE author=? AND nonce=?',id,x.clientId)
  if(old&&(old.post!==p.id||old.body!==x.text.trim()||old.hidden))return 409
  if(!old){
   if(!q.vip&&!q.left)return 402
   if(get('SELECT COUNT(*) n FROM social_comments WHERE author=? AND ts>?',id,dayStart).n>=60||get('SELECT COUNT(*) n FROM social_comments WHERE post=?',p.id).n>=200)return 429
   run('INSERT INTO social_comments(post,author,body,ts,nonce) VALUES(?,?,?,?,?)',p.id,id,x.text.trim(),now,x.clientId)
  }
 }
 if(op==='comments'||op==='comment'){
  const rows=all('SELECT * FROM social_comments WHERE post=? AND hidden=0 ORDER BY id DESC LIMIT 200',p.id).filter(r=>visibleMember(id,r.author)).slice(0,40).reverse()
  return {post:postView(id,p),comments:rows.map(r=>({id:r.id,author:{id:r.author,name:displayName(member(r.author)),face:member(r.author).face},mine:r.author===id,text:r.body,ts:r.ts}))}
 }
 return 400
}
function handle(x,token,addr){
 const now=Date.now(),op=x.op
 if(!x||typeof x!=='object'||x.version!==12)return 426
 if(op==='register'||op==='login'){
  if(!take(authGlobal,'all',40,60000)||!take(authIP,addr,8,60000))return 429
  if(typeof x.name!=='string'||!/^([\p{L}\p{N}_]){2,14}$/u.test(x.name)||typeof x.pass!=='string'||x.pass.length<8||x.pass.length>80)return 400
  let m=get('SELECT * FROM members WHERE login=?',x.name)
  if(op==='register'){
   if(review.rejectText(null,'username',x.name,now))return 451
   if(x.pass.length<10||!/[A-Za-z]/.test(x.pass)||!/[0-9]/.test(x.pass)||!Number.isInteger(x.age)||x.age<18||x.age>110||!faces.includes(x.face)||!['♂','♀',''].includes(x.gender)||x.agree!==true)return 400
   if(typeof x.invite!=='string'||!/^\d{10}$/.test(x.invite))return 410
   db.exec('BEGIN IMMEDIATE')
   try{
    const row=get('SELECT slot FROM invites094 WHERE digest=? AND expires>?',hash('invite094:'+x.invite),now)
    if(!row||member(row.slot)){db.exec('ROLLBACK');return 410}
    if(m){db.exec('ROLLBACK');return 409}
    const id=row.slot,salt=random()
    run('INSERT INTO members(id,login,salt,pw,age,visible,face,gender) VALUES(?,?,?,?,?,?,?,?)',id,x.name,salt,c.scryptSync(x.pass,salt,32),x.age,x.visible===false?0:1,x.face,x.gender)
    run('DELETE FROM invites094 WHERE slot=?',id)
    db.exec('COMMIT');m={id}
   }catch(e){db.exec('ROLLBACK');throw e}
  }else{
   if(!take(authName,hash(x.name),6,300000))return 429
   const test=c.scryptSync(x.pass,m?.salt||random(),32)
   if(!m||!c.timingSafeEqual(test,m.pw))return 401
   if(suspended(m.id))return 423
  }
  const session=random()
  quota(m.id,now,false);pos.delete(m.id);seen.delete(m.id)
  run('UPDATE members SET session=?,expires=? WHERE id=?',hash(session),now+7*86400000,m.id)
  return {session}
 }
 const m=get('SELECT * FROM members WHERE session=? AND expires>?',hash(token),now)
 if(!m)return 401
 const id=m.id
 if(!take(reqMember,id,90,60000))return 429
 if(suspended(id)){pos.delete(id);seen.delete(id);ticks.delete(id);return 423}
 // Background notification query: no profile data, content, location, read receipt, presence or quota mutation.
 if(op==='release'){
  const p=releasePlan()
  return p&&releaseBytes(p)?{available:true,code:p.code,name:p.name,size:p.size,sha256:p.sha256,notes:p.notes}:{available:false}
 }
 if(op==='inbox'){
  let unread=0,latest=0,peer=0
  for(const row of all('SELECT d.sender,COUNT(*) AS n,MAX(d.id) AS latest FROM direct d LEFT JOIN read_marks rm ON rm.owner=d.recipient AND rm.peer=d.sender WHERE d.recipient=? AND d.id>COALESCE(rm.last,0) AND '+visibleSQL+' GROUP BY d.sender',id,id,id)){
   if(!member(row.sender)||suspended(row.sender)||blocked(id,row.sender))continue
   unread+=row.n
   if(row.latest>latest){latest=row.latest;peer=row.sender}
  }
  return {notificationSupport:true,unread,latest,peer}
 }
 if(op==='reviewList')return {reviews:review.own(id),imageReview:imageReviewMode}
 if(op==='reviewCancel')return Number.isSafeInteger(x.reviewId)?review.cancel(id,x.reviewId):400
 if(socialOps.has(op)){const q=quota(id,now,true);seen.set(id,now);return socialHandle(id,x,q,now)}
 if(!['logout','pause','sync','profile','nickname','hide','loc','block','unblock','report','send','history','image','voice','recall','deleteMessage','clearChat','pinChat'].includes(op))return 400
 const q=quota(id,now,op!=='logout'&&op!=='pause')
 if(op==='logout'){run('UPDATE members SET session=NULL WHERE id=?',id);pos.delete(id);seen.delete(id);return {ok:true}}
 if(op==='pause'){seen.delete(id);return {ok:true}}
 if(op==='nickname'){
  if(typeof x.nickname!=='string'||x.nickname.length>64)return 400
  const nickname=x.nickname.normalize('NFC').trim(),n=Array.from(nickname).length
  if(n<2||n>16||/[\p{C}\p{Zl}\p{Zp}]/u.test(nickname)||!/[\p{L}\p{N}\p{S}]/u.test(nickname))return 400
  if(review.rejectText(id,'nickname',nickname,now))return 451
  run('UPDATE members SET nickname=? WHERE id=?',nickname,id)
 }
 if(op==='profile'){
  if(!faces.includes(x.face)||typeof x.bio!=='string'||x.bio.length>36)return 400
  if(review.rejectText(id,'bio',x.bio,now))return 451
  if(x.photo===''){
   review.cancelAvatar(id,now);run('DELETE FROM portraits WHERE id=?',id)
  }else if(x.photo!==undefined){
   if(manualImages&&x.reviewAware!==true)return 426
   if(typeof x.photo!=='string'||x.photo.length>32000)return 400
   const jpg=jpegBytes(x.photo);if(!jpg)return 400
   if(review.isBanned(jpg))return 451
   if(manualImages){
    const result=review.queue(id,'avatar',0,x.reviewNonce,'',jpg,now)
    if(typeof result==='number')return result
    run('UPDATE members SET visible=?,face=?,bio=? WHERE id=?',x.visible?1:0,x.face,x.bio,id)
    return result
   }
   review.cancelAvatar(id,now)
   run('INSERT OR REPLACE INTO portraits VALUES(?,?,?)',id,hash(x.photo),x.photo)
  }
  run('UPDATE members SET visible=?,face=?,bio=? WHERE id=?',x.visible?1:0,x.face,x.bio,id)
 }
 if(op==='hide')pos.delete(id)
 if(op==='loc'){
  if(!Array.isArray(x.cell)||x.cell.length!==2||!x.cell.every(Number.isInteger)||Math.abs(x.cell[0])>9000||Math.abs(x.cell[1])>18000)return 400
  pos.set(id,{shareArea:x.shareArea===true,xy:x.cell.map(n=>n/100),until:now+15*60000})
 }
 const target=Number.isInteger(x.target)&&x.target!==id?member(x.target):null
 if(['block','unblock','report','send','history','image','voice','recall','deleteMessage','clearChat','pinChat'].includes(op)&&!target)return 400
 if(target&&!suspended(target.id)&&!blocked(id,target.id)&&x.read===target.id&&Number.isSafeInteger(x.readThrough)){
  // Only acknowledge an incoming message actually belonging to this conversation.
  if(get('SELECT id FROM direct d WHERE id=? AND sender=? AND recipient=? AND '+visibleSQL,x.readThrough,target.id,id,id,id))
   run('INSERT INTO read_marks VALUES(?,?,?) ON CONFLICT(owner,peer) DO UPDATE SET last=MAX(last,excluded.last)',id,target.id,x.readThrough)
 }
 if(op==='history'||op==='image'||op==='voice'){
  if(suspended(target.id)||blocked(id,target.id))return 403
  if(op==='history'){
   if(!Number.isSafeInteger(x.before)||x.before<=0)return 400
   seen.set(id,now)
   return {history:true,target:target.id,...page(id,target.id,x.before)}
  }
  if(!Number.isSafeInteger(x.messageId)||x.messageId<=0)return 400
  if(op==='voice'){
   const aud=get("SELECT v.audio FROM direct d JOIN direct_voice v ON v.message_id=d.id WHERE d.id=? AND d.kind='voice' AND d.recalled=0 AND ((d.sender=? AND d.recipient=?) OR (d.sender=? AND d.recipient=?)) AND "+visibleSQL,x.messageId,id,target.id,target.id,id,id,id)
   return aud?{messageId:x.messageId,audio:Buffer.from(aud.audio).toString('base64')}:404
  }
  const pic=get("SELECT m.jpeg FROM direct d JOIN direct_media m ON m.message_id=d.id WHERE d.id=? AND d.kind='image' AND d.recalled=0 AND ((d.sender=? AND d.recipient=?) OR (d.sender=? AND d.recipient=?)) AND "+visibleSQL,x.messageId,id,target.id,target.id,id,id,id)
  if(!pic)return 404
  seen.set(id,now)
  return {messageId:x.messageId,jpeg:Buffer.from(pic.jpeg).toString('base64')}
 }
 if(op==='pinChat'){
  if(suspended(target.id)||blocked(id,target.id))return 403
  if(typeof x.pinned!=='boolean')return 400
  if(x.pinned){
   if(!get('SELECT id FROM direct d WHERE ((sender=? AND recipient=?) OR (sender=? AND recipient=?)) AND '+visibleSQL+' LIMIT 1',id,target.id,target.id,id,id,id))return 404
   run('INSERT INTO chat_pins VALUES(?,?,?) ON CONFLICT(owner,peer) DO NOTHING',id,target.id,now)
  }else run('DELETE FROM chat_pins WHERE owner=? AND peer=?',id,target.id)
 }
 let ack
 if(op==='deleteMessage'||op==='clearChat'){
  db.exec('BEGIN IMMEDIATE')
  try{
   if(op==='deleteMessage'){
    if(!Number.isSafeInteger(x.messageId)||x.messageId<1){db.exec('ROLLBACK');return 400}
    if(!get('SELECT id FROM direct WHERE id=? AND ((sender=? AND recipient=?) OR (sender=? AND recipient=?))',x.messageId,id,target.id,target.id,id)){db.exec('ROLLBACK');return 404}
    const cleared=get('SELECT through_id FROM chat_visibility WHERE owner=? AND peer=?',id,target.id)?.through_id||0
    if(x.messageId>cleared&&run('INSERT OR IGNORE INTO chat_deleted VALUES(?,?)',id,x.messageId).changes)
     run('INSERT INTO chat_visibility(owner,peer,revision) VALUES(?,?,1) ON CONFLICT(owner,peer) DO UPDATE SET revision=revision+1',id,target.id)
   }else{
    if(!Number.isSafeInteger(x.throughId)||x.throughId<0){db.exec('ROLLBACK');return 400}
    const through=get('SELECT COALESCE(MAX(id),0) n FROM direct WHERE id<=? AND ((sender=? AND recipient=?) OR (sender=? AND recipient=?))',x.throughId,id,target.id,target.id,id).n
    if(through>0)run('INSERT INTO chat_visibility(owner,peer,through_id,revision) VALUES(?,?,?,1) ON CONFLICT(owner,peer) DO UPDATE SET through_id=excluded.through_id,revision=revision+1 WHERE excluded.through_id>chat_visibility.through_id',id,target.id,through)
    run('DELETE FROM chat_deleted WHERE owner=? AND message_id IN (SELECT id FROM direct WHERE id<=? AND ((sender=? AND recipient=?) OR (sender=? AND recipient=?)))',id,through,id,target.id,target.id,id)
    if(x.removeConversation===true)run('DELETE FROM chat_pins WHERE owner=? AND peer=?',id,target.id)
   }
   db.exec('COMMIT')
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 if(op==='recall'){
  if(suspended(target.id)||blocked(id,target.id))return 403
  if(!Number.isSafeInteger(x.messageId))return 400
  const m=get('SELECT id,ts,recalled FROM direct d WHERE id=? AND sender=? AND recipient=? AND '+visibleSQL,x.messageId,id,target.id,id,id)
  if(!m)return 404
  if(!m.recalled){
   if(now-m.ts>120000||now<m.ts)return 409
   db.exec('BEGIN IMMEDIATE')
   try{run("UPDATE direct SET recalled=?,body='[消息已撤回]' WHERE id=?",now,m.id);run('DELETE FROM direct_media WHERE message_id=?',m.id);run('DELETE FROM direct_voice WHERE message_id=?',m.id);db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}
  }
 }
 if(op==='block'){run('INSERT OR IGNORE INTO peer_blocks VALUES(?,?)',id,target.id);run('DELETE FROM follows WHERE (owner=? AND target=?) OR (owner=? AND target=?)',id,target.id,target.id,id)}
 if(op==='unblock')run('DELETE FROM peer_blocks WHERE owner=? AND target=?',id,target.id)
 if(op==='report'){
  if(!reasons.includes(x.reason)||typeof x.note!=='string'||x.note.length>200)return 400
  if(get('SELECT id FROM moderation WHERE author=? AND target=? AND ts>?',id,target.id,now-60000))return 429
  run('INSERT INTO moderation(author,target,reason,note,ts) VALUES(?,?,?,?,?)',id,target.id,x.reason,x.note,now)
 }
 if(op==='send'){
  if(suspended(target.id)||blocked(id,target.id))return 403
  if(typeof x.clientId!=='string'||! /^[a-f0-9]{32}$/.test(x.clientId))return 400
  let body,jpg,audio,digest
  if(x.kind==='text'){
   if(typeof x.text!=='string'||!x.text.trim()||x.text.length>500)return 400
   body=x.text.trim();if(review.rejectText(id,'chat',body,now))return 451;digest=hash('text:'+body)
  }else if(x.kind==='image'){
   jpg=jpegBytes(x.jpeg);if(!jpg)return 400
   body='[图片]';digest=hash(jpg)
  }else if(x.kind==='voice'){
   if(typeof x.audio!=='string'||x.audio.length>135000||! /^[a-zA-Z0-9+/]+=*$/.test(x.audio))return 400
   audio=Buffer.from(x.audio,'base64')
   if(audio.length<100||audio.length>100000||audio.toString('base64')!==x.audio||audio.toString('ascii',4,8)!=='ftyp')return 400
   body='[语音]';digest=hash(audio)
  }else return 400
  const prior=get('SELECT id,recipient,kind,content_hash FROM direct WHERE sender=? AND client_id=?',id,x.clientId)
  if(prior){
   if(prior.recipient!==target.id||prior.kind!==x.kind||prior.content_hash!==digest)return 409
   ack={id:prior.id,clientId:x.clientId}
  }else{
   const rjob=get("SELECT id FROM review_jobs WHERE owner=? AND kind='chat' AND nonce=?",id,x.clientId)
   if(rjob&&!jpg)return 409
   if(jpg&&(manualImages||rjob)&&x.reviewAware!==true)return 426
   if(rjob)return review.queue(id,'chat',target.id,x.clientId,'',jpg,now)
   if(!q.vip&&q.left<=0)return 402
   if(now-(last.get(id)||0)<400)return 429
   if(audio){
    const midnight=Math.floor((now+8*3600000)/86400000)*86400000-8*3600000
    if(get("SELECT COUNT(*) AS n FROM direct WHERE sender=? AND kind='voice' AND ts>=?",id,midnight).n>=30)return 422
    if((get('SELECT SUM(raw_bytes) AS n FROM direct_voice').n||0)+audio.length>64*1024*1024)return 507
   }
   if(jpg){
    const midnight=Math.floor((now+8*3600000)/86400000)*86400000-8*3600000
    if(get("SELECT COUNT(*) AS n FROM direct WHERE sender=? AND kind='image' AND ts>=?",id,midnight).n+get("SELECT COUNT(*) n FROM review_jobs WHERE owner=? AND kind='chat' AND status='pending' AND ts>=?",id,midnight).n>=20)return 422
    if((get('SELECT SUM(raw_bytes) AS n FROM direct_media').n||0)+jpg.length>96*1024*1024)return 507
    if(review.isBanned(jpg))return 451
    if(manualImages){const result=review.queue(id,'chat',target.id,x.clientId,'',jpg,now);if(typeof result!=='number')last.set(id,now);return result}
   }
   db.exec('BEGIN IMMEDIATE')
   try{
    const result=run('INSERT INTO direct(sender,recipient,body,ts,kind,client_id,content_hash) VALUES(?,?,?,?,?,?,?)',id,target.id,body,now,x.kind,x.clientId,digest)
    const mid=Number(result.lastInsertRowid)
    if(jpg)run('INSERT INTO direct_media VALUES(?,?,?)',mid,jpg,jpg.length)
    if(audio)run('INSERT INTO direct_voice VALUES(?,?,?)',mid,audio,audio.length)
    db.exec('COMMIT');last.set(id,now)
    ack={id:mid,clientId:x.clientId}
   }catch(e){db.exec('ROLLBACK');throw e}
  }
 }
 seen.set(id,now);clean()
 const me=member(id),mine=pos.get(id)
 const peers=all('SELECT * FROM members WHERE id<>? ORDER BY id',id).filter(p=>!suspended(p.id)&&!blocked(id,p.id)).map(p=>{
  const theirs=pos.get(p.id),range=distance(mine?.xy,theirs?.xy)
  const area=range&&mine?.shareArea&&theirs?.shareArea&&x.areas===true?theirs.xy:undefined
  const recent=get("SELECT id,CASE WHEN recalled>0 THEN '[消息已撤回]' ELSE body END AS body,ts,sender,CASE WHEN recalled>0 THEN 'text' ELSE kind END AS kind FROM direct d WHERE ((sender=? AND recipient=?) OR (sender=? AND recipient=?)) AND "+visibleSQL+" ORDER BY id DESC LIMIT 1",id,p.id,p.id,id,id,id)
  const read=get('SELECT last FROM read_marks WHERE owner=? AND peer=?',id,p.id)?.last||0
  const unread=get('SELECT COUNT(*) AS n FROM direct d WHERE sender=? AND recipient=? AND id>? AND '+visibleSQL,p.id,id,read,id,id).n
  return {...publicInfo(p,x),online:now-seen.get(p.id)<12000,range,area,recent,unread,pinnedAt:get('SELECT pinned_at FROM chat_pins WHERE owner=? AND peer=?',id,p.id)?.pinned_at||0,chatRevision:revision(id,p.id)}
 })
 const selected=peers.find(p=>p.id===x.target)
 const ownedBlocks=all('SELECT target FROM peer_blocks WHERE owner=?',id).map(b=>({id:b.target,name:displayName(member(b.target))}))
 const batch=selected?page(id,selected.id,Number.MAX_SAFE_INTEGER):{messages:[],hasMore:false,peerRead:0}
 const latestIncoming=peers.reduce((v,p)=>Math.max(v,get('SELECT MAX(id) AS n FROM direct d WHERE sender=? AND recipient=? AND '+visibleSQL,p.id,id,id,id)?.n||0),0)
 return {version:12,conversationMenuSupport:true,nicknameSupport:true,voiceSupport:true,deleteSupport:true,recallSupport:true,reviewSupport:true,imageReview:imageReviewMode,socialSupport:true,notificationSupport:true,radius:20,areaSupport:true,photoSupport:true,me:{...publicInfo(me,x),name:x.nicknameAware===true?displayName(me):me.login,account:x.nicknameAware===true?me.login:undefined,age:me.age,visible:!!me.visible},peers,ownedBlocks,selected:selected?.id||null,...batch,ack,latestIncoming,quota:q,cell:mine?.xy,minutes:Math.ceil(((mine?.until||now)-now)/60000)}
}
const server=https.createServer({cert,key,minVersion:'TLSv1.2',handshakeTimeout:6000,requestTimeout:10000,headersTimeout:7000,connectionsCheckingInterval:1000,maxHeaderSize:8192,keepAliveTimeout:3000},async(q,r)=>{
 const done=(s,x={})=>{if(!r.destroyed&&!r.writableEnded)r.writeHead(s,{'Content-Type':'application/json','Cache-Control':'no-store','Connection':'close'}).end(JSON.stringify(x))}
 try{
  const addr=q.socket.remoteAddress||'unknown'
  if(!gateOk(q.headers['x-neartalk-test-key'])||!((q.method==='POST'&&(q.url==='/v9'||q.url==='/release/upload'))||(q.method==='GET'&&q.url==='/release/apk')))return done(403)
  if(!take(reqGlobal,'all',1800,60000)||!take(reqIP,addr,900,60000))return done(429)
  const token=/^Bearer ([a-f0-9]{32})$/.exec(q.headers.authorization||'')?.[1]
  if(!token)return done(401)
  if(q.url==='/release/apk'||q.url==='/release/upload'){
   const m=releaseMember(token)
   if(!m)return done(401)
   const p=releasePlan()
   if(!p)return done(404)
   if(q.url==='/release/apk'){
    if(q.headers['x-neartalk-release-sha']!==p.sha256)return done(409)
    const b=releaseBytes(p)
    if(!b)return done(404)
    r.writeHead(200,{'Content-Type':'application/vnd.android.package-archive','Content-Length':b.length,'Cache-Control':'no-store','Connection':'close'}).end(b)
    return
   }
   if(!take(releaseAttempts,m.id,6,60000)||!take(releaseGlobal,'all',30,60000))return done(429)
   if(!publishAllowed(q.headers['x-neartalk-publish-code'],p))return done(403)
   if(q.headers['content-type']!=='application/vnd.android.package-archive'||Number(q.headers['content-length'])!==p.size)return done(413)
   const parts=[];let n=0
   const timeout=setTimeout(()=>q.destroy(),15000)
   try{for await(const b of q){n+=b.length;if(n>p.size){q.destroy();return}parts.push(b)}}finally{clearTimeout(timeout)}
   const b=Buffer.concat(parts)
   if(n!==p.size||hash(b)!==p.sha256||!releaseMember(token)||!publishAllowed(q.headers['x-neartalk-publish-code'],p)||releasePlan()?.sha256!==p.sha256)return done(400)
   if(!releaseBytes(p)){
    const tmp=releasePath(p)+'.'+random()
    try{fs.writeFileSync(tmp,b,{flag:'wx',mode:0o600});fs.renameSync(tmp,releasePath(p))}
    finally{try{fs.unlinkSync(tmp)}catch{}}
   }
   return done(200,{ok:true,code:p.code})
  }
  if(q.headers['content-type']!=='application/json')return done(400)
  const length=Number(q.headers['content-length'])
  if(!Number.isSafeInteger(length)||length<1||length>200000)return done(413)
  const chunks=[];let size=0
  const timeout=setTimeout(()=>q.destroy(),8000)
  try{
   for await(const part of q){size+=part.length;if(size>200000){q.destroy();return}chunks.push(part)}
  }finally{clearTimeout(timeout)}
  if(size!==length)return done(400)
  const x=JSON.parse(Buffer.concat(chunks).toString('utf8'))
  if(!x||typeof x!=='object'||Array.isArray(x))return done(400)
  const v=handle(x,token,addr)
  return typeof v==='number'?done(v):done(200,v)
 }catch(e){return done(400)}
})
server.maxConnections=60
server.maxRequestsPerSocket=20
server.setTimeout(12000,s=>s.destroy())
server.listen(Number(process.env.NT_PORT||8443),process.env.NT_BIND||'0.0.0.0')
