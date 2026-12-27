'use strict'
const WebSocket=require('ws'),https=require('node:https'),assert=require('node:assert/strict'),c=require('node:crypto')
module.exports=async function({ca,tokens}){
 const fix={latCell:3665,lngCell:11700,ageMs:1000,mock:false,accuracy:500}
 function rpc(who,op,args={}){
  return new Promise((resolve,reject)=>{
   const req=https.request({hostname:'127.0.0.1',port:18443,path:'/full',method:'POST',ca,headers:{'Content-Type':'application/json',Authorization:'Bearer '+tokens[who]}},res=>{
    let buf='';res.on('data',chunk=>buf+=chunk)
    res.on('end',()=>resolve(res.statusCode===200?JSON.parse(buf):res.statusCode))
   })
   req.on('error',reject);req.end(JSON.stringify({op,version:12,build:105,campus:true,regional:true,features:'delta1-room1',...args}))
  })
 }
 function resume(){
  return new Promise((resolve,reject)=>{
   const s=new WebSocket('wss://127.0.0.1:18443/events',{ca,headers:{Authorization:'Bearer '+tokens[0],'X-NearTalk-Unread':'1','X-NearTalk-Region':'1'}})
   const timer=setTimeout(()=>{s.terminate();reject(Error('No recovery snapshot'))},4000)
   s.on('error',reject)
   s.on('message',raw=>{
    const m=JSON.parse(raw)
    if(m.type!=='unread')return
    clearTimeout(timer);s.close()
    resolve(m.rows.filter(r=>r.regional))
   })
  })
 }
 for(const i of [0,1])assert.equal((await rpc(i,'cityJoin',fix)).city.code,370100)
 const sent=await rpc(1,'cityRoom',{city:370100,roomId:1,command:'send',text:'重连测试',clientId:c.randomBytes(16).toString('hex')})
 assert(sent.messages?.length)
 const rows=await resume()
 assert.equal(rows.length,1);assert.equal(rows[0].unread,1)
 assert.deepEqual(Object.keys(rows[0]).sort(),['peer','regional','seq','unread'])
 assert.deepEqual(await resume(),rows)
 assert.equal((await rpc(0,'cityLeave')).city,null)
 assert.deepEqual(await resume(),[])
 assert.equal(await rpc(0,'cityRoom',{city:370100,roomId:1}),409)
 console.log('PASS WSS after offline group delivery, two reconnects preserve one unread without content, exit clears snapshot and denies reads')
}
