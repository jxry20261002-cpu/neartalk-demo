'use strict'
// Keep only a capped directional count. Chat deletion and the ciphertext
// retention sweep must neither grant more introductions nor relock a pair.
module.exports=function introductions(db){
 if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='dm_intros'").get()){
  db.exec('BEGIN IMMEDIATE')
  try{
   db.exec(`CREATE TABLE dm_intros(sender INTEGER NOT NULL,recipient INTEGER NOT NULL,
    used INTEGER NOT NULL CHECK(used BETWEEN 0 AND 3),PRIMARY KEY(sender,recipient)) WITHOUT ROWID;
    CREATE INDEX dm_intros_recipient ON dm_intros(recipient);
    INSERT INTO dm_intros SELECT sender,recipient,min(3,sum(kind='text')) FROM direct
    WHERE NOT EXISTS (SELECT 1 FROM exit_requests WHERE uid IN(sender,recipient) AND status='closed')
    GROUP BY sender,recipient;`)
   db.exec('COMMIT')
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 const used=db.prepare('SELECT used FROM dm_intros WHERE sender=? AND recipient=?')
 const record=db.prepare('INSERT INTO dm_intros VALUES(?,?,1) ON CONFLICT(sender,recipient) DO UPDATE SET used=used+1 WHERE used<3')
 function left(a,b){
  if(used.get(b,a))return null
  return 3-(used.get(a,b)?.used||0)
 }
 return {left,accept(a,b,kind){
  const remaining=left(a,b)
  if(remaining!==null){
   if(!remaining)return 428
   if(kind!=='text')return 415
   record.run(a,b)
  }else if(!used.get(a,b))record.run(a,b)
  return 0
 }}
}
