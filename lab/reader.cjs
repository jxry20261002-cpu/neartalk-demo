'use strict'
const fs=require('node:fs'),{fork}=require('node:child_process')
const {overlay,directory}=require('./roster.cjs')
function inode(file){const st=fs.statSync(file);return st.dev+':'+st.ino}
exports.child=function(){
 const file=process.env.NT105_LOCAL==='synthetic'?'db/devices.sqlite':'db/devices105.sqlite'
 if(!process.env.NT105_LOCAL&&process.cwd()!=='/var/lib/ntlab03')throw Error('reader cwd')
 const identity=inode(file),db=require('./storage.cjs')(file,false,true)
 if(identity!==inode(file)||db.prepare('PRAGMA query_only').get().query_only!==1)throw Error('reader guard')
 let stmt
 function all(sql,param){
  stmt??=db.prepare(sql)
  const rows=stmt.all(param)
  for(const row of rows)delete row._metadata
  return rows
 }
 process.on('message',({seq,id})=>{
  if(!Number.isSafeInteger(seq)||!Number.isInteger(id)||id<1||id>500)return
  try{process.send({seq,rows:overlay(all,id)})}catch{process.send({seq,rows:null})}
 })
 process.on('disconnect',()=>{db.close();process.exit(0)})
 process.send({identity})
}
exports.pool=function(db,file){
 if(process.env.NT_CN_INLINE==='1')return {stop(){},read:()=>Promise.resolve(null),consume:()=>null}
 const identity=inode(file)
 // Only the service writes. External commits change data_version. TEMP metadata
 // follows rollback and excludes heartbeat and usage writes.
 db.exec('CREATE TEMP TABLE cn_rev(n INTEGER,catalog INTEGER); INSERT INTO cn_rev VALUES(0,0)')
 for(const t of ['members','chat_pins','chat_visibility','read_marks','portraits','direct','chat_deleted','privileges','peer_blocks'])
  for(const op of ['insert','update','delete'])
   db.exec('CREATE TEMP TRIGGER cn_'+t+'_'+op+' AFTER '+op+' ON main.'+t+' BEGIN UPDATE cn_rev SET n=n+1'+(['members','portraits','privileges'].includes(t)?',catalog=catalog+1':'')+'; END')
 const rev=db.prepare('SELECT n FROM cn_rev'),ver=db.prepare('PRAGMA data_version')
 const revision=()=>rev.get().n+':'+ver.get().data_version
 const join=directory(db)
 const queue=new Map(),stats={used:0,stale:0,inline:0,starts:0}
 let boot,child,ready=false,stopped=false,restart,seq=0,backoff=500
 function settle(key,rows){
  const job=queue.get(key)
  if(!job)return
  queue.delete(key);clearTimeout(job.timer);clearTimeout(job.hard)
  if(job.expired)return
  if(!Array.isArray(rows)||rows.length>499){stats.inline++;job.resolve(null);return}
  // Revalidate in the actual consumption microtask.
  job.resolve({id:job.id,rows,rev:job.rev})
 }
 function fail(c){
  if(c!==child)return
  clearTimeout(boot);child=null;ready=false
  for(const key of queue.keys())settle(key,null)
  if(c?.connected)c.disconnect()
  if(c&&c.exitCode===null&&c.signalCode===null)c.kill('SIGKILL')
  if(!stopped){restart=setTimeout(start,backoff);backoff=Math.min(30000,backoff*2)}
 }
 function start(){
  if(stopped)return
  const env={NT105_DB_KEY_FILE:process.env.NT105_DB_KEY_FILE}
  if(process.env.NT105_LOCAL==='synthetic')Object.assign(env,{NT105_LOCAL:'synthetic',NODE_PATH:process.env.NODE_PATH})
  let c
  try{c=child=fork(process.argv[1],['cn-reader'],{env,stdio:['ignore','ignore','ignore','ipc'],execArgv:['--max-old-space-size=96'],serialization:'advanced'})}
  catch{child=null;fail(null);return}
  boot=setTimeout(()=>fail(c),5000)
  c.on('exit',()=>fail(c));c.on('error',()=>fail(c))
  c.on('message',m=>{
   if(c!==child)return
   if(!ready){
    if(m.identity!==identity)return fail(c)
    clearTimeout(boot);ready=true;stats.starts++
   }else{if(m.rows)backoff=500;settle(m.seq,m.rows)}
  })
 }
 start()
 return {stats,read(id){
  if(!ready||queue.size>=8){stats.inline++;return Promise.resolve(null)}
  return new Promise(resolve=>{
   const key=++seq,c=child
   // A late reply must still occupy its slot until discarded. A busy CPU
   // should not cause reader restarts or unbounded IPC backlog.
   const job={id,resolve,rev:revision(),expired:false}
   queue.set(key,job)
   job.timer=setTimeout(()=>{
    if(!queue.has(key))return
    job.expired=true;stats.inline++;resolve(null)
   },500)
   job.hard=setTimeout(()=>{if(queue.has(key))fail(c)},4000)
   try{c.send({id,seq:key},err=>{if(err)fail(c)})}catch{fail(c)}
  })
 },consume(result){
  if(!result)return null
  if(result.rev!==revision()){stats.stale++;return null}
  const rows=join(result.id,result.rows)
  if(!rows||result.rev!==revision()){stats.stale++;return null}
  stats.used++;return rows
 },stop(){
  if(stopped)return
  stopped=true;clearTimeout(restart)
  if(child)fail(child)
  if(process.env.NT105_LOCAL==='synthetic')console.log('READER',JSON.stringify(stats))
 }}
}
