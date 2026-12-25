'use strict'
const fs=require('node:fs'),c=require('node:crypto'),path=require('node:path')
const hash=v=>c.createHash('sha256').update(v).digest('hex')
const {createMatcher,normalize}=require('./matcher.cjs')
const defaults={
 '色情招揽':['有偿约炮','裸聊收费','裸聊加微信','出售色情网','出售成人视频','买卖成人视频','未成年人裸照','出售裸照','裸聊收费加好友','色情服务上门','色情服務上門','成人视频付费下载','出售偷拍视频','未成年人色情交易','裸照有偿出售'],
 '诈骗招揽':['刷单返利','刷单垫付','代办假证','代办假身份证','出售银行卡','出售银行账号','出售实名账号','保证稳赚不赔','冒充客服退款','兼职刷单返佣','垫资刷单返佣','刷单包赚','套取验证码','出租实名银行卡','倒卖实名账号','代办假学历证书','博彩代理招募','赌博平台返佣','杀猪盘招人'],
 '违法交易':['出售毒品','出售冰毒','出售枪支弹药','买卖公民个人信息','出售身份证信息','倒卖公民个人信息','出售个人开房记录','出售个人定位信息','出售高仿假证'],
 '色情低俗':['zhāopiáo服务','zhaopiao服务','you偿约炮','luoliao收费','招嫖服务','同城有偿约','裸聊付费','上门色情按摩','出售色情视频','成人视频购买','招募色情主播'],
 '赌博引流':['赌博平台代理','博彩充值返现','网络赌场开户','赌场代理招募','赌博平台代理招募','投注返佣','私彩代理'],
 '诈骗推广':['shuadan返利','shuadan垫付','刷单赚钱','刷单佣金','垫付返利','兼职垫付返现','冒充公检法','代收验证码','安全账户转账','高薪刷单','虚假贷款解冻费','投资保本翻倍'],
 '违法招揽':['买卖毒品','代购毒品','出售窃听设备','出售盗刷银行卡','买卖身份证','出售他人住址','购买泄露个人资料'],
 '人身攻击':['去死吧','你全家不得好死','弄死你全家','我要打死你','曝光你家地址','威胁你家人'],
 '公共安全与政治暴力':['招募恐怖组织成员','号召恐怖袭击','煽动暴力袭击政府机构','招募暴力袭击人员','号召攻击政府机构','鼓动杀害政府人员','招募极端暴力组织成员'],
 '内测明确风险':['裸聊','luoliao','约炮','yuepao','招嫖','zhaopiao','招妓','色情交易','付费裸照','有偿陪睡','杀了你','杀死你','弄死你','打死你','砍死你','sha le ni','shasini','出租银行卡','收购验证码','赌博群招募','网赌代理','黑彩代理','号召暴力袭击'],
 '骚扰威胁':['我要杀了你','杀你全家','威胁曝光裸照','曝光你的裸照','不转钱就曝光裸照','不转钱就发裸照','不付钱就发你的裸照']
}
function createReview(db,cfg,overlayFile){
 const run=(s,...a)=>db.prepare(s).run(...a),get=(s,...a)=>db.prepare(s).get(...a),all=(s,...a)=>db.prepare(s).all(...a)
 db.exec(`
 CREATE TABLE IF NOT EXISTS review_jobs(id INTEGER PRIMARY KEY,owner INTEGER NOT NULL,kind TEXT NOT NULL,target INTEGER NOT NULL DEFAULT 0,nonce TEXT NOT NULL,body TEXT NOT NULL DEFAULT '',jpeg BLOB,digest TEXT NOT NULL,content_hash TEXT NOT NULL,ts INTEGER NOT NULL,status TEXT NOT NULL DEFAULT 'pending',decided INTEGER,result_id INTEGER,UNIQUE(owner,kind,nonce));
 CREATE INDEX IF NOT EXISTS review_owner ON review_jobs(owner,id);
 CREATE INDEX IF NOT EXISTS review_pending ON review_jobs(status,id);
 CREATE TABLE IF NOT EXISTS review_banned_images(digest TEXT PRIMARY KEY,ts INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS review_text_events(id INTEGER PRIMARY KEY,owner INTEGER,field TEXT NOT NULL,category TEXT NOT NULL,digest TEXT NOT NULL,ts INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS review_event_ts ON review_text_events(ts);
 `)
 const matcher=createMatcher(cfg,defaults,overlayFile)
 const {rules,checkText}=matcher
 function rejectText(owner,field,text,now=Date.now()){
  const cat=checkText(text)
  if(!cat)return false
  const digest=hash(normalize(text))
  if(!get('SELECT id FROM review_text_events WHERE owner IS ? AND field=? AND digest=? AND ts>?',owner,field,digest,now-60000))
   run('INSERT INTO review_text_events(owner,field,category,digest,ts) VALUES(?,?,?,?,?)',owner,field,cat,digest,now)
  return true
 }
 const summary=r=>({id:r.id,kind:r.kind,target:r.target,status:r.status,ts:r.ts,decided:r.decided,resultId:r.result_id})
 function expire(now=Date.now()){
  run("UPDATE review_jobs SET status='expired',jpeg=NULL,body='',decided=? WHERE status='pending' AND ts<?",now,now-7*86400000)
  run("DELETE FROM review_jobs WHERE status<>'pending' AND decided<?",now-30*86400000)
  run('DELETE FROM review_text_events WHERE ts<?',now-30*86400000)
  run('DELETE FROM review_text_events WHERE id NOT IN (SELECT id FROM review_text_events ORDER BY id DESC LIMIT 10000)')
  for(const name of fs.readdirSync('.'))if(/^review-\d+\.jpg$/.test(name)){
   const id=Number(name.slice(7,-4))
   if(!get("SELECT id FROM review_jobs WHERE id=? AND status='pending'",id))try{fs.unlinkSync(name)}catch{}
  }
 }
 function queue(owner,kind,target,nonce,body,jpg,now){
  if(typeof nonce!=='string'||! /^[a-f0-9]{32}$/.test(nonce))return 400
  const digest=hash(jpg),contentHash=hash(JSON.stringify([target,body,digest]))
  const old=get('SELECT * FROM review_jobs WHERE owner=? AND kind=? AND nonce=?',owner,kind,nonce)
  if(old)return old.content_hash===contentHash?{review:summary(old)}:409
  if(get('SELECT digest FROM review_banned_images WHERE digest=?',digest))return 451
  if(get("SELECT count(*) n FROM review_jobs WHERE owner=? AND status='pending'",owner).n>=10||
     get('SELECT count(*) n FROM review_jobs WHERE owner=? AND ts>?',owner,now-86400000).n>=30||
     get("SELECT count(*) n FROM review_jobs WHERE status='pending'").n>=200||
     (get('SELECT SUM(length(jpeg)) n FROM review_jobs').n||0)+jpg.length>26*1024*1024)return 429
  db.exec('BEGIN IMMEDIATE')
  try{
   if(kind==='avatar')cancelAvatar(owner,now)
   const id=Number(run('INSERT INTO review_jobs(owner,kind,target,nonce,body,jpeg,digest,content_hash,ts) VALUES(?,?,?,?,?,?,?,?,?)',owner,kind,target,nonce,body,jpg,digest,contentHash,now).lastInsertRowid)
   db.exec('COMMIT');return {review:summary(get('SELECT * FROM review_jobs WHERE id=?',id))}
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 function cancelAvatar(owner,now){
  run("UPDATE review_jobs SET status='cancelled',jpeg=NULL,body='',decided=? WHERE owner=? AND kind='avatar' AND status='pending'",now,owner)
 }
 function own(owner){return all('SELECT id,kind,target,status,ts,decided,result_id FROM review_jobs WHERE owner=? ORDER BY id DESC LIMIT 60',owner).map(summary)}
 function cancel(owner,id){
  return run("UPDATE review_jobs SET status='cancelled',jpeg=NULL,body='',decided=? WHERE id=? AND owner=? AND status='pending'",Date.now(),id,owner).changes?{ok:true}:404
 }
 const isActive=id=>!!get('SELECT id FROM members WHERE id=?',id)&&!get('SELECT suspended FROM privileges WHERE uid=?',id)?.suspended
 const isBlocked=(a,b)=>!!get('SELECT 1 FROM peer_blocks WHERE (owner=? AND target=?) OR (owner=? AND target=?)',a,b,b,a)
 function decide(id,approve,now=Date.now()){
  db.exec('BEGIN IMMEDIATE')
  try{
   const j=get("SELECT * FROM review_jobs WHERE id=? AND status='pending'",id)
   if(!j)throw Error('任务不存在或已处理')
   if(!j.jpeg||!isActive(j.owner)||j.ts<now-7*86400000||(j.kind==='chat'&&(!isActive(j.target)||isBlocked(j.owner,j.target)))||(j.kind==='post'&&checkText(j.body))){
    run("UPDATE review_jobs SET status='cancelled',jpeg=NULL,body='',decided=? WHERE id=?",now,id);db.exec('COMMIT');return {id,status:'cancelled'}
   }
   let result=null,status=approve?'approved':'rejected'
   if(approve){
    if(get('SELECT 1 FROM review_banned_images WHERE digest=?',j.digest))throw Error('该图片已被拒绝，不可批准')
    if(j.kind==='avatar'){
     const b64=Buffer.from(j.jpeg).toString('base64')
     run('INSERT OR REPLACE INTO portraits VALUES(?,?,?)',j.owner,hash(b64),b64);result=j.owner
    }else if(j.kind==='post'){
     if(get('SELECT COUNT(*) n FROM social_posts').n>=1000||(get('SELECT SUM(raw_bytes) n FROM social_media').n||0)+j.jpeg.length>64*1024*1024)throw Error('动态存储额度已满')
     result=Number(run('INSERT INTO social_posts(author,body,ts,nonce) VALUES(?,?,?,?)',j.owner,j.body,now,j.nonce).lastInsertRowid)
     run('INSERT INTO social_media VALUES(?,?,?)',result,j.jpeg,j.jpeg.length)
    }else if(j.kind==='chat'){
     if((get('SELECT SUM(raw_bytes) n FROM direct_media').n||0)+j.jpeg.length>96*1024*1024)throw Error('聊天图片存储额度已满')
     result=Number(run("INSERT INTO direct(sender,recipient,body,ts,kind,client_id,content_hash) VALUES(?,?,?,?,'image',?,?)",j.owner,j.target,'[图片]',now,j.nonce,j.digest).lastInsertRowid)
     run('INSERT INTO direct_media VALUES(?,?,?)',result,j.jpeg,j.jpeg.length)
    }else throw Error('未知审核类型')
   }else{
    run('INSERT OR IGNORE INTO review_banned_images VALUES(?,?)',j.digest,now)
    // Reject byte-identical pending images as well, but do not expose their authors.
    run("UPDATE review_jobs SET status='rejected',jpeg=NULL,body='',decided=? WHERE status='pending' AND digest=?",now,j.digest)
   }
   run('UPDATE review_jobs SET status=?,jpeg=NULL,body=\'\',decided=?,result_id=? WHERE id=?',status,now,result,id)
   db.exec('COMMIT');return {id,status,resultId:result}
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 const isBanned=jpg=>!!get('SELECT 1 FROM review_banned_images WHERE digest=?',hash(jpg))
 return {rejectText,queue,own,cancel,cancelAvatar,expire,decide,rules,isBanned,summary:matcher.summary}
}
module.exports={createReview,defaults}
