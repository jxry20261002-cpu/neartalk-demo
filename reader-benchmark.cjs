'use strict'
// Offline differential test, no listener. Compare the new projection with
// the original indexed SQL and the actual public response shape.
const assert=require('node:assert/strict')
const sleep=require('node:timers/promises').setTimeout
const worker=require('./lab/reader.cjs')
if(process.argv[2]==='cn-reader'){worker.child();return}
process.env.NT105_LOCAL='synthetic'
const size=Number(process.env.NT_MEMBER_LIMIT||500)
assert([200,500].includes(size))
process.env.NT_MEMBER_LIMIT=String(size)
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
 for(let i=4;i<=size;i++){user.run(i,'member-'+i);core.hydrate(i)}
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
  const a=2+i%(size-1),b=i%13?1:((a+3)%(size-1)+2)
  msg.run(i%2?a:b,i%2?b:a,'[加密消息]',Date.now(),i%11?0:1,['text','image','voice'][i%3])
 }
 db.exec('INSERT INTO chat_deleted SELECT 1,id FROM direct WHERE id%5=0; COMMIT')
 const reader=worker.pool(db,file)
 try{
  for(let i=0;i<120&&!reader.stats.starts;i++)await sleep(25)
  assert.equal(reader.stats.starts,1)
  const ids=[1,2,5,29,33,41,100,120,150,180]
  const reference=ids.map(id=>before(id).map(visible))
  for(const group of [1,4]){
   const time=[]
   let fallback=0
   for(let i=0;i<100;i++){
    const j=i%10, id=ids[j]
    const start=performance.now()
    const snapshots=await Promise.all(Array.from({length:group},()=>reader.read(id)))
    const results=snapshots.map(x=>{
     const peers=reader.consume(x)
     if(peers)return peers
     fallback++
     return before(id)
    })
    const cost=performance.now()-start
    for(const r of results){assert(r);assert.deepEqual(r.map(visible),reference[j])}
    time.push(cost)
   }
   time.sort((a,b)=>a-b)
   console.log(JSON.stringify({size,group,fallback,count:time.length,p50:+time[49].toFixed(2),p95:+time[94].toFixed(2),p99:+time[98].toFixed(2)}))
  }
 }finally{reader.stop()}
}
main().catch(e=>{console.error(e.stack.slice(0,700));process.exitCode=1}).finally(()=>{
 core.vault.stop();db.close();process.chdir(root)
 if(dir!==root&&require('node:path').basename(dir).startsWith('local-only-'))fs.rmSync(dir,{recursive:true,force:true})
})
