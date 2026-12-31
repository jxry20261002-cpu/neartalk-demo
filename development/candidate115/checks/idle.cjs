'use strict'
// Synthetic idle connection diagnostic. No interaction with Android or the soak listener.
const https=require('node:https'),assert=require('node:assert/strict')
const delay=require('node:timers/promises').setTimeout
module.exports=async function({tokens,ca}){
 const results={}
 async function sample(id,j){
  const ttl=id?5000:0
  const agent=new https.Agent({keepAlive:true,ca,maxSockets:1,timeout:ttl})
  const key='ttl'+ttl
  const stats=results[key]??={warm:0,ok:0,reused:0,errors:{}}
  let last,begin
  function call(){
   return new Promise(resolve=>{
    const req=https.request({host:'127.0.0.1',port:18445,method:'POST',path:'/full',ca,agent,headers:{'Content-Type':'application/json',Authorization:'Bearer '+tokens[id]}},r=>{
     let data=''
     r.on('data',b=>{data+=b})
     r.on('end',()=>{
      assert.equal(r.statusCode,200);assert.equal(JSON.parse(data).me.id,id+1)
      last=performance.now()
      resolve({success:true,reused:req.reusedSocket})
     })
    })
    req.setTimeout(7000,()=>req.destroy())
    req.on('error',e=>resolve({success:false,reused:req.reusedSocket,code:e.code,idle:Math.round(begin-last)}))
    req.end(JSON.stringify({op:'sync',version:12,build:105,features:'delta1'}))
   })
  }
  try{
   const a=await call();assert(a.success)
   stats.warm++
   await delay(20000+(j-7))
   begin=performance.now()
   const b=await call()
   if(b.reused)stats.reused++
   if(b.success)stats.ok++
   else{
    stats.errors[b.code]=(stats.errors[b.code]||0)+1
    console.log(JSON.stringify({key,...b}))
   }
  }finally{agent.destroy()}
 }
 for(let i=0;i<10;i++){
  await Promise.all([0,1].flatMap(id=>Array.from({length:12},(_,j)=>sample(id,j))))
  console.log('ROUND',i+1,JSON.stringify(results))
  await delay(400)
 }
 assert.equal(results.ttl5000.ok,120)
 assert.equal(results.ttl5000.reused,0)
}
