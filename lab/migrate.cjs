'use strict'
// Offline source snapshot only. No in-place migration, no service operations.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const {DatabaseSync}=require('node:sqlite')
const open=require('./storage.cjs')
const quote=s=>'"'+s.replaceAll('"','""')+'"'
const schema="SELECT type,name,sql FROM sqlite_schema WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY type='table' DESC,name"
function fields(db,t){
 return db.prepare('PRAGMA table_xinfo('+quote(t)+')').all().filter(x=>!x.hidden).map(x=>quote(x.name))
}
function sorted(db,t){
 const pk=db.prepare('PRAGMA table_xinfo('+quote(t)+')').all().filter(c=>c.pk).sort((a,b)=>a.pk-b.pk)
 return pk.length?pk.map(c=>quote(c.name)).join(','):'rowid'
}
function rows(db,t){
 const cols=fields(db,t)
 const query=cols.flatMap(s=>['typeof('+s+')','hex('+s+')']).map((s,i)=>s+' AS v'+i)
 return db.prepare('SELECT '+query.join(',')+' FROM '+quote(t)+' ORDER BY '+sorted(db,t)).iterate()
}
function compare(src,dst,t){
 const a=rows(src,t), b=rows(dst,t)
 let n=0
 for(const x of a){
  const y=b.next()
  if(y.done||Object.keys(x).some(k=>x[k]!==y.value[k]))throw Error('Mismatch '+t+' '+n+' '+Object.keys(x).filter(k=>x[k]!==y.value?.[k]))
  n++
 }
 if(!b.next().done)throw Error('Additional rows')
 return n
}
module.exports=function migrate(srcPath,target){
 const binding=require('./case-binding.cjs')()
 if(['','-wal','-shm'].some(s=>fs.existsSync(target+s)))throw Error('Target already exists')
 const dest=target+'.stage-'+require('node:crypto').randomUUID()
 if(fs.existsSync(dest)||fs.existsSync(dest+'-wal')||fs.existsSync(dest+'-shm'))throw Error('Destination must be new')
 const src=new DatabaseSync(srcPath,{readOnly:true}), destDb=open(dest,true)
 try{
  src.exec('BEGIN')
  assert.equal(src.prepare('PRAGMA integrity_check').get().integrity_check,'ok')
  const all=src.prepare(schema).all()
  const tables=all.filter(r=>r.type==='table')
  assert(tables.some(r=>r.name==='direct')&&tables.some(r=>r.name==='users'))
  destDb.exec('PRAGMA foreign_keys=OFF;BEGIN IMMEDIATE')
  for(const t of tables)destDb.exec(t.sql)
  if(src.prepare("SELECT name FROM sqlite_schema WHERE name='sqlite_sequence'").get()){
   tables.push({name:'sqlite_sequence'})
  }
  let total=0
  for(const {name} of tables){
   const cols=fields(src,name)
   if(name==='sqlite_sequence')destDb.exec('DELETE FROM sqlite_sequence')
   const put=destDb.prepare('INSERT INTO '+quote(name)+' ('+cols.join(',')+') VALUES('+cols.map(()=>'?').join(',')+')')
   const stmt=src.prepare('SELECT '+cols.join(',')+' FROM '+quote(name)+' ORDER BY '+sorted(src,name))
   stmt.setReturnArrays(true);stmt.setReadBigInts(true)
   for(const row of stmt.iterate())put.run(...row.map(v=>v instanceof Uint8Array?Buffer.from(v):v))
  }
  for(const t of all)if(t.type!=='table')destDb.exec(t.sql)
  destDb.exec('COMMIT;PRAGMA foreign_keys=ON')
  destDb.close()
  const dst=open(dest)
  try{
   assert.equal(dst.prepare('PRAGMA integrity_check').get().integrity_check,'ok')
   assert.equal(dst.prepare('PRAGMA foreign_key_check').all().length,0)
   const copied=dst.prepare(schema).all()
   assert(all.length===copied.length&&all.every((t,i)=>t.sql===copied[i].sql))
   for(const {name} of tables)total+=compare(src,dst,name)
   if(tables.some(t=>/^nt10[45]_/.test(t.name)))throw Error('Unexpected source schema')
   dst.exec('BEGIN IMMEDIATE;CREATE TABLE nt105_origin(version INTEGER PRIMARY KEY,ceiling INTEGER NOT NULL,caseCeiling INTEGER NOT NULL,binding TEXT NOT NULL)')
   dst.prepare('INSERT INTO nt105_origin SELECT 105,COALESCE(MAX(id),0),(SELECT COALESCE(MAX(id),0) FROM moderation),? FROM direct').run(binding)
   dst.exec('COMMIT')
   if(dst.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('Migration validation failed')
   if(dst.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get().busy)throw Error('Pending WAL')
  }finally{dst.close()}
 }finally{src.close();if(destDb.open)destDb.close()}
 if(fs.existsSync(dest+'-wal')&&fs.statSync(dest+'-wal').size)throw Error('Unexpected WAL')
 fs.linkSync(dest,target);fs.unlinkSync(dest)
 const check=open(target)
 try{assert.equal(check.prepare('SELECT binding FROM nt105_origin').get().binding,binding)}finally{check.close()}
}
