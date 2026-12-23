'use strict'
const fs=require('node:fs'),path=require('node:path'),{DatabaseSync}=require('node:sqlite')
process.umask(0o077)
const dir=path.resolve('auto-backups');fs.mkdirSync(dir,{recursive:true,mode:0o700})
const name='nt9-'+new Date().toISOString().replace(/[:.]/g,'-')+'.db'
const output=path.join(dir,name),tmp=output+'.part'
const db=new DatabaseSync('nt9.db')
try{
 db.exec('PRAGMA busy_timeout=10000')
 db.prepare('VACUUM INTO ?').run(tmp)
 const snap=new DatabaseSync(tmp,{readOnly:true})
 try{if(snap.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('Backup integrity')}finally{snap.close()}
 fs.chmodSync(tmp,0o600);fs.renameSync(tmp,output)
 const files=fs.readdirSync(dir).filter(n=>/^nt9-[0-9TZ-]+\.db$/.test(n)).sort().reverse()
 for(const old of files.slice(7))fs.unlinkSync(path.join(dir,old))
 console.log('Backup OK: '+name)
}finally{db.close();try{fs.unlinkSync(tmp)}catch{}}
