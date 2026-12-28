'use strict'
// Read an offline, owner-only, checkpointed backup. Never open the source in SQLite.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto')
const check=(ok)=>{if(!ok)throw Error('Recovery verification failed')}
function verify(source,digest,inventory=false){
 check(/^[0-9a-f]{64}$/.test(digest))
 const src=path.resolve(source)
 check(!fs.existsSync(src+'-wal')&&!fs.existsSync(src+'-journal'))
 for(const file of [src,process.env.NT105_DB_KEY_FILE,process.env.NT104_CASE_FILE]){
  const st=fs.lstatSync(file)
  check(st.isFile()&&st.nlink===1&&st.uid===process.getuid()&&!(st.mode&0o077))
  if(file!==src)check(!fs.realpathSync(file).startsWith(path.dirname(fs.realpathSync(src))+path.sep))
 }
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'nt-check-'))
 let db
 try{
  const copy=path.join(tmp,'snapshot.sqlite')
  fs.copyFileSync(src,copy,fs.constants.COPYFILE_EXCL)
  const hash=crypto.createHash('sha256'),buf=Buffer.alloc(65536),fd=fs.openSync(copy,'r')
  try{let n;while((n=fs.readSync(fd,buf))>0)hash.update(buf.subarray(0,n))}finally{fs.closeSync(fd)}
  check(hash.digest('hex')===digest)
  db=require('../storage.cjs')(copy)
  db.exec('PRAGMA query_only=ON')
  check(db.prepare('PRAGMA integrity_check').get().integrity_check==='ok')
  check(!db.prepare('PRAGMA foreign_key_check').get())
  check(db.prepare('SELECT binding FROM nt105_origin WHERE version=105').get()?.binding===require('../case-binding.cjs')())
  for(const table of ['members','users','direct','social_posts','moderation'])db.prepare('SELECT 1 FROM '+table+' LIMIT 1').get()
  if(inventory){
   // Only aggregate on the verified copy. Historic messages have no automatic disposal approval.
   const legacy=db.prepare('SELECT ceiling FROM nt105_origin WHERE version=105').get().ceiling
   check(Number.isSafeInteger(legacy)&&legacy>=0)
   const cutoff=Date.now()-30*86400000
   const n=(sql,...args)=>db.prepare(sql).get(...args).n
   return {legacy:n('SELECT COUNT(*) n FROM direct WHERE id<=?',legacy),
    legacyOver30d:n('SELECT COUNT(*) n FROM direct WHERE id<=? AND ts<=?',legacy,cutoff),
    recentFormatOver30d:n('SELECT COUNT(*) n FROM direct WHERE id>? AND ts<=?',legacy,cutoff),
    pendingCases:n("SELECT COUNT(*) n FROM moderation WHERE status='pending'"),
    pendingImages:n("SELECT COUNT(*) n FROM review_jobs WHERE status='pending'")}
  }
  return true
 }finally{
  try{db?.close()}finally{fs.rmSync(tmp,{recursive:true,force:true})}
 }
}
module.exports=verify
if(require.main===module){
 process.umask(0o077)
 try{const result=verify(process.argv[2],process.argv[3],process.argv[4]==='--inventory');if(result!==true)console.log(JSON.stringify(result));console.log('PASS digest, encrypted copy, integrity, foreign keys, tables and case binding')}
 catch{console.error('STOP: check offline snapshot, permissions, digest and independent keys');process.exitCode=1}
}
