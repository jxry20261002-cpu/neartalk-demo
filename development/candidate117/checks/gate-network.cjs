'use strict'
const assert=require('node:assert/strict'),https=require('node:https')
const wait=require('node:timers/promises').setTimeout
const {args}=require('../api/lab/qa/lab/unit.cjs')
module.exports=async function({tokens,ca,db}){
 const agent=new https.Agent({ca,keepAlive:true,maxSockets:16})
 function rpc(id,op,extra={}){
  return new Promise((ok,bad)=>{
   const r=https.request({hostname:'127.0.0.1',port:18445,path:'/full',agent,method:'POST',ca,
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+tokens[id-1]}},res=>{
     const chunks=[];res.on('data',v=>chunks.push(v));res.on('error',bad)
     res.on('end',()=>ok({status:res.statusCode,data:JSON.parse(Buffer.concat(chunks))}))
    })
   r.on('error',bad)
   r.end(JSON.stringify({op,version:12,build:105,features:'delta1',...extra}))
  })
 }
 try{
  const ids=await Promise.all(Array.from({length:6},(_,k)=>NTBox.identity(k+1)))
  for(const id of ids)assert.equal((await rpc(id.uid,'privateKeys',{pub:id.pub})).data.fp,id.fp)
  const sends=[]
  for(const [j,kind] of ['image','voice','text'].entries()){
   const a=ids[2*j],b=ids[2*j+1]
   const packet=await NTBox.seal(await NTBox.pair(a,b.uid,b.pub),{...args(kind),target:b.uid})
   sends.push([a.uid,packet])
  }
  const controlled=process.env.NT_GATE_FIXTURE==='1'
  if(controlled)require('node:fs').writeFileSync('gate.start','1',{flag:'wx'})
  else await wait(1010-Date.now()%1000)
  const start=Date.now()
  const warm=await Promise.all(Array.from({length:100},(_,i)=>rpc(i+1,'pulse')))
  assert(warm.every(x=>x.status===200))
  if(!controlled)assert(Date.now()-start<700&&Date.now()%1000<700)
  const reads=sends.map(([id])=>rpc(id,'pulse'))
  await wait(40)
  const results=sends.map(([id,p])=>rpc(id,'send',p))
  await wait(60)
  const duplicate=await rpc(1,'send',sends[0][1])
  assert.equal(duplicate.status,429)
  if(controlled)require('node:fs').writeFileSync('gate.tick','1',{flag:'wx'})
  const responses=await Promise.all(results)
  assert((await Promise.all(reads)).every(x=>x.status===200))
  for(const [j,res] of responses.entries()){
   assert.equal(res.status,200)
   assert.equal(res.data.ack.clientId,sends[j][1].clientId)
  }
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM direct d JOIN nt104_boxes b ON b.mid=d.id').get().n,3)
  assert.equal((await rpc(1,'send',sends[0][1])).data.ack.id,responses[0].data.ack.id)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM direct').get().n,3)
  console.log('PASS local HTTPS 100 admissions then 3 heartbeats + 3 same-sender sealed sends, image/voice/text persisted once, duplicate refused while pending, replay idempotent')
 }finally{agent.destroy()}
}
