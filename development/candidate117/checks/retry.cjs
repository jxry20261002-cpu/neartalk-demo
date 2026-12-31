'use strict'
const assert=require('node:assert/strict')
// Inject bridge outcomes only in the synthetic browser. If a read retries,
// the successful attempt must actually travel over local TLS.
module.exports=async({page,tokens,errors})=>{
 const p=await page(tokens[0],390)
 await p.waitForFunction(()=>data?.me&&NTPrivate.ready()&&!requesting&&!pending)
 const replay=await p.evaluate(async()=>{
  const real=rawRpc,oplog=[]
  requesting=true
  try{
   for(const [op,error,mode] of [['sync',598],['sync',408],['sync',503],['sync',504],['send',503],['sync',429],['sync',598,'twice'],['sync',495],['sync',401],['sync',598,'change'],['send',598],['loc',598],['post',598],['pulse',408]]){
    let calls=0
    rawRpc=async(o,...args)=>{
     calls++
     if(o!==op)throw Error('unexpected action')
     if(mode==='change')seq++
     if(calls===1||mode==='twice'||o!=='sync'){
      if(mode==='change')setTimeout(()=>seq++,30)
      throw error
     }
     return real(o,...args)
    }
    let result
    try{result=(await transport(op)).me.id===data.me.id?'synced':'invalid'}
    catch(e){result=Number(e)}
    oplog.push([calls,result])
   }
  }finally{rawRpc=real;requesting=false}
  return oplog
 })
 assert.deepEqual(replay,[[2,'synced'],[2,'synced'],[2,'synced'],[2,'synced'],[1,503],[1,429],[2,598],[1,495],[1,401],[1,598],[1,598],[1,598],[1,598],[1,408]])
 assert.deepEqual(errors,[])
 console.log('PASS interrupted sync or timeout retries once via local HTTPS, second interruption stops')
 console.log('PASS no automatic replay after TLS rejection, auth failure, sequence change, send, location, post or heartbeat timeout')
}
