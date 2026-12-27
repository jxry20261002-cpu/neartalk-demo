'use strict'
// Invited beta. No plaintext fallback for new private messages.
const c=require('node:crypto')
const day=86400000
const hash=b=>c.hash('sha256',b)
const un64=(s,max)=>{
 if(typeof s!=='string'||s.length>max||s.length<8)return null
 const b=Buffer.from(s,'base64')
 return b.toString('base64')===s?b:null
}
module.exports=function(db,sql){
 const {get,run,allowed,visibleSQL,jpegBytes}=sql
 const {ceiling}=sql.origin
 if(!get("SELECT name FROM sqlite_master WHERE name='nt104_boxes'")&&get('SELECT 1 FROM direct WHERE id>? LIMIT 1',ceiling))throw Error('Unexpected unsealed records')
 db.exec(`PRAGMA secure_delete=ON;
 CREATE TABLE IF NOT EXISTS nt104_seq(last INTEGER NOT NULL);
 INSERT INTO nt104_seq SELECT COALESCE(MAX(id),0) FROM direct HAVING NOT EXISTS(SELECT 1 FROM nt104_seq);
 CREATE TABLE IF NOT EXISTS nt104_keys(uid INTEGER PRIMARY KEY,pub TEXT UNIQUE,fp TEXT UNIQUE);
 CREATE TABLE IF NOT EXISTS nt104_boxes(mid INTEGER PRIMARY KEY,packet BLOB NOT NULL);
 CREATE TABLE IF NOT EXISTS nt104_retired(sender INTEGER,nonce TEXT,until INTEGER,PRIMARY KEY(sender,nonce));
 CREATE INDEX IF NOT EXISTS nt104_by_time ON direct(ts);
 CREATE INDEX IF NOT EXISTS nt105_retire_time ON nt104_retired(until);
 CREATE TABLE IF NOT EXISTS nt105_dirty(k INTEGER PRIMARY KEY);
 CREATE TRIGGER IF NOT EXISTS nt105_deleted AFTER INSERT ON chat_deleted
 BEGIN INSERT OR IGNORE INTO nt105_dirty VALUES(1); END;
 CREATE TRIGGER IF NOT EXISTS nt105_visibility AFTER INSERT ON chat_visibility WHEN NEW.through_id>0
 BEGIN INSERT OR IGNORE INTO nt105_dirty VALUES(1); END;
 CREATE TRIGGER IF NOT EXISTS nt105_cleared AFTER UPDATE OF through_id ON chat_visibility WHEN NEW.through_id>OLD.through_id
 BEGIN INSERT OR IGNORE INTO nt105_dirty VALUES(1); END;
 CREATE TRIGGER IF NOT EXISTS nt104_withdraw AFTER UPDATE OF recalled ON direct WHEN NEW.recalled>0
 BEGIN DELETE FROM nt104_boxes WHERE mid=OLD.id; END;
 CREATE TRIGGER IF NOT EXISTS nt104_purge AFTER DELETE ON direct
 BEGIN DELETE FROM nt104_boxes WHERE mid=OLD.id;
 DELETE FROM chat_deleted WHERE message_id=OLD.id;
 END;`)
 const ttl=30*day
 let next=0
 function sweep(now,force=false){
  if(!force&&now<next)return
  // Skip the bilateral visibility scan and write lock on idle ticks.
  if(!force&&!get('SELECT k FROM nt105_dirty')&&!get('SELECT id FROM direct WHERE ts<=? AND id>? LIMIT 1',now-ttl,ceiling)&&!get('SELECT sender FROM nt104_retired WHERE until<=? LIMIT 1',now)){
   next=now+60000;return
  }
  db.exec('BEGIN IMMEDIATE')
  try{
   // In addition to expiry, reclaim DMs when neither participant still has a copy.
   const rows=db.prepare(`SELECT d.id,d.sender,d.recipient,d.client_id FROM direct d WHERE (d.ts<=? AND d.id>?) OR (
     (EXISTS(SELECT 1 FROM chat_deleted WHERE owner=d.sender AND message_id=d.id) OR
      EXISTS(SELECT 1 FROM chat_visibility WHERE owner=d.sender AND peer=d.recipient AND through_id>=d.id)) AND
     (EXISTS(SELECT 1 FROM chat_deleted WHERE owner=d.recipient AND message_id=d.id) OR
      EXISTS(SELECT 1 FROM chat_visibility WHERE owner=d.recipient AND peer=d.sender AND through_id>=d.id))
     ) LIMIT 250`).all(now-ttl,ceiling)
   for(const row of rows){
    if(row.client_id)run('INSERT OR REPLACE INTO nt104_retired VALUES(?,?,?)',row.sender,row.client_id,now+ttl)
    run('DELETE FROM direct WHERE id=?',row.id)
    for(const [owner,peer] of [[row.sender,row.recipient],[row.recipient,row.sender]])run('INSERT INTO chat_visibility(owner,peer,revision) VALUES(?,?,1) ON CONFLICT(owner,peer) DO UPDATE SET revision=revision+1',owner,peer)
   }
   if(rows.length<250)run('DELETE FROM nt105_dirty')
   run('DELETE FROM nt104_retired WHERE until<=?',now)
   db.exec('COMMIT')
   next=now+(rows.length===250?0:60000)
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 function keys(id,x){
  const peer=x.target||0
  if(peer&&(!Number.isSafeInteger(peer)||peer===id||!allowed(id,peer)))return 403
  const raw=un64(x.pub,4096)
  if(!raw||raw.length<150)return 400
  const fp=hash(raw)
  run('INSERT OR IGNORE INTO nt104_keys VALUES(?,?,?)',id,x.pub,fp)
  if(get('SELECT fp FROM nt104_keys WHERE uid=?',id)?.fp!==fp)return 409
  const other=peer?get('SELECT pub FROM nt104_keys WHERE uid=?',peer):null
  return {private104:true,uid:id,fp,peer,pub:other?.pub||null}
 }
 function check(id,x){
  if(x.text!=null||x.jpeg!=null||x.audio!=null||x.body!=null||!['text','voice','image'].includes(x.kind))return 400
  if(get('SELECT 1 FROM nt104_retired WHERE sender=? AND nonce=?',id,x.clientId))return 409
  if(!x.fromFP||!x.toFP||get('SELECT fp FROM nt104_keys WHERE uid=?',id)?.fp!==x.fromFP||
   get('SELECT fp FROM nt104_keys WHERE uid=?',x.target)?.fp!==x.toFP)return 409
  const packet=un64(x.box,{text:6400,image:184000,voice:138000}[x.kind])
  if(!packet||packet.length<300||packet[0]!==0xc1||typeof x.commitment!=='string'||!/^[a-f0-9]{64}$/.test(x.commitment))return 400
  if(get('SELECT COALESCE(SUM(length(packet)),0) n FROM nt104_boxes').n+packet.length>160*1024*1024)return 507
  return packet
 }
 function media(id,x){
  if(!Number.isSafeInteger(x.messageId))return 400
  const d=get('SELECT d.id messageId,d.kind,d.sender=? mine,d.client_id nonce,d.content_hash commitment,b.packet FROM direct d JOIN nt104_boxes b ON b.mid=d.id WHERE d.id=? AND d.kind=? AND ((d.sender=? AND d.recipient=?) OR (d.recipient=? AND d.sender=?)) AND d.recalled=0 AND '+visibleSQL,id,x.messageId,x.op,id,x.target,id,x.target,id,id)
  if(!d)return 404
  d.box=Buffer.from(d.packet).toString('base64');delete d.packet
  return d
 }
 function page(rows){
  for(const row of rows){
   if(row.recalled)continue
   if(row.id<=ceiling){row.legacy=true;continue}
   const m=get('SELECT d.client_id nonce,d.content_hash commitment,CASE WHEN d.kind=\'text\' THEN b.packet END packet FROM direct d JOIN nt104_boxes b ON b.mid=d.id WHERE d.id=?',row.id)
   if(!m)throw Error('Lab database inconsistent')
   row.nonce=m.nonce;row.commitment=m.commitment
   if(m.packet)row.box=Buffer.from(m.packet).toString('base64')
  }
  return rows
 }
 function evidence(id,x){
  const plain=un64(x.disclose,180000)
  if(!plain)return null
  const d=get('SELECT d.id,d.kind,d.client_id,d.content_hash FROM direct d WHERE d.id=? AND d.sender=? AND d.recipient=? AND d.recalled=0 AND '+visibleSQL,x.reportMid,x.target,id,id,id)
  if(!d||hash(plain)!==d.content_hash)return null
  const n=plain.indexOf(10)
  if(n<=0||n>=200)return null
  let a
  try{a=JSON.parse(plain.subarray(0,n).toString())}catch{return null}
  if(!Array.isArray(a)||a.length!==6||a[0]!=='nt104'||a[1]!==x.target||a[2]!==id||a[3]!==d.client_id||a[4]!==d.kind||!/^[a-f0-9]{64}$/.test(a[5]))return null
  const data=plain.subarray(n+1)
  if(!data.length)return null
  if(d.kind==='text')return data.toString().length<=500?{id:d.id,kind:d.kind,body:data.toString(),media:null}:null
  if(d.kind==='image'?!jpegBytes(data.toString('base64')):data.length>100000||data.subarray(4,8).toString()!=='ftyp')return null
  return {id:d.id,kind:d.kind,body:d.kind==='image'?'[图片]':'[语音]',media:data}
 }
 run('UPDATE nt104_seq SET last=MAX(last,?)',ceiling)
 sweep(Date.now(),true)
 const timer=setInterval(()=>sweep(Date.now()),60000)
 timer.unref()
 return {sweep,keys,check,media,page,evidence,drop:id=>run('DELETE FROM nt104_keys WHERE uid=?',id),stop:()=>clearInterval(timer)}
}
