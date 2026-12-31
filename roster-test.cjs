'use strict'
// Offline differential test, no listener. Compare the new projection with
// the original indexed SQL and the actual public response shape.
const assert=require('node:assert/strict')
const sleep=require('node:timers/promises').setTimeout
const cp=require('node:child_process'), originalFork=cp.fork
let isolatedChild
cp.fork=function(file,args,opts){
  assert.equal(file,process.argv[1]);assert.equal(args[0],'cn-reader')
  return isolatedChild=originalFork(file,args,opts)
}
const worker=require('./lab/reader.cjs')
if(process.argv[2]==='cn-reader'){worker.child();return}
process.env.NT105_LOCAL='synthetic'
process.env.NT_MEMBER_LIMIT='500'
process.env.NT105_TEST_STORAGE='1'
const fs=require('node:fs'),crypto=require('node:crypto')
const file='db/devices.sqlite',root=process.cwd()
const {db,core}=require('./lab/qa/lab/unit.cjs').fresh(false,file)
const dir=process.cwd()
const {peers}=require('./lab/projection.cjs')
const open=require('./lab/storage.cjs')
const original=db.prepare.bind(db)
let base
function before(id){return peers((sql,arg)=>(base??=original(sql)).all(arg),id)}
function visible(p){
 return [p.id,p.nickname||p.login||'已注销用户',p.bio,p.face,p.visible?p.age:null,p.gender,p.rev??null,
         p.pinnedAt,p.chatRevision,p.mid??null,p.ts??null,p.sender??null,p.body??null,p.kind??'text',p.unread]
}
async function main(){
 db.exec('BEGIN')
 const user=db.prepare('INSERT INTO users(id,name) VALUES(?,?)')
 for(let i=4;i<=500;i++){user.run(i,'member-'+i);core.hydrate(i)}
 db.exec(`UPDATE members SET age=18+id%70,visible=id%2,nickname=CASE WHEN id%5=0 THEN '' ELSE '昵称'||id END,bio='内容'||id;
  INSERT INTO privileges(uid,suspended) SELECT id,1 FROM members WHERE id%37=0;
  INSERT INTO portraits(id,rev,jpeg) SELECT id,'r'||id,'not-a-photo' FROM members WHERE id%23=0;
  INSERT INTO peer_blocks SELECT id,1 FROM members WHERE id%29=0;
  INSERT INTO peer_blocks SELECT 1,id FROM members WHERE id%41=0;
  INSERT INTO chat_pins SELECT 1,id,100+id FROM members WHERE id%7=0;
  INSERT INTO chat_visibility SELECT 1,id,1300,id FROM members WHERE id%11=0;
  INSERT INTO read_marks SELECT 1,id,1301 FROM members WHERE id%17=0;`)
 const msg=db.prepare('INSERT INTO direct(sender,recipient,body,ts,recalled,kind) VALUES(?,?,?,?,?,?)')
 for(let i=0;i<4096;i++){
  const a=2+i%499,b=i%13?1:((a+3)%499+2)
  msg.run(i%2?a:b,i%2?b:a,'fixture'+i,Date.now(),i%11?0:1,['text','image','voice'][i%3])
 }
 db.exec('INSERT INTO chat_deleted SELECT 1,id FROM direct WHERE id%5=0; COMMIT')
 const reader=worker.pool(db,file)
 let checks=0
 async function compare(id){
  const snap=await reader.read(id)
  assert(snap,'worker must reply within deadline')
  const rows=reader.consume(snap)
  assert(rows)
  const refs=before(id)
  assert.deepEqual(rows.map(visible),refs.map(visible))
  for(const p of rows){
   if(!p.visible)assert.equal(p.age,null)
   for(const k of ['pw','salt','jpeg','session','login'])assert(!Object.hasOwn(p,k))
  }
  checks++
 }
 try{
  for(let i=0;i<120&&!reader.stats.starts;i++)await sleep(25)
  assert.equal(reader.stats.starts,1)
  const burst=await Promise.all(Array.from({length:4},()=>reader.read(2)))
  assert.equal(reader.stats.joined,3)
  for(const result of burst)assert.deepEqual(reader.consume(result).map(visible),before(2).map(visible))
  console.log('PASS four identical pending reads use one worker lookup')
  for(const i of [1,2,5,29,33,41,100,299,499,500])await compare(i)
  console.log('PASS 500 profiles and 4096 history rows, sparse and dense threads, read marks, deletion, clear, recall, pin, bidirectional blocks, suspension')
  const pending=await reader.read(1)
  db.exec("UPDATE members SET nickname='新昵称',visible=0 WHERE id=3")
  assert.equal(reader.consume(pending),null)
  await compare(1)
  db.exec("UPDATE portraits SET rev='r-new' WHERE id=23")
  await compare(1)
  const ext=open(file)
  try{
   const beforeChange=await reader.read(1)
   ext.exec("UPDATE members SET nickname='外部修改' WHERE id=4; INSERT INTO peer_blocks VALUES(4,1)")
   assert.equal(reader.consume(beforeChange),null)
   await compare(1);await compare(2)
  }finally{ext.close()}
  db.exec('BEGIN; UPDATE members SET visible=1; DELETE FROM peer_blocks; ROLLBACK')
  await compare(1)
  db.exec('DELETE FROM peer_blocks; DELETE FROM privileges; DELETE FROM portraits; DELETE FROM direct; DELETE FROM chat_deleted; DELETE FROM chat_visibility; DELETE FROM chat_pins')
  await compare(1);await compare(2)
  const hits=reader.stats.hits
  const cached=await reader.read(1)
  assert.equal(reader.stats.hits,hits+1)
  db.exec("INSERT INTO peer_blocks VALUES(3,1)")
  assert.equal(reader.consume(cached),null)
  await compare(1)
  db.exec('DELETE FROM peer_blocks')
  console.log('PASS revision invalidates cached results before delivery')
  const token=crypto.randomBytes(32).toString('hex')
  db.prepare('UPDATE users SET session=? WHERE id=1').run(crypto.hash('sha256',token))
  const candidate=require('./lab/core.cjs')(db,{reader,sockets:new Map(),notify(){}})
  const call=(svc,x)=>svc.request({version:12,build:105,op:'sync',features:'delta1',...x},token,'local',()=>true)
  try{
   const a=await call(core,{}), b=await call(candidate,{})
   assert.equal(a.peers.length,499);assert.deepEqual(a.peers,b.peers)
   db.exec("UPDATE members SET bio=bio WHERE id=1")
   const stamp=Date.now(),prev=reader.stats.inline
   const exited=require('node:events').once(isolatedChild,'exit')
   const realSend=isolatedChild.send.bind(isolatedChild)
   isolatedChild.send=msg=>setTimeout(()=>realSend(msg),700)
   const pendingSync=call(candidate,{})
   db.exec('INSERT INTO peer_blocks VALUES(4,1)')
   const onTimeout=await pendingSync
   const fallbackMS=Date.now()-stamp
   assert(reader.stats.inline>prev)
   assert.equal(onTimeout.peers.length,498)
   assert(!onTimeout.peers.some(p=>p.id===4))
   isolatedChild.send=realSend
   await sleep(550)
   assert.equal(reader.stats.starts,1)
   assert.deepEqual((await call(candidate,{})).peers,onTimeout.peers)
   console.log('PASS 700ms IPC delay, main fallback respects new block, late reply harmless, elapsed ms',fallbackMS)
   db.exec('DELETE FROM peer_blocks')
   isolatedChild.disconnect()
   await exited
   db.exec("INSERT INTO peer_blocks VALUES(4,1)")
   const fallback=await call(candidate,{})
   assert(!fallback.peers.some(p=>p.id===4));assert.equal(fallback.peers.length,498)
   assert(reader.stats.inline>prev)
   const firstElapsed=Date.now()-stamp
   for(let n=0;n<240&&reader.stats.starts<2;n++)await sleep(25)
   assert.equal(reader.stats.starts,2)
   const used=reader.stats.used
   const back=await call(candidate,{})
   assert.deepEqual(fallback.peers,back.peers)
   assert(reader.stats.used>used)
   console.log('PASS reader IPC disconnect, fallback w/ block, restart parity; ms through fallback & restart:',firstElapsed,Date.now()-stamp)
   db.exec("DELETE FROM peer_blocks")
   const first=await call(candidate,{delta:1})
   db.exec("INSERT INTO peer_blocks VALUES(3,1);UPDATE members SET nickname='更新' WHERE id=7")
   const next=await call(candidate,{delta:1,cursor:first.cursor})
   assert.deepEqual(next.removed,[3]);assert.equal(next.peers.find(p=>p.id===7).name,'更新')
   assert(!next.peers.some(p=>p.id===3))
   const t2=crypto.randomBytes(32).toString('hex')
   db.prepare('UPDATE users SET session=? WHERE id=2').run(crypto.hash('sha256',t2))
   const call2=x=>candidate.request({version:12,build:105,op:'sync',features:'delta1',...x},t2,'local',()=>true)
   const find=(out,id=2)=>out.peers.find(p=>p.id===id)
   const quiet=await call(candidate,{delta:1})
   assert.equal(find(quiet).online,false)
   await call2({op:'pulse'})
   const refreshed=await call(candidate,{delta:1,cursor:quiet.cursor})
   assert.equal(find(refreshed).online,true)
   const unchanged=await call(candidate,{delta:1,cursor:refreshed.cursor})
   assert.equal(unchanged.peers.length,0)
   await call2({op:'loc',cell:[3666,11700]})
   assert.equal(find(await call(candidate,{})).range,null)
   await call(candidate,{op:'loc',cell:[3665,11700]})
   const nearby=find(await call(candidate,{}))
   assert(nearby.range&&nearby.fix&&nearby.sector!==undefined)
   assert.equal(nearby.area,undefined)
   await call2({op:'hide'})
   const hidden=find(await call(candidate,{}))
   assert.equal(hidden.range,null);assert(!hidden.fix);assert.equal(hidden.sector,undefined)
   db.exec("INSERT INTO portraits VALUES(2,'rev2','synthetic-jpeg')")
   assert.equal(find(await call(candidate,{})).jpeg,'synthetic-jpeg')
   assert.equal(find(await call(candidate,{known:['2:rev2']})).jpeg,undefined)
   db.exec("INSERT INTO chat_pins VALUES(1,2,123);INSERT INTO peer_blocks VALUES(2,7)")
   assert.equal(find(await call(candidate,{})).pinnedAt,123)
   const other=await call2({})
   assert.equal(find(other,1).pinnedAt,0);assert.equal(find(other,7),undefined)
   assert(find(await call(candidate,{}),7))
   console.log('PASS presence delta, location opt-out, avatar knowledge, per-viewer pin and reverse block isolation')
   console.log('PASS fresh profile, hidden ages, avatar, external commit, rollback, empty history, full + delta parity, comparisons',checks)
  }finally{candidate.vault.stop()}
 }finally{reader.stop()}
}
main().catch(e=>{console.error(e.stack.slice(0,700));process.exitCode=1}).finally(()=>{
 core.vault.stop();db.close();process.chdir(root)
 if(dir!==root&&require('node:path').basename(dir).startsWith('local-only-'))fs.rmSync(dir,{recursive:true,force:true})
})
