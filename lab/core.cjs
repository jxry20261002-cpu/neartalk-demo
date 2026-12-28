'use strict'
const {memberLimit,maxPeer}=require('./limits.cjs')
// Protocol 12 features shared with NearTalk 0.9.26, scoped to the invited test DB.
// No main-service credentials, release publisher, listener or filesystem changes.
const c=require('node:crypto')
const nearby=require('./nearby.cjs')
const random=()=>c.randomBytes(16).toString('hex'),hash=v=>c.createHash('sha256').update(v).digest('hex')
module.exports=function full(db,{notify,issue,pair,sockets,fail}){
if(!db.prepare("SELECT name FROM sqlite_master WHERE name='nt105_origin'").get())throw Error('Requires verified migration or synthetic fixture')
const origin=db.prepare('SELECT ceiling,caseCeiling FROM nt105_origin WHERE version=105').get()
if(!origin||![origin.ceiling,origin.caseCeiling].every(n=>Number.isSafeInteger(n)&&n>=0))throw Error('Missing migration bounds')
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
CREATE TABLE IF NOT EXISTS social_stars(seq INTEGER PRIMARY KEY AUTOINCREMENT,recipient INTEGER NOT NULL,post INTEGER NOT NULL,actor INTEGER NOT NULL,UNIQUE(post,actor));
CREATE INDEX IF NOT EXISTS social_stars_owner ON social_stars(recipient,seq);
CREATE TABLE IF NOT EXISTS social_links(cid INTEGER PRIMARY KEY,parent INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS social_alerts(recipient INTEGER NOT NULL,cid INTEGER NOT NULL,post INTEGER NOT NULL,PRIMARY KEY(recipient,cid));
CREATE INDEX IF NOT EXISTS social_post_author ON social_posts(author,id);
CREATE INDEX IF NOT EXISTS social_comment_post ON social_comments(post,id);
CREATE TABLE IF NOT EXISTS direct_voice(message_id INTEGER PRIMARY KEY REFERENCES direct(id) ON DELETE CASCADE,audio BLOB NOT NULL,raw_bytes INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS direct_media(message_id INTEGER PRIMARY KEY REFERENCES direct(id) ON DELETE CASCADE,jpeg BLOB NOT NULL,raw_bytes INTEGER NOT NULL);
`)
// Only fixed SQL and whitelisted table names use the per-connection cache.
const statements=new Map()
function statement(s){
 if(!statements.has(s))statements.set(s,db.prepare(s))
 return statements.get(s)
}
// Query timings are driver internals. Exclude them before computing delta hashes.
function rowData(row){if(row&&Object.hasOwn(row,'_metadata'))delete row._metadata;return row}
const run=(s,...a)=>statement(s).run(...a),get=(s,...a)=>rowData(statement(s).get(...a)),all=(s,...a)=>statement(s).all(...a).map(rowData)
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
 if(!all('PRAGMA table_info(members)').some(m=>m.name==='tags'))db.exec("ALTER TABLE members ADD COLUMN tags TEXT NOT NULL DEFAULT '[]'")
 if(!cols.includes('kind'))db.exec("ALTER TABLE direct ADD COLUMN kind TEXT NOT NULL DEFAULT 'text'")
 if(!cols.includes('client_id'))db.exec('ALTER TABLE direct ADD COLUMN client_id TEXT')
 if(!cols.includes('recalled'))db.exec('ALTER TABLE direct ADD COLUMN recalled INTEGER NOT NULL DEFAULT 0')
 if(!cols.includes('content_hash'))db.exec('ALTER TABLE direct ADD COLUMN content_hash TEXT')
 db.exec('CREATE UNIQUE INDEX IF NOT EXISTS direct_nonce ON direct(sender,client_id); CREATE INDEX IF NOT EXISTS direct_sender_ts ON direct(sender,ts); COMMIT')
}catch(e){db.exec('ROLLBACK');throw e}

const review=require('../server/review.cjs').createReview(db,'db/')
for(const flag of ['NT_REVIEW_IMAGES','NT_REQUIRE_VERIFIED'])if(![undefined,'0','1'].includes(process.env[flag]))throw Error('Invalid policy flag')
const manualImages=process.env.NT_REVIEW_IMAGES==='1',imageReviewMode=manualImages?'manual':'off'
const security=require('./security.cjs')(db)
const requireAdult=process.env.NT_REQUIRE_VERIFIED==='1'
const eligible=id=>!requireAdult||!!get('SELECT 1 FROM eligibility106 WHERE uid=? AND verified=1 AND adult=1 AND expires>?',id,Date.now())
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
const peerVisible=visibleSQL.replaceAll('?',':viewer')
const revision=(id,peer)=>get('SELECT revision FROM chat_visibility WHERE owner=? AND peer=?',id,peer)?.revision||0
const vault=require('./private.cjs')(db,{origin,get,run,visibleSQL,jpegBytes,allowed:(a,b)=>!!member(b)&&!blocked(a,b)&&!suspended(b)})
function page(id,peer,before){
 const rows=all("SELECT id,sender=? AS mine,CASE WHEN recalled>0 THEN '[消息已撤回]' ELSE body END AS body,ts,CASE WHEN recalled>0 THEN 'text' ELSE kind END AS kind,recalled,CASE WHEN sender=? THEN client_id ELSE NULL END AS clientId FROM direct d WHERE ((sender=? AND recipient=?) OR (sender=? AND recipient=?)) AND id<? AND "+visibleSQL+" ORDER BY id DESC LIMIT ?",id,id,id,peer,peer,id,before,id,id,PAGE+1)
 return {messages:vault.page(rows.slice(0,PAGE).reverse()),hasMore:rows.length>PAGE,chatRevision:revision(id,peer),peerRead:get('SELECT last FROM read_marks WHERE owner=? AND peer=?',peer,id)?.last||0}
}
const pos=new Map(),seen=new Map(),last=new Map(),ticks=new Map()
const reqMember=new Map(),authIP=new Map(),authName=new Map(),authGlobal=new Map()
const windows=[reqMember,authIP,authName,authGlobal]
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
const member=id=>get('SELECT * FROM members WHERE id=?',id)
const suspended=id=>!!get('SELECT suspended FROM privileges WHERE uid=?',id)?.suspended
const blocked=(a,b)=>!!get('SELECT 1 FROM peer_blocks WHERE (owner=? AND target=?) OR (owner=? AND target=?)',a,b,b,a)
function markActive(id,now){
 nearby.active(pos,id,now)
 seen.set(id,now)
}
function clean(){
 const now=Date.now()
 for(const [id,p] of pos)if(nearby.deadline(p)<=now)pos.delete(id)
 for(const map of windows)for(const [k,w] of map)if(w.end<=now)map.delete(k)
}

const displayName=m=>m?.nickname||m?.login||'已注销用户'
function publicInfo(m,known,rev,budget){
 const jpeg=rev&&!known.has(m.id+':'+rev)&&(!budget||budget.remaining-->0)?get('SELECT jpeg FROM portraits WHERE id=?',m.id)?.jpeg:undefined
 return {id:m.id,number:'NT'+(100000+m.id),rev:rev??undefined,jpeg,name:displayName(m),age:m.visible?m.age:null,face:m.face,gender:m.gender,bio:m.bio}}
function distance(a,b,build,extended){
 if(!a||!b)return null
 const d=Math.PI/180
 const km=12742*Math.asin(Math.min(1,Math.sqrt(Math.sin((a[0]-b[0])*d/2)**2+Math.cos(a[0]*d)*Math.cos(b[0]*d)*Math.sin((a[1]-b[1])*d/2)**2)))
 return nearby.band(km,build,extended)
}
const dateKey=n=>new Date(n+8*3600000).toISOString().slice(0,10)
function quota(id,now,active){
 const day=dateKey(now),prior=ticks.get(id)
 const until=get('SELECT until_ms FROM privileges WHERE uid=?',id)?.until_ms||0
 if(prior&&now-prior<=(upgraded(id)?10000:45000)&&now>=prior){
  const midnight=Math.floor((now+8*3600000)/86400000)*86400000-8*3600000
  const delta=now-Math.max(prior,midnight,until)
  if(delta>0)run('INSERT INTO usage_day(uid,day,ms) VALUES(?,?,?) ON CONFLICT(uid,day) DO UPDATE SET ms=MIN(3600000,ms+excluded.ms)',id,day,delta)
 }
 if(active)ticks.set(id,now);else ticks.delete(id)
 const ms=get('SELECT ms FROM usage_day WHERE uid=? AND day=?',id,day)?.ms||0
 return {day,left:Math.ceil((3600000-ms)/1000),vip:until>now,until}
}
// Invited-member feed, independent of approximate location. All access checks are server-side.
const socialOps=new Set(['interactionRead','feed','profileView','follow','post','postImage','like','comments','comment','deletePost','deleteComment','reportContent'])
const visibleMember=(me,id)=>!!member(id)&&!suspended(id)&&(me===id||!blocked(me,id))
const visiblePost=(me,id)=>{const p=get('SELECT * FROM social_posts WHERE id=? AND hidden=0',id);return p&&visibleMember(me,p.author)?p:null}
function socialPerson(me,id){
 const m=member(id)
 if(!m||!visibleMember(me,id))return null
 const followers=all('SELECT owner FROM follows WHERE target=?',id).filter(r=>visibleMember(me,r.owner)&&visibleMember(id,r.owner)).length
 const following=all('SELECT target FROM follows WHERE owner=?',id).filter(r=>visibleMember(me,r.target)&&visibleMember(id,r.target)).length
 return {id,number:'NT'+(100000+id),name:displayName(m),face:m.face,gender:m.gender,age:m.visible?m.age:null,bio:m.bio,tags:JSON.parse(m.tags),following,followers,follows:!!get('SELECT 1 FROM follows WHERE owner=? AND target=?',me,id),followsMe:!!get('SELECT 1 FROM follows WHERE owner=? AND target=?',id,me),online:nowOnline(id)}
}
function nowOnline(id){return Date.now()-(seen.get(id)||0)<nearby.ONLINE_MS}
const visibleAuthor=`NOT EXISTS(SELECT 1 FROM privileges WHERE uid=m.id AND suspended=1)
 AND NOT EXISTS(SELECT 1 FROM peer_blocks WHERE (owner=:me AND target=m.id) OR (target=:me AND owner=m.id))`
function postView(me,p){
 const author=member(p.author)
 const counts=get(`SELECT
  (SELECT COUNT(*) FROM social_likes l JOIN members m ON m.id=l.uid WHERE l.post=:post AND ${visibleAuthor}) likes,
  (SELECT COUNT(*) FROM social_comments c JOIN members m ON m.id=c.author WHERE c.post=:post AND c.hidden=0 AND ${visibleAuthor}) comments`,{post:p.id,me})
 const {likes,comments}=counts
 return {id:p.id,author:{id:p.author,name:displayName(author),face:author.face},body:p.body,ts:p.ts,mine:p.author===me,image:!!get('SELECT post FROM social_media WHERE post=?',p.id),likes,liked:!!get('SELECT 1 FROM social_likes WHERE post=? AND uid=?',p.id,me),comments}
}
function feed(me,x){
 const before=Number.isSafeInteger(x.before)&&x.before>0?x.before:Number.MAX_SAFE_INTEGER
 const filter=x.filter==='following'?'following':'all'
 const target=Number.isSafeInteger(x.target)&&x.target>0?x.target:0
 if(target&&!visibleMember(me,target))return 403
 const rows=all(`SELECT p.* FROM social_posts p JOIN members m ON m.id=p.author
  WHERE p.hidden=0 AND p.id<:before AND (:target=0 OR p.author=:target)
  AND (:onlyFollowed=0 OR p.author=:me OR EXISTS(SELECT 1 FROM follows WHERE owner=:me AND target=p.author))
  AND ${visibleAuthor} ORDER BY p.id DESC LIMIT 17`,{me,before,target,onlyFollowed:+(filter==='following')})
 const items=rows.slice(0,16).map(p=>postView(me,p))
 return {feed:true,items,hasMore:rows.length>16}
}
// No comment text or location in sync. Check visibility again on every read.
function socialSignals(me){
 const latest=get(`SELECT p.id FROM social_posts p JOIN members m ON m.id=p.author
  WHERE p.hidden=0 AND ${visibleAuthor} ORDER BY p.id DESC LIMIT 1`,{me})?.id||0
 const alerts=all(`SELECT a.post,a.cid,c.author,EXISTS(SELECT 1 FROM social_links l JOIN social_comments t ON t.id=l.parent
   WHERE l.cid=c.id AND t.author=:me AND t.hidden=0) AS reply FROM social_alerts a
  JOIN social_comments c ON c.id=a.cid AND c.post=a.post AND c.hidden=0
  JOIN members m ON m.id=c.author JOIN social_posts p ON p.id=a.post AND p.hidden=0
  WHERE a.recipient=:me AND ${visibleAuthor}
  AND NOT EXISTS(SELECT 1 FROM privileges WHERE uid=p.author AND suspended=1)
  AND NOT EXISTS(SELECT 1 FROM peer_blocks WHERE (owner=:me AND target=p.author) OR (target=:me AND owner=p.author))
  AND (p.author=:me OR EXISTS(SELECT 1 FROM social_links l JOIN social_comments t ON t.id=l.parent
   WHERE l.cid=c.id AND t.post=p.id AND t.author=:me AND t.hidden=0))
  ORDER BY a.cid DESC LIMIT 12`,{me})
 const stars=all(`SELECT s.post,MAX(s.seq) star,COUNT(*) total FROM social_stars s
  JOIN members m ON m.id=s.actor JOIN social_posts p ON p.id=s.post AND p.hidden=0 AND p.author=:me
  JOIN social_likes l ON l.post=s.post AND l.uid=s.actor
  WHERE s.recipient=:me AND ${visibleAuthor} GROUP BY s.post ORDER BY star DESC LIMIT 8`,{me})
 return {latest,alerts,stars}
}
function replyInfo(me,cid){
 const r=get('SELECT c.author,c.id FROM social_links l JOIN social_comments c ON c.id=l.parent WHERE l.cid=? AND c.hidden=0',cid)
 if(r&&visibleMember(me,r.author))return {id:r.id,name:displayName(member(r.author))}
}
function socialHandle(id,x,now){
 const op=x.op,dayStart=now-24*3600000
 const nonceOk=typeof x.clientId==='string'&&/^[a-f0-9]{32}$/.test(x.clientId)
 if(op==='interactionRead'){
  const ids=x.cids||[]
  if(!Number.isSafeInteger(x.postId)||!Array.isArray(ids)||ids.length>12||
     !ids.every(Number.isSafeInteger)||(x.star!==undefined&&!Number.isSafeInteger(x.star)))return 400
  if(x.star)run('DELETE FROM social_stars WHERE recipient=? AND post=? AND seq<=?',id,x.postId,x.star)
  if(ids.length)run('DELETE FROM social_alerts WHERE recipient=? AND post=? AND cid IN ('+ids.map(()=>'?').join(',')+')',id,x.postId,...ids)
  return {ok:true}
 }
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
  if(get('SELECT COUNT(*) n FROM social_posts WHERE author=? AND ts>?',id,dayStart).n>=10)return 429
  if(get('SELECT COUNT(*) n FROM social_posts WHERE hidden=0').n>=1000)return 507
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
  db.exec('BEGIN IMMEDIATE')
  try{
   if(x.on){
    const added=run('INSERT OR IGNORE INTO social_likes VALUES(?,?)',p.id,id)
    if(added.changes&&p.author!==id)run('INSERT OR IGNORE INTO social_stars(recipient,post,actor) VALUES(?,?,?)',p.author,p.id,id)
   }else{
    run('DELETE FROM social_likes WHERE post=? AND uid=?',p.id,id)
    run('DELETE FROM social_stars WHERE post=? AND actor=?',p.id,id)
   }
   db.exec('COMMIT')
  }catch(e){db.exec('ROLLBACK');throw e}
  return {post:postView(id,p)}
 }
 if(op==='comment'){
  if(!nonceOk||typeof x.text!=='string'||!x.text.trim()||x.text.trim().length>200)return 400
  if(review.rejectText(id,'comment',x.text,now))return 451
  const old=get('SELECT id,post,body,hidden FROM social_comments WHERE author=? AND nonce=?',id,x.clientId)
  if(old&&(old.post!==p.id||old.body!==x.text.trim()||old.hidden))return 409
  if(!old){
   if(get('SELECT COUNT(*) n FROM social_comments WHERE author=? AND ts>?',id,dayStart).n>=60||get('SELECT COUNT(*) n FROM social_comments WHERE post=?',p.id).n>=200)return 429
   let parent
   if(x.replyTo!==undefined){
    if(!Number.isSafeInteger(x.replyTo))return 400
    parent=get('SELECT id,author FROM social_comments WHERE id=? AND post=? AND hidden=0',x.replyTo,p.id)
    if(!parent||!visibleMember(id,parent.author))return 403
   }
   db.exec('BEGIN IMMEDIATE')
   try{
    const cid=run('INSERT INTO social_comments(post,author,body,ts,nonce) VALUES(?,?,?,?,?)',p.id,id,x.text.trim(),now,x.clientId).lastInsertRowid
    if(parent)run('INSERT INTO social_links VALUES(?,?)',cid,parent.id)
    for(const uid of new Set([p.author,parent?.author])){
     if(uid&&uid!==id)run('INSERT INTO social_alerts VALUES(?,?,?)',uid,cid,p.id)
    }
    db.exec('COMMIT')
   }catch(e){db.exec('ROLLBACK');throw e}
  }else if((get('SELECT parent FROM social_links WHERE cid=?',old.id)?.parent)!==x.replyTo){
   return 409
  }
 }
 if(op==='comments'||op==='comment'){
  const before=Number.isSafeInteger(x.before)&&x.before>0?x.before:Number.MAX_SAFE_INTEGER
  const rows=all('SELECT * FROM social_comments WHERE post=? AND hidden=0 AND id<? ORDER BY id DESC LIMIT 200',p.id,before).filter(r=>visibleMember(id,r.author))
  const limit=x.build>=98&&Number.isSafeInteger(x.focus)?Math.max(40,rows.findIndex(r=>r.id===x.focus)+1):40
  return {post:postView(id,p),hasEarlier:rows.length>limit,comments:rows.slice(0,limit).reverse().map(r=>({id:r.id,reply:x.build>=98?replyInfo(id,r.id):undefined,author:{id:r.author,name:displayName(member(r.author)),face:member(r.author).face},mine:r.author===id,text:r.body,ts:r.ts}))}
 }
 return 400
}

function handle(x,id){
 const now=Date.now(),op=x.op
 if(!take(reqMember,id,90,60000))return 429
 if(suspended(id)&&op!=='logout'){pos.delete(id);seen.delete(id);ticks.delete(id);return 423}
 // Revoke any grid opt-in carried over from the previous client before answering legacy viewers.
 if(x.build>=73&&pos.has(id))pos.get(id).shareArea=false
 if(op==='privateKeys')return vault.keys(id,x)
 if(op==='pulse'&&hasDelta(x)){
  const q=quota(id,now,true)
  markActive(id,now);clean()
  return {pulse:true,quota:q}
 }
 if(op==='inbox'){
  let unread=0,latest=0,peer=0
  for(const row of all('SELECT d.sender,COUNT(*) AS n,MAX(d.id) AS latest FROM direct d LEFT JOIN read_marks rm ON rm.owner=d.recipient AND rm.peer=d.sender WHERE d.recipient=? AND d.recalled=0 AND d.id>COALESCE(rm.last,0) AND '+visibleSQL+' GROUP BY d.sender',id,id,id)){
   if(!member(row.sender)||suspended(row.sender)||blocked(id,row.sender))continue
   unread+=row.n
   if(row.latest>latest){latest=row.latest;peer=row.sender}
  }
  return {notificationSupport:true,unread,latest,peer}
 }
 if(op==='reviewList')return {reviews:review.own(id),imageReview:imageReviewMode}
 if(op==='reviewCancel')return Number.isSafeInteger(x.reviewId)?review.cancel(id,x.reviewId):400
 // Foreground time still runs in Discover. Only sending chat messages requires remaining time.
 if(socialOps.has(op)){quota(id,now,true);markActive(id,now);return socialHandle(id,x,now)}
 if(!['logout','pause','sync','profile','nickname','hide','loc','block','unblock','report','send','history','image','voice','recall','deleteMessage','clearChat','pinChat'].includes(op))return 400
 const q=quota(id,now,op!=='logout'&&op!=='pause')
 if(op==='logout'){run('UPDATE users SET session=NULL WHERE id=?',id);sockets.get(id)?.terminate();pos.delete(id);seen.delete(id);return {ok:true}}
 if(op==='pause'){nearby.pause(pos.get(id),now);seen.delete(id);return {ok:true}}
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
  let tags=null
  if(x.tags!==undefined){
   if(!Array.isArray(x.tags)||x.tags.length>5)return 400
   const clean=[]
   for(const raw of x.tags){
    if(typeof raw!=='string')return 400
    const tag=raw.normalize('NFKC').trim()
    if(!/^[\p{L}\p{N}][\p{L}\p{N} +_-]*$/u.test(tag)||Array.from(tag).length>8||clean.some(t=>t.toLowerCase()===tag.toLowerCase()))return 400
    clean.push(tag)
   }
   if(clean.length&&review.rejectText(id,'bio',clean.join(''),now))return 451
   tags=JSON.stringify(clean)
  }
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
    run('UPDATE members SET visible=?,face=?,bio=?,tags=COALESCE(?,tags) WHERE id=?',x.visible?1:0,x.face,x.bio,tags,id)
    return result
   }
   review.cancelAvatar(id,now)
   run('INSERT OR REPLACE INTO portraits VALUES(?,?,?)',id,hash(x.photo),x.photo)
  }
  run('UPDATE members SET visible=?,face=?,bio=?,tags=COALESCE(?,tags) WHERE id=?',x.visible?1:0,x.face,x.bio,tags,id)
 }
 if(op==='hide'){
  if(pos.has(id))security.record('app',id,x,200)
  pos.delete(id)
 }
 if(op==='loc'){
  if(!Array.isArray(x.cell)||x.cell.length!==2||!x.cell.every(Number.isInteger)||Math.abs(x.cell[0])>9000||Math.abs(x.cell[1])>18000)return 400
  const prev=pos.get(id),next=nearby.position(x.build>=73?{...x,shareArea:false}:x,now)
  if(!prev||prev.freshUntil<=now||prev.sky50!==next.sky50)security.record('app',id,{op:'loc',policyRev:x.policyRev,sky50:next.sky50},200)
  pos.set(id,next)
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
   markActive(id,now)
   return {history:true,target:target.id,...page(id,target.id,x.before)}
  }
  if(x.messageId>origin.ceiling)return vault.media(id,x)
  if(!Number.isSafeInteger(x.messageId)||x.messageId<=0)return 400
  if(op==='voice'){
   const aud=get("SELECT v.audio FROM direct d JOIN direct_voice v ON v.message_id=d.id WHERE d.id=? AND d.kind='voice' AND d.recalled=0 AND ((d.sender=? AND d.recipient=?) OR (d.sender=? AND d.recipient=?)) AND "+visibleSQL,x.messageId,id,target.id,target.id,id,id,id)
   return aud?{legacy:true,messageId:x.messageId,audio:Buffer.from(aud.audio).toString('base64')}:404
  }
  const pic=get("SELECT m.jpeg FROM direct d JOIN direct_media m ON m.message_id=d.id WHERE d.id=? AND d.kind='image' AND d.recalled=0 AND ((d.sender=? AND d.recipient=?) OR (d.sender=? AND d.recipient=?)) AND "+visibleSQL,x.messageId,id,target.id,target.id,id,id,id)
  if(!pic)return 404
  markActive(id,now)
  return {legacy:true,messageId:x.messageId,jpeg:Buffer.from(pic.jpeg).toString('base64')}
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
  // Changes are private to this viewer. Reconcile only after commit.
  notify({type:'refresh',reconcile:true},id)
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
   notify({type:'refresh',reconcile:true},target.id)
  }
 }
 if(op==='block'||op==='unblock'){
  if(op==='block'){
   run('INSERT OR IGNORE INTO peer_blocks VALUES(?,?)',id,target.id)
   run('DELETE FROM follows WHERE (owner=? AND target=?) OR (owner=? AND target=?)',id,target.id,target.id,id)
  }else run('DELETE FROM peer_blocks WHERE owner=? AND target=?',id,target.id)
  for(const viewer of [id,target.id])notify({type:'refresh',reconcile:true},viewer)
 }
 if(op==='report'){
  if(!reasons.includes(x.reason)||typeof x.note!=='string'||x.note.length>200)return 400
  if(get('SELECT id FROM moderation WHERE author=? AND target=? AND ts>?',id,target.id,now-60000))return 429
  let evidence
  if(x.reportMid!=null){
   if(!Number.isSafeInteger(x.reportMid))return 400
   if(x.reportMid<=origin.ceiling){
   evidence=get('SELECT d.id,d.kind,d.body,COALESCE(m.jpeg,v.audio) media FROM direct d LEFT JOIN direct_media m ON m.message_id=d.id LEFT JOIN direct_voice v ON v.message_id=d.id WHERE d.id=? AND d.sender=? AND d.recipient=? AND d.recalled=0 AND '+visibleSQL,x.reportMid,target.id,id,id,id)
   }else evidence=vault.evidence(id,x)
   if(!evidence)return 404
  }
  db.exec('BEGIN IMMEDIATE')
  try{
   const rid=run('INSERT INTO moderation(author,target,reason,note,ts) VALUES(?,?,?,?,?)',id,target.id,x.reason,x.note,now).lastInsertRowid
   if(evidence)run('INSERT INTO case_media VALUES(?,?,?,?,?)',...require('./evidence.cjs').protect(rid,evidence))
   db.exec('COMMIT')
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 if(op==='send'){
  if(suspended(target.id)||blocked(id,target.id))return 403
  if(typeof x.clientId!=='string'||! /^[a-f0-9]{32}$/.test(x.clientId))return 400
  const packet=vault.check(id,x)
  if(typeof packet==='number')return packet
  const digest=x.commitment,body=x.kind==='voice'?'[语音]':x.kind==='image'?'[图片]':'[加密消息]'
  const prior=get('SELECT id,recipient,kind,content_hash FROM direct WHERE sender=? AND client_id=?',id,x.clientId)
  if(prior){
   if(prior.recipient!==target.id||prior.kind!==x.kind||prior.content_hash!==digest)return 409
   ack={id:prior.id,clientId:x.clientId}
  }else{
   if(!q.vip&&q.left<=0)return 402
   if(now-(last.get(id)||0)<400)return 429
   const midnight=Math.floor((now+28800000)/86400000)*86400000-28800000
   if(x.kind!=='text'&&get('SELECT count(*) n FROM direct WHERE sender=? AND kind=? AND ts>=?',id,x.kind,midnight).n>=(x.kind==='voice'?30:20))return 422
   db.exec('BEGIN IMMEDIATE')
   try{
    const result=run('INSERT INTO direct(id,sender,recipient,body,ts,kind,client_id,content_hash) VALUES((SELECT last+1 FROM nt104_seq),?,?,?,?,?,?,?)',id,target.id,body,now,x.kind,x.clientId,digest)
    const mid=Number(result.lastInsertRowid)
    run('UPDATE nt104_seq SET last=?',mid)
    run('INSERT INTO nt104_boxes VALUES(?,?)',mid,packet)
    db.exec('COMMIT');last.set(id,now)
    ack={id:mid,clientId:x.clientId}
    notify({type:'message',msg:{id,peer:target.id,seq:mid}},target.id)
   }catch(e){db.exec('ROLLBACK');throw e}
  }
 }
 markActive(id,now);clean()
 const me=member(id),mine=pos.get(id)
 const budget={remaining:96}
 const known=new Set(Array.isArray(x.known)?x.known:[])
 // Indexed directional lookups keep long threads out of the join. Apply the
 // viewer's tombstones and clear-through marker to both previews and counts.
 const visibleInThread='d.id>COALESCE(v.through_id,0) AND NOT EXISTS(SELECT 1 FROM chat_deleted h WHERE h.owner=:viewer AND h.message_id=d.id)'
 const peers=all(`SELECT m.id,m.nickname,m.login,m.bio,m.face,m.visible,m.age,m.gender,av.rev,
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
  {viewer:id}).map(p=>{
  const theirs=pos.get(p.id),range=distance(mine?.xy,theirs?.xy,x.build,mine?.sky50&&theirs?.sky50)
  const sector=range&&x.build>=97&&mine.directionEnabled&&theirs.directionEnabled?nearby.sector(mine.xy,theirs.xy):undefined
  const area=range&&mine?.shareArea&&theirs?.shareArea&&x.areas===true&&!(x.build>=73)?theirs.xy:undefined
  const recent=p.mid==null?undefined:{id:p.mid,body:p.body,ts:p.ts,sender:p.sender,kind:p.kind}
  // Age is bucketed in whole minutes. Never send a peer location or GPS accuracy.
  const fix=range&&x.build>=98?{age:Math.max(0,Math.floor((now-theirs.fixedAt)/60000)),uncertain:!!(mine.uncertain||theirs.uncertain)}:undefined
  return {...publicInfo(p,known,p.rev,budget),fix,online:now-seen.get(p.id)<nearby.ONLINE_MS,range,sector,area,recent,unread:p.unread,pinnedAt:p.pinnedAt,chatRevision:p.chatRevision}
 })
 const selected=peers.find(p=>p.id===x.target)
 const ownedBlocks=all('SELECT target FROM peer_blocks WHERE owner=?',id).map(b=>({id:b.target,name:displayName(member(b.target))}))
 const batch=selected?page(id,selected.id,Number.MAX_SAFE_INTEGER):{messages:[],hasMore:false,peerRead:0}
 const latestIncoming=get('SELECT d.id FROM direct d JOIN members m ON m.id=d.sender WHERE d.recipient=? AND NOT EXISTS(SELECT 1 FROM privileges WHERE uid=m.id AND suspended=1) AND NOT EXISTS(SELECT 1 FROM peer_blocks WHERE (owner=? AND target=m.id) OR (target=? AND owner=m.id)) AND '+visibleSQL+' ORDER BY d.id DESC LIMIT 1',id,id,id,id,id)?.id||0
 return {version:12,conversationMenuSupport:true,nicknameSupport:true,voiceSupport:true,deleteSupport:true,recallSupport:true,reviewSupport:true,imageReview:imageReviewMode,socialSupport:true,notificationSupport:true,radius:20,skyRadius:x.build>=100?50:undefined,areaSupport:true,photoSupport:true,me:{...publicInfo(me,known,get("SELECT rev FROM portraits WHERE id=?",id)?.rev),bound:!!me.pw,admin:id===1,tags:JSON.parse(me.tags),name:x.nicknameAware===true?displayName(me):me.login,account:x.nicknameAware===true?me.login:undefined,age:me.age,visible:!!me.visible},peers,ownedBlocks,selected:selected?.id||null,...batch,ack,latestIncoming,quota:q,cell:mine?.xy,minutes:Math.ceil(((mine?.freshUntil||now)-now)/60000)}
}
// Preserve IDs, old invitations, valid bearer tokens and remaining daily allowance.
db.exec(`CREATE TABLE IF NOT EXISTS full_clients(uid INTEGER PRIMARY KEY);
 CREATE TABLE IF NOT EXISTS lilac_state(uid INTEGER PRIMARY KEY,seq INTEGER NOT NULL DEFAULT 0,mute INTEGER NOT NULL DEFAULT 0);
 CREATE INDEX IF NOT EXISTS room_expiry_idx ON msgs(time);
 CREATE INDEX IF NOT EXISTS group_msg_idx ON msgs(peer,seq);
 CREATE TABLE IF NOT EXISTS room_marks(uid INTEGER PRIMARY KEY,seq INTEGER);
 CREATE TABLE IF NOT EXISTS lab_audit(at INTEGER,action TEXT,target INTEGER);
 CREATE TABLE IF NOT EXISTS upgrades(v INTEGER PRIMARY KEY);`)
function hydrate(id){
 const u=get('SELECT * FROM users WHERE id=?',id)
 if(!u)return
 run("INSERT OR IGNORE INTO members(id,login,nickname,age,visible,face,gender) VALUES(?,?,?,NULL,0,'🌸','')",id,'NT'+(100000+id),u.name)
 if(u.day===Math.floor((Date.now()+28800000)/86400000))
  run('INSERT OR IGNORE INTO usage_day VALUES(?,?,?)',id,dateKey(Date.now()),Math.min(u.used||0,3600000))
}
if(!get('SELECT 1 FROM upgrades WHERE v=27')){
 db.exec('BEGIN IMMEDIATE')
 try{
  for(const u of all('SELECT id FROM users'))hydrate(u.id)
  db.exec("INSERT INTO direct(id,sender,recipient,body,ts) SELECT seq,id,peer,text,time FROM msgs WHERE peer>0; INSERT INTO upgrades VALUES(27); COMMIT")
 }catch(e){db.exec('ROLLBACK');throw e}
}
require('./schema40.cjs')(db)
const upgraded=id=>!!get('SELECT 1 FROM full_clients WHERE uid=?',id)
function credentials(x){
 if(typeof x.pass!=='string'||x.pass.length<8||x.pass.length>80||!/[A-Za-z]/.test(x.pass)||!/[0-9]/.test(x.pass)||
  !Number.isInteger(x.age)||x.age<18||x.age>110||!['♂','♀',''].includes(x.gender)||x.agree!==true)fail(400,'请确认成年及密码要求')
 const salt=random()
 return {salt,pw:c.scryptSync(x.pass,salt,32)}
}
function bind(id,x,secrets){
 const {salt,pw}=secrets
 run('UPDATE members SET salt=?,pw=?,gender=?,age=?,visible=? WHERE id=? AND pw IS NULL',salt,pw,x.gender,x.age,+!!x.visible,id)
 run('UPDATE users SET expires=? WHERE id=?',Date.now()+7*86400000,id)
}
function fullAuth(x,addr){
 if(!take(authIP,addr,12,60000)||!take(authGlobal,'all',40,60000))return 429
 if(typeof x.name!=='string'||!/^([\p{L}\p{N}_]){2,14}$/u.test(x.name)||typeof x.pass!=='string'||x.pass.length<8||x.pass.length>80)return 400
 const m=get('SELECT * FROM members WHERE login=?',x.name)
 if(x.op==='register'){
  if(m||/^NT\d+$/i.test(x.name))return 409
  if(review.rejectText(null,'username',x.name,Date.now()))return 451
  if(typeof x.invite!=='string'||!/^\d{8}$/.test(x.invite))return 410
  const secrets=credentials(x)
  let r
  try{r=pair({name:x.name,code:x.invite},addr)}catch(e){return e.status===403?410:e.status||400}
  run('UPDATE members SET login=?,nickname=? WHERE id=?',x.name,x.name,r.id)
  bind(r.id,x,secrets)
  return {session:r.token}
 }
 if(!take(authName,hash(x.name),6,300000))return 429
 const attempt=c.scryptSync(x.pass,m?.salt||random(),32)
 if(!m?.pw||!c.timingSafeEqual(attempt,m.pw))return 401
 if(suspended(m.id))return 423
 const session=random()+random()
 run('UPDATE users SET session=?,expires=? WHERE id=?',hash(session),Date.now()+7*86400000,m.id)
 sockets.get(m.id)?.terminate();pos.delete(m.id);seen.delete(m.id);ticks.delete(m.id)
 return {session}
}
// peer=0 retains the original room and cursor. Positive peers are legacy DMs.
const roomPresence=new Map()
const cities=require('./cities.json'),{locate}=require('./locality.cjs')
const changes=new Map(),grants=new Map()
windows.push(changes)
// A cursor has no authority. A restart revokes all temporary admissions.
run('DELETE FROM city_room')
function dropCity(id){
 grants.delete(id);roomPresence.delete(id)
 run('DELETE FROM city_room WHERE uid=?',id)
 const socket=sockets.get(id)
 if(socket)socket.city=0
}
function selectedCity(uid){
 const g=grants.get(uid)
 if(!g)return 0
 const now=Date.now()
 if(now<g.start||now>=g.end||!get('SELECT id FROM users WHERE id=? AND session=? AND expires>?',uid,g.session,now)||suspended(uid)){
  dropCity(uid);return 0
 }
 return g.code
}
function cityInfo(code,id){return code?{code,name:cities[code],remaining:Math.max(0,grants.get(id).end-Date.now())}:null}
function cursorFor(id,peer){
 if(peer< -1)return get('SELECT cursor FROM city_room WHERE uid=? AND code=?',id,-peer)?.cursor||0
 return get(peer===0?'SELECT seq FROM room_marks WHERE uid=?':'SELECT seq FROM lilac_state WHERE uid=?',id)?.seq||0
}
function changeCity(id,x,session){
 const prior=selectedCity(id)
 if(x.op==='cityLeave'){dropCity(id);notify({type:'refresh',reconcile:true},id);return {city:null}}
 if(!take(changes,id,6,60000))return 429
 const code=locate(x)
 if(!code){dropCity(id);notify({type:'refresh',reconcile:true},id);return 409}
 if(prior!==code){
  dropCity(id)
  const last=get('SELECT MAX(seq) seq FROM msgs WHERE peer=?',-code).seq||0
  run('INSERT INTO city_room VALUES(?,?,?)',id,code,last)
 }
 const start=Date.now()
 grants.set(id,{code,session,start,end:start+300000-x.ageMs})
 const socket=sockets.get(id)
 if(socket?.regional)socket.city=code
 notify({type:'refresh',reconcile:true},id)
 return {city:cityInfo(code,id)}
}
function viewers(id,peer,now,allowed){
 const ids=[]
 for(const [uid,v] of roomPresence){
  if(now-v.at>15000||(v.peer< -1&&selectedCity(uid)!==-v.peer)){roomPresence.delete(uid);continue}
  if(peer===v.peer&&nowOnline(uid)&&(allowed?allowed.has(uid):visibleMember(id,uid)))ids.push(uid)
 }
 return ids
}
function muteRoom(id,peer,until){
 if(peer!==-1)run('UPDATE users SET mute=? WHERE id=?',until,id)
 else run('INSERT INTO lilac_state(uid,mute) VALUES(?,?) ON CONFLICT(uid) DO UPDATE SET mute=excluded.mute',id,until)
}
function admin(id,x,peer){
 if(id!==1)return 403
 const t=x.uid,op=x.command
 const now=Date.now()
 if(op==='invite')return {code:issue(db,false)}
 if(op!=='list'){
  if(!Number.isInteger(t)||!member(t))return 400
  if(['resume','vip','free'].includes(op)&&get("SELECT 1 FROM exit_requests WHERE uid=? AND status='closed'",t))return 409
  if(op==='vip'||op==='free'){
   run('INSERT INTO privileges(uid,until_ms) VALUES(?,?) ON CONFLICT(uid) DO UPDATE SET until_ms=excluded.until_ms',t,op==='vip'?now+30*86400000:0)
  }else if(['mute','unmute'].includes(op)&&t!==1)muteRoom(t,peer,op==='mute'?now+600000:0)
  else if(['suspend','resume'].includes(op)&&t!==1){
   run('INSERT INTO privileges(uid,suspended) VALUES(?,?) ON CONFLICT(uid) DO UPDATE SET suspended=excluded.suspended',t,+(op==='suspend'))
   if(op==='suspend'){pos.delete(t);seen.delete(t);ticks.delete(t);sockets.get(t)?.terminate()}
  }else if(['dismiss','hide'].includes(op)&&Number.isSafeInteger(x.seq)){
   if(!get('SELECT 1 FROM group_cases WHERE seq=? AND peer=? AND target=? AND closed IS NULL',x.seq,peer,t))return 404
   db.exec('BEGIN IMMEDIATE')
   try{
    run("UPDATE msgs SET retracted=CASE WHEN ?='hide' THEN 1 ELSE retracted END,text=CASE WHEN ?='hide' THEN '已由管理员撤回' ELSE text END,report=0 WHERE peer=? AND seq=? AND id=?",op,op,peer,x.seq,t)
    run('UPDATE group_cases SET closed=?,decision=?,actor=?,excerpt=NULL WHERE seq=?',now,op,id,x.seq)
    db.exec('COMMIT')
   }catch(e){db.exec('ROLLBACK');throw e}
  }else if(['done','remove'].includes(op)&&Number.isInteger(x.reportId)){
   const table=x.social?'social_reports':'moderation'
   const r=get("SELECT * FROM "+table+" WHERE id=? AND target=? AND status='pending'",x.reportId,t)
   if(!r)return 404
   if(op==='remove'&&x.social)run('UPDATE '+(r.kind==='post'?'social_posts':'social_comments')+' SET hidden=1 WHERE id=? AND author=?',r.content_id,t)
   run("UPDATE "+table+" SET status='resolved' WHERE id=?",x.reportId)
  }else return 400
  run('INSERT INTO lab_audit VALUES(?,?,?)',now,op,t)
  run('INSERT INTO events40 VALUES(?,?,?,?,?)',now,id,op,t,x.seq||x.reportId||null)
  notify({type:'refresh',reconcile:op==='hide'})
 }
 return {memberLimit,people:all("SELECT m.id,COALESCE(NULLIF(m.nickname,''),m.login) name, CASE WHEN ?=-1 THEN COALESCE(l.mute,0) ELSE u.mute END > ? muted,p.until_ms>? vip,p.suspended FROM members m JOIN users u ON m.id=u.id LEFT JOIN privileges p ON p.uid=m.id LEFT JOIN lilac_state l ON l.uid=m.id",peer,now,now),
 reports:x.regional===true?all("SELECT seq,target id,excerpt text,opened FROM group_cases WHERE peer < -1 AND closed IS NULL ORDER BY opened LIMIT 50"):all("SELECT seq,target id,excerpt text,opened FROM group_cases WHERE peer=? AND closed IS NULL ORDER BY opened LIMIT 50",peer),
 cases:all(`SELECT id,target,reason,note,0 social,NULL content FROM moderation WHERE status='pending'
  UNION ALL SELECT id,target,reason,note,1 social,CASE WHEN kind='post' THEN (SELECT body FROM social_posts WHERE id=content_id) ELSE (SELECT body FROM social_comments WHERE id=content_id) END content
  FROM social_reports WHERE status='pending' LIMIT 60`)}
}
// One short-lived acknowledgement per authenticated member. Cache only IDs
// and digests, never messages, coordinates, photos or bearer tokens.
const baselines=new Map()
const hasRoomPhotos=({build,features})=>Number.isSafeInteger(build)&&
 (build>=83&&build<=89||build===92||build>92&&features==='delta1-room1')
const hasDelta=x=>[75,76,82].includes(x.build)||hasRoomPhotos(x)
function syncPeers(x,id,session,out,now){
 const previous=baselines.get(id)
 baselines.delete(id)
 for(const [uid,b] of baselines){
  if(b.until>now)break
  baselines.delete(uid)
 }
 if(!hasDelta(x)||x.delta!==1||!['sync','loc','send'].includes(x.op))return
 const match=previous&&previous.session===session&&previous.until>now&&previous.cursor===x.cursor
 const rows=new Map(),changes=[]
 for(const peer of out.peers){
  const digest=c.hash('sha256',JSON.stringify({...peer,jpeg:undefined}))
  rows.set(peer.id,digest)
  if(match&&(previous.rows.get(peer.id)!==digest||peer.jpeg))changes.push(peer)
 }
 const thread=out.selected?c.hash('sha256',JSON.stringify([out.selected,out.chatRevision,out.messages])):null
 const digests=new Map()
 if(out.selected&&Array.isArray(out.messages)){
  for(const m of out.messages)digests.set(m.id,c.hash('sha256',JSON.stringify(m)))
 }
 if(match){
  if(thread&&previous.thread===thread){
   delete out.messages
   out.sameThread=true
  }else if(x.reuse===1&&out.selected&&previous.selected===out.selected&&digests.size){
   out.messages=out.messages.map(m=>previous.digests.get(m.id)===digests.get(m.id)?m.id:m)
  }
  out.base=previous.cursor
  out.removed=[...previous.rows.keys()].filter(k=>!rows.has(k))
  out.peers=changes
 }
 out.cursor=random()
 baselines.set(id,{session,rows,thread,digests,selected:out.selected,cursor:out.cursor,until:now+120000})
 if(baselines.size>maxPeer)baselines.delete(baselines.keys().next().value)
}
function request(x,token,addr){
 if(!x||x.version!==12||typeof x.op!=='string')return 426
 const previous=x.build===102
 if(x.build!==105&&x.build!==106&&!previous&&x.op!=='inbox')return 426
 if(previous&&['send','privateKeys','cityJoin','cityRoom','cityLeave','citySelect','cityList'].includes(x.op))return 426
 if(requireAdult&&x.op==='register')return 403
 if(['login','register'].includes(x.op))return fullAuth(x,addr)
 const session=hash(token)
 const user=get('SELECT id FROM users WHERE session=? AND expires>?',session,Date.now())
 if(!user)return 401
 const id=user.id
 if(suspended(id)&&x.op!=='logout')return 423
 if(requireAdult&&!['login','logout','exitRequest','confirmExit','hide','cityLeave','pause','reviewCancel','report','reportContent'].includes(x.op)&&!eligible(id))return 403
 if(!upgraded(id)){
  run('INSERT INTO full_clients VALUES(?)',id)
  run('UPDATE users SET expires=MAX(expires,?) WHERE id=?',Date.now()+7*86400000,id)
 }
 if(x.op==='confirmExit'){
  if(id===1||x.number!=='NT'+(100000+id)||!Number.isSafeInteger(x.opened))return 400
  const now=Date.now()
  db.exec('BEGIN IMMEDIATE')
  try{
   if(!run("UPDATE exit_requests SET status='closed',updated=? WHERE uid=? AND opened=? AND status='approved'",now,id,x.opened).changes){
    db.exec('ROLLBACK');return 409
   }
   // Preserve the identity slot, counterpart history and moderation records.
   run('UPDATE users SET session=NULL,expires=0,name=? WHERE id=?','closed:'+id,id)
   run("UPDATE members SET login=?,nickname='已注销用户',pw=NULL,salt=NULL,age=NULL,gender='',face='',visible=0,bio='',tags='[]',session=NULL WHERE id=?",'closed:'+id,id)
   run('INSERT INTO privileges(uid,suspended) VALUES(?,1) ON CONFLICT(uid) DO UPDATE SET suspended=1,until_ms=0',id)
   run('DELETE FROM eligibility106 WHERE uid=?',id)
   vault.drop(id)
   run('DELETE FROM city_room WHERE uid=?',id)
   run('DELETE FROM portraits WHERE id=?',id)
   run('DELETE FROM follows WHERE owner=? OR target=?',id,id)
   run('UPDATE social_posts SET hidden=1 WHERE author=?',id)
   run('DELETE FROM social_stars WHERE recipient=? OR actor=?',id,id)
   run('DELETE FROM social_alerts WHERE recipient=? OR cid IN (SELECT id FROM social_comments WHERE author=?) OR post IN (SELECT id FROM social_posts WHERE author=?)',id,id,id)
   run('DELETE FROM social_links WHERE cid IN (SELECT id FROM social_comments WHERE author=?) OR parent IN (SELECT id FROM social_comments WHERE author=?)',id,id)
   run('UPDATE social_comments SET hidden=1 WHERE author=?',id)
   run("UPDATE review_jobs SET status='cancelled',jpeg=NULL,body='',decided=? WHERE owner=? AND status='pending'",now,id)
   run("INSERT INTO events40 VALUES(?,?,'closed',?,0)",now,id,id)
   db.exec('COMMIT')
  }catch(e){db.exec('ROLLBACK');throw e}
  grants.delete(id);sockets.get(id)?.terminate();baselines.delete(id);pos.delete(id);ticks.delete(id);seen.delete(id);roomPresence.delete(id)
  notify({type:'refresh',reconcile:true})
  return {closed:true,receipt:{opened:x.opened,closed:now}}
 }
 if(x.op==='exitRequest'){
  if(id===1||!take(reqMember,id,90,60000))return 403
  const now=Date.now()
  if(x.cancel===true)run("UPDATE exit_requests SET status='cancelled',updated=? WHERE uid=? AND status IN ('pending','review','approved')",now,id)
  else run("INSERT INTO exit_requests VALUES(?,?,'pending',?) ON CONFLICT(uid) DO UPDATE SET status='pending',opened=excluded.opened,updated=excluded.updated WHERE status NOT IN('pending','review','approved','closed')",id,now,now)
  const ticket=get('SELECT status,opened,updated FROM exit_requests WHERE uid=?',id)
  return {exit:ticket?.status||'none',exitOpened:ticket?.opened,exitUpdated:ticket?.updated}
 }
 if(x.op==='bind'){
  if(!take(reqMember,id,90,60000))return 429
  if(member(id).pw)return 409
  bind(id,x,credentials(x));return {ok:true}
 }
 x={...x,regional:true}
 if(['citySelect','cityList'].includes(x.op))return 409
 if(['cityJoin','cityLeave','cityRoom'].includes(x.op)){
  if(!take(reqMember,id,90,60000))return 429
  if(x.op!=='cityRoom')return changeCity(id,x,session)
  const code=selectedCity(id)
  if(!code||x.city!==code||x.roomId!==1)return 409
  const result=room(id,{...x,campus:true},-code)
  if(typeof result==='object')result.city=code
  return result
 }
 if(x.regional===true&&['room','room2'].includes(x.op))return 409
 if(x.op==='manage2'||x.op==='room2'){
  if(x.roomId!==2)return 400
  x={...x,op:x.op.slice(0,-1)}
 }else if(x.roomId===2)return 400
 if(x.roomId!==undefined&&x.roomId!==1&&x.roomId!==2)return 400
 const peer=x.roomId===2?-1:0
 if(x.op==='logout'){baselines.delete(id);dropCity(id)}
 if(x.op==='logout'||x.op==='pause'||x.op==='sync'&&!x.viewingRoom)roomPresence.delete(id)
 if(x.op==='manage'){
  if(!take(reqMember,id,90,60000))return 429
  if(x.regional===true&&['dismiss','hide'].includes(x.command)){
   const ref=get('SELECT peer FROM group_cases WHERE seq=? AND closed IS NULL',x.seq)
   if(!ref||ref.peer>=-1)return 404
   return admin(id,x,ref.peer)
  }
  return admin(id,x,peer)
 }
 if(x.op==='room'){
  if(!take(reqMember,id,90,60000))return 429
  return room(id,x,peer)
 }
 const response=handle(x,id)
 if(previous&&Array.isArray(response?.messages)){
  response.messages=response.messages.map(m=>m.legacy||m.recalled?m:{id:m.id,ts:m.ts,mine:m.mine,kind:'text',body:'[加密消息，请升级后查看]'})
 }
 if(response?.me&&!previous){
  response.private104=true
  response.deviceKey=get('SELECT fp FROM nt104_keys WHERE uid=?',id)?.fp||null
  const key=response.selected?get('SELECT pub,fp FROM nt104_keys WHERE uid=?',response.selected):null
  response.peerKey=key&&x.knownPeer===key.fp?'same':key?.pub||null
 }
 if(response?.me){
  const now=Date.now()
  if(x.build>=98)response.socialSignals=socialSignals(id)
  const ticket=get('SELECT status,opened,updated FROM exit_requests WHERE uid=?',id)
  if(hasDelta(x))response.capabilities={idlePulse:true,roomPhotos:hasRoomPhotos(x)&&!manualImages}
  response.exit=ticket?.status||'none'
  if(ticket){response.exitOpened=ticket.opened;response.exitUpdated=ticket.updated}
  const build=hasDelta(x)?(x.build===105&&x.clientRev===106?106:x.build):x.build===74?74:x.build===73?73:x.build===72?72:x.campus===true?70:0
  run('INSERT INTO activity VALUES(?,?,?,?) ON CONFLICT(uid,day) DO UPDATE SET stamp=excluded.stamp,build=excluded.build WHERE stamp<excluded.stamp-60000 OR build<>excluded.build',id,dateKey(now),now,build)
  const allowed=new Set([id,...response.peers.map(p=>p.id)])
  function snapshot(peer){
   const cursor=cursorFor(id,peer)
   const unread=get('SELECT COUNT(*) n FROM msgs WHERE peer=? AND id<>? AND retracted=0 AND seq>? AND time>? AND NOT EXISTS (SELECT 1 FROM peer_blocks WHERE (owner=? AND target=msgs.id) OR (target=? AND owner=msgs.id)) AND NOT EXISTS (SELECT 1 FROM privileges WHERE uid=msgs.id AND suspended=1)',peer,id,cursor,now-86400000,id,id).n
   const result={roomId:peer===-1?2:1,unread}
   if(x.roomPreview===true){
    const latest=roomWindow(id,now,1,peer)[0]
    result.preview=latest?{id:latest.id,text:Array.from(latest.text).slice(0,80).join('')}:null
    if(x.campus===true){
     const ids=viewers(id,peer,now,allowed)
     result.online=ids.length;result.faces=ids.slice(0,3);result.time=latest?.time||0
    }
   }
   return result
  }
  if(x.regional===true){
   const code=previous?0:selectedCity(id)
   response.city=cityInfo(code,id)
   response.rooms=code?[snapshot(-code)]:[]
   response.roomUnread=response.rooms[0]?.unread||0
   response.roomPreview=response.rooms[0]?.preview||null
  }else{
   const first=snapshot(0)
   response.roomUnread=first.unread
   if(x.roomPreview===true)response.roomPreview=first.preview
   if(x.campus===true){
    response.rooms=[first,snapshot(-1)]
    response.roomUnread+=response.rooms[1].unread
   }
  }
  syncPeers(x,id,session,response,now)
  if(x.op==='nickname')notify({type:'refresh'})
 }
 return response
}
// Authenticated WSS reconnect: authoritative unread metadata only (no bodies,
 // no location, no mutations of presence, quota or read marks).
function unreadSnapshot(id,campus,now=Date.now(),limit=maxPeer,regional=false){
 if(!member(id)||suspended(id))return []
 const rows=all(`SELECT d.sender AS peer,MAX(d.id) AS seq,COUNT(*) AS unread
  FROM direct d JOIN members m ON m.id=d.sender
  LEFT JOIN read_marks r ON r.owner=d.recipient AND r.peer=d.sender
  WHERE d.recipient=:viewer AND d.sender<=:limit AND d.recalled=0 AND d.id>COALESCE(r.last,0) AND ${peerVisible}
  AND NOT EXISTS(SELECT 1 FROM privileges WHERE uid=d.sender AND suspended=1)
  AND NOT EXISTS(SELECT 1 FROM peer_blocks WHERE (owner=:viewer AND target=d.sender) OR (target=:viewer AND owner=d.sender))
  GROUP BY d.sender ORDER BY d.sender`,{viewer:id,limit})
 const city=regional?selectedCity(id):0
 for(const peer of regional?(city?[-city]:[]):campus?[0,-1]:[0]){
  const cursor=cursorFor(id,peer)
  const row=get(`SELECT MAX(r.seq) AS seq,COUNT(*) AS unread FROM msgs r
   JOIN members m ON m.id=r.id WHERE r.peer=? AND r.id<>? AND r.seq>? AND r.time>? AND r.retracted=0
   AND NOT EXISTS(SELECT 1 FROM privileges WHERE uid=r.id AND suspended=1)
   AND NOT EXISTS(SELECT 1 FROM peer_blocks WHERE (owner=? AND target=r.id) OR (target=? AND owner=r.id))`,peer,id,cursor,now-86400000,id,id)
  if(row.unread)rows.push(regional?{regional:true,peer:0,...row}:{peer,...row})
 }
 return rows
}
function roomWindow(id,now,limit,peer){
 return all(`SELECT r.seq,r.id,r.text,r.time FROM msgs r
  JOIN members m ON m.id=r.id
  WHERE r.peer=? AND r.time>? AND NOT EXISTS(SELECT 1 FROM privileges WHERE uid=r.id AND suspended=1)
    AND NOT EXISTS(SELECT 1 FROM peer_blocks WHERE (owner=? AND target=r.id) OR (target=? AND owner=r.id))
  ORDER BY r.seq DESC LIMIT ?`,peer,now-86400000,id,id,limit)
}
function room(id,x,peer){
 const now=Date.now(),q=quota(id,now,true)
 if(x.command==='image'){
  if(!Number.isSafeInteger(x.seq))return 400
  const media=get('SELECT r.id,m.jpeg FROM room_media m JOIN msgs r ON r.seq=m.seq WHERE r.seq=? AND r.peer=? AND r.time>? AND m.ts>?',x.seq,peer,now-86400000,now-86400000)
  if(!media||!visibleMember(id,media.id))return 404
  return {roomId:peer===-1?2:1,seq:x.seq,jpeg:Buffer.from(media.jpeg).toString('base64')}
 }
 markActive(id,now)
 roomPresence.set(id,{peer,at:now})
 if(x.command==='report'){
  if(!Number.isSafeInteger(x.seq))return 400
  const msg=get('SELECT * FROM msgs WHERE seq=? AND peer=? AND id<>? AND time>?',x.seq,peer,id,now-86400000)
  if(!msg||!visibleMember(id,msg.id))return 403
  run('UPDATE msgs SET report=1 WHERE seq=?',x.seq);notify({type:'refresh'},1)
 }
 let muted=(get(peer!==-1?'SELECT mute FROM users WHERE id=?':'SELECT mute FROM lilac_state WHERE uid=?',id)?.mute||0)>now
 const photo=x.command==='photo',sending=photo||x.command==='send'
 if(!photo&&x.jpeg!==undefined)return 400
 let duplicate=false,bytes=null,digest,text,photoSeq
 if(sending){
  if(photo){
   if(manualImages||!hasRoomPhotos(x))return 426
   if(x.text!==undefined||!x.clientId)return 400
   bytes=jpegBytes(x.jpeg)
   if(!bytes||bytes.length>80000)return 400
   text='[图片]'
   digest='jpg:'+hash(bytes)
  }else{
   if(typeof x.text!=='string'||!x.text.trim()||x.text.length>300)return 400
   text=x.text.trim();digest=hash(text)
  }
  if(x.clientId!=null){
   if(typeof x.clientId!=='string'||!/^[a-f0-9]{32}$/.test(x.clientId))return 400
   const prior=get('SELECT * FROM group_sends WHERE uid=? AND nonce=?',id,x.clientId)
   if(prior&&(prior.peer!==peer||prior.digest!==digest))return 409
   duplicate=!!prior
   if(photo&&prior)photoSeq=prior.seq
  }
 }
 if(sending&&!duplicate){
  if(!q.vip&&!q.left)return 402
  if(muted)return 403
  if(photo){
   if(review.isBanned(bytes))return 451
   const midnight=Math.floor((now+28800000)/86400000)*86400000-28800000
   if(get("SELECT COUNT(*) n FROM group_sends WHERE uid=? AND ts>=? AND digest LIKE 'jpg:%'",id,midnight).n>=20)return 422
   if(get('SELECT COALESCE(SUM(raw_bytes),0) n FROM room_media').n+bytes.length>96*1024*1024)return 507
  }else if(review.rejectText(id,'chat',text,now)||/刷单返利|加微|代开发票/.test(text))return 451
  if(now-(last.get(id)||0)<400)return 429
  const repeat=photo?get('SELECT count(*) n FROM group_sends WHERE uid=? AND peer=? AND digest=? AND ts>?',id,peer,digest,now-10000)
   :get('SELECT count(*) n FROM msgs WHERE id=? AND peer=? AND text=? AND time>?',id,peer,text,now-10000)
  if(repeat.n>=2){
   muteRoom(id,peer,now+600000);muted=true
  }else{
   let seq
   db.exec('BEGIN IMMEDIATE')
   try{
    seq=run('INSERT INTO msgs(id,peer,text,time) VALUES(?,?,?,?)',id,peer,text,now).lastInsertRowid
    if(photo){
     run('INSERT INTO room_media VALUES(?,?,?,?)',seq,bytes,bytes.length,now)
     photoSeq=seq
    }
    if(x.clientId)run('INSERT INTO group_sends VALUES(?,?,?,?,?,?)',id,x.clientId,peer,digest,seq,now)
    db.exec('COMMIT')
   }catch(e){db.exec('ROLLBACK');throw e}
   last.set(id,now)
   notify({type:'message',msg:{seq,id,peer,text,time:now}},0,id)
   run('DELETE FROM msgs WHERE time<? OR (peer=? AND seq<=(SELECT seq FROM msgs WHERE peer=? ORDER BY seq DESC LIMIT 1 OFFSET 3000))',now-86400000,peer,peer)
  }
 }
 if(Number.isSafeInteger(x.readSeq)&&get('SELECT 1 FROM msgs WHERE seq=? AND peer=?',x.readSeq,peer)){
  if(peer< -1)run('UPDATE city_room SET cursor=MAX(cursor,?) WHERE uid=? AND code=?',x.readSeq,id,-peer)
  else if(peer===-1)run('INSERT INTO lilac_state(uid,seq) VALUES(?,?) ON CONFLICT(uid) DO UPDATE SET seq=MAX(seq,excluded.seq)',id,x.readSeq)
  else run('INSERT INTO room_marks VALUES(?,?) ON CONFLICT(uid) DO UPDATE SET seq=MAX(seq,excluded.seq)',id,x.readSeq)
 }
 // Start at the oldest unseen page. Require an explicit advance when a backlog spans pages.
 const cursor=cursorFor(id,peer)
 const first=x.paged===true?all(`SELECT seq,id,text,time FROM msgs r WHERE peer=? AND seq>? AND time>? AND NOT EXISTS(SELECT 1 FROM privileges WHERE uid=r.id AND suspended=1) AND NOT EXISTS(SELECT 1 FROM peer_blocks WHERE (owner=? AND target=r.id) OR (target=? AND owner=r.id)) ORDER BY seq LIMIT 51`,peer,cursor,now-86400000,id,id):[]
 const more=first.length>50
 const messages=(more?first.slice(0,50):roomWindow(id,now,50,peer).reverse()).map(m=>({...m,name:displayName(member(m.id))}))
 if(hasRoomPhotos(x)){
  for(const m of messages)if(m.text==='[图片]'){
   const row=get('SELECT raw_bytes FROM room_media WHERE seq=? AND ts>?',m.seq,now-86400000)
   if(row)m.imageBytes=row.raw_bytes
  }
 }
 return {roomPhotos:hasRoomPhotos(x)&&!manualImages,photoSeq,messages,more,muted,quota:q,roomId:peer===-1?2:1,online:x.campus===true?viewers(id,peer,now).length:all('SELECT id FROM members').filter(u=>visibleMember(id,u.id)&&nowOnline(u.id)).length}
}
return {security,eligible,manualImages,vault,admin,seen,selectedCity,roomPresence,pos,request,hydrate,blocked,suspended,upgraded,quota,member,review,unreadSnapshot}
}
