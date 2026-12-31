'use strict'
// Operator-only, offline. Use a trusted, private parent on an already mounted volume.
// A fresh directory is reserved exclusively. Payloads become usable only after verification.
const fs=require('node:fs'),path=require('node:path'),c=require('node:crypto')
const open=require('../lab/storage.cjs'),binding=require('../lab/case-binding.cjs')
const payload='devices105.sqlite',manifest='manifest.json'
function check(ok){if(!ok)throw Error('Backup checks failed')}
function regular(file){
 const st=fs.lstatSync(file)
 check(st.isFile()&&st.nlink===1&&st.size>0&&Number.isSafeInteger(st.size))
 return st.size
}
function secret(name){
 const f=process.env[name]
 check(f&&path.isAbsolute(f)&&regular(f)===32)
 const st=fs.statSync(f)
 check(st.uid===process.getuid()&&!(st.mode&0o077))
 return fs.readFileSync(f)
}
function sync(f){
 const fd=fs.openSync(f,'r')
 try{fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
}
function write(f,data){fs.writeFileSync(f,data,{flag:'wx',mode:0o600});sync(f)}
function digest(f){
 const fd=fs.openSync(f,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW)
 try{
  const hash=c.createHash('sha256'),buf=Buffer.alloc(256*1024)
  let n
  while((n=fs.readSync(fd,buf))>0)hash.update(buf.subarray(0,n))
  return hash.digest('hex')
 }finally{fs.closeSync(fd)}
}
function validate(db){
 check(db.prepare('PRAGMA integrity_check').get().integrity_check==='ok')
 check(!db.prepare('PRAGMA foreign_key_check').get())
 check(db.prepare('SELECT binding FROM nt105_origin WHERE version=105').get()?.binding===binding())
}
function execute(op,input,destination){
 check(['snapshot','replicate','restore'].includes(op)&&input&&destination)
 const src=path.resolve(input),out=path.resolve(destination)
 check(fs.realpathSync(src)===src&&fs.realpathSync(path.dirname(out))===path.dirname(out))
 const file=op==='snapshot'?src:path.join(src,payload)
 const key=secret('NT_BACKUP_AUTH_FILE')
 try{
  const mac=s=>c.createHmac('sha256',key).update('nt-cn-db-v1\n').update(s).digest()
  if(op!=='replicate'){
   for(const name of ['NT105_DB_KEY_FILE','NT104_CASE_FILE']){
    const k=secret(name)
    try{check(!k.equals(key))}finally{k.fill(0)}
   }
   binding()
  }
  regular(file)
  const stage=path.join(out,payload+'.partial')
  function copy(record){
   check(record.schema===105&&Number.isSafeInteger(record.time)&&regular(file)===record.bytes)
   if(op!=='snapshot')check(digest(file)===record.sha256)
   fs.mkdirSync(out,{mode:0o700})
   fs.copyFileSync(file,stage,fs.constants.COPYFILE_EXCL)
   fs.chmodSync(stage,0o600);sync(stage)
   check(regular(stage)===record.bytes&&digest(stage)===record.sha256)
  }
  let body
  if(op==='snapshot'){
   const db=open(file)
   try{
    check(db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get().busy===0)
    db.exec('BEGIN IMMEDIATE')
    try{
     check(!fs.existsSync(file+'-wal')||!fs.statSync(file+'-wal').size)
     validate(db)
     const record={schema:105,time:Date.now(),bytes:regular(file),sha256:digest(file)}
     copy(record);body=JSON.stringify(record)
    }finally{db.exec('ROLLBACK')}
   }finally{db.close()}
  }else{
   const m=path.join(src,manifest)
   check(regular(m)<=2048)
   const envelope=JSON.parse(fs.readFileSync(m,'utf8'))
   body=envelope.body
   check(typeof body==='string'&&/^[0-9a-f]{64}$/.test(envelope.mac)&&c.timingSafeEqual(mac(body),Buffer.from(envelope.mac,'hex')))
   copy(JSON.parse(body))
  }
  if(op==='restore'){
   const db=open(stage,false,true)
   try{validate(db)}finally{db.close()}
   check(!fs.existsSync(stage+'-wal')||!fs.statSync(stage+'-wal').size)
   write(path.join(out,'.nt105-import-started'),'105\n')
  }
  fs.renameSync(stage,path.join(out,payload))
  sync(out)
  if(op!=='restore')write(path.join(out,manifest),JSON.stringify({body,mac:mac(body).toString('hex')}))
  sync(out);sync(path.dirname(out))
  return JSON.parse(body).time
 }finally{key.fill(0)}
}
module.exports=execute
if(require.main===module){
 process.umask(0o077)
 try{
  const [op,src,out,...extra]=process.argv.slice(2)
  check(!extra.length)
  console.log('Verified',op,new Date(execute(op,src,out)).toISOString())
 }catch{console.error('Recovery operation refused. Check mount, keys, integrity, permissions and new destination. Quarantine partial output.');process.exitCode=1}
}
