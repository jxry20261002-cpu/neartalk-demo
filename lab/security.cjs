'use strict'
const DAY=86400000
const methods=new Set('login register bind logout hide loc cityJoin cityLeave exitRequest confirmExit report reportContent reviewCancel operations manage manage2'.split(' '))
const commands=new Set('login logout invite revoke details pair saveMerchant archiveMerchant approveExit rejectExit review resolve remove mute unmute suspend resume vip free hide dismiss list done snapshot bandwidth imageView imageAllow imageReject'.split(' '))
const positive=x=>Number.isSafeInteger(x)&&x>0?x:0
module.exports=db=>{
 db.exec(`CREATE TABLE IF NOT EXISTS security106(
 id INTEGER PRIMARY KEY,ts INTEGER NOT NULL,actor INTEGER,channel TEXT,operation TEXT,ref INTEGER,status INTEGER,policy INTEGER);
 CREATE INDEX IF NOT EXISTS security106_time ON security106(ts);
 CREATE TABLE IF NOT EXISTS eligibility106(uid INTEGER PRIMARY KEY,verified INTEGER NOT NULL,adult INTEGER NOT NULL,expires INTEGER NOT NULL);`)
 const insert=db.prepare('INSERT INTO security106(ts,actor,channel,operation,ref,status,policy) VALUES(?,?,?,?,?,?,?)')
 let failed=false
 function record(channel,actor,x,status){
  const admin=channel==='console'||['operations','manage','manage2'].includes(x?.op)
  let op=admin?(channel==='console'||x.op==='operations'?x.action:x.command):x?.op
  if(admin&&!commands.has(op))op='admin'
  if(!admin&&!methods.has(op)){
   if(![401,403,423,429,451].includes(status))return
   op='denied'
  }
  if(status===200&&['snapshot','bandwidth'].includes(op))return
  const ref=op==='loc'&&status===200?(x.sky50?50:20):admin?positive(x.id||x.uid||x.reportId||x.seq):0
  const policy=status===200&&['register','bind','loc','hide','cityJoin','cityLeave'].includes(op)&&x.policyRev===106?106:0
  const line=[Date.now(),positive(actor),channel,op,ref,status,policy]
  try{
   insert.run(...line)
   if(process.env.NT_SECURITY_STREAM==='1')console.error('NT_SECURITY',JSON.stringify(line))
  }catch{if(!failed)console.error('NT_SECURITY unavailable');failed=true}
 }
 function maintain(now){
  const run=(sql,...a)=>db.prepare(sql).run(...a)
  run('DELETE FROM security106 WHERE ts<?',now-200*DAY)
  run('DELETE FROM events40 WHERE ts<?',now-200*DAY)
  run("UPDATE review_jobs SET status='expired',jpeg=NULL,body='',decided=? WHERE status='pending' AND ts<?",now,now-7*DAY)
  run("DELETE FROM review_jobs WHERE status<>'pending' AND decided<?",now-30*DAY)
  run('DELETE FROM review_text_events WHERE ts<?',now-30*DAY)
  run('DELETE FROM eligibility106 WHERE expires<=?',now)
 }
 return {record,maintain,failed:()=>failed}
}
