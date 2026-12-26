// Use the actual staged bridge, including a lost reply after server commit.
const assert=require('node:assert/strict')
module.exports=async function transportTest(p){
 await p.waitForFunction(()=>data&&ntBaseline&&!pending&&!requesting)
 const result=await p.evaluate(async()=>{
  const real=NearLink.connectPair, original=window.ntStreamReady
  const calls=[]
  requesting=true
  try{
   window.ntStreamReady=()=>true
   NearLink.connectPair=(id,code,body)=>{
    const x=JSON.parse(body)
    calls.push(x.op)
    if(x.op==='send')return queueMicrotask(()=>ntReply(id,btoa('598')))
    if(calls.length===1){
     const realReply=window.ntReply
     window.ntReply=(i,b,t)=>{
      window.ntReply=realReply
      realReply(i,btoa('598'),t)
     }
    }
    return real(id,code,body)
   }
   const before=data.peers.map(p=>p.id)
   const recovered=await rpc('sync')
   const patch=await rpc('sync')
   const error=await rpc('send').catch(e=>e)
   requesting=false
   if(data?.capabilities?.idlePulse){
    const count=calls.length
    if(ntNextRead-performance.now()>9100)throw Error('Radar would expire before the next refresh')
    await ntTick()
    if(calls.length!==count)throw Error('Unexpected idle request')
    ntNextPulse=0
   }
   await ntTick()
   requesting=true
   const during=rpc('sync')
   for(let k=0;k<200;k++)window.streamEvent({type:'message',msg:{peer:k%2?0:-1}})
   await during
   const invalidated=!ntPulseDue
   requesting=false
   await ntTick()
   requesting=true
   const canvas=document.createElement('canvas')
   canvas.width=1024;canvas.height=768
   const g=canvas.getContext('2d'),pixels=g.createImageData(1024,768)
   for(let i=0;i<pixels.data.length;i+=4){
    pixels.data[i]=i%251;pixels.data[i+1]=i%133;pixels.data[i+2]=i%191;pixels.data[i+3]=255
   }
   g.putImageData(pixels,0,0)
   const photo=ntCompressPhoto(canvas,1024,768)
   return {calls,invalidated,before,after:patch.peers.map(p=>p.id),full:!recovered.base,matched:patch.base===recovered.cursor,error,
    photoOK:photo.startsWith('data:image/jpeg;base64,')&&photo.length<=105000}
  }finally{
   NearLink.connectPair=real;window.ntStreamReady=original;requesting=false
  }
 })
 assert.deepEqual(result.calls,['sync','sync','sync','send','pulse','sync','sync'])
 assert.deepEqual(result.after,result.before)
 assert(result.invalidated&&result.full&&result.matched&&result.photoOK)
 assert.equal(result.error,598)
 await p.waitForFunction(()=>ntBaseline&&!pending&&!requesting)
 const extra=await p.evaluate(async()=>{
  if(pending||requesting||!ntBaseline)throw Error('expected idle sync')
  const real=NearLink.connectPair,original=window.ntStreamReady,baseline=ntBaseline
  const out=[]
  try{
   window.ntStreamReady=()=>true
   ntPulseDue=true
   ntNextRead=performance.now()+10000
   ntNextPulse=0
   NearLink.connectPair=(id,code,body)=>{
    const x=JSON.parse(body)
    out.push(x.op)
    if(x.op==='pulse')return queueMicrotask(()=>ntReply(id,btoa('503')))
    return real(id,code,body)
   }
   await ntTick()
   const retry=ntBaseline===baseline&&!ntPulseDue
   await ntTick()
   const reconciled=ntBaseline?.cursor!==baseline.cursor
   const hints=[]
   for(const sec of [12,25,29,30]){
    hold={started:Date.now()-sec*1000}
    updateHold()
    hints.push([$('voiceElapsed').textContent,$('voiceHint').textContent])
   }
   return {retry,reconciled,out,hints}
  }finally{hold=null;hideHold();NearLink.connectPair=real;window.ntStreamReady=original}
 })
 assert(extra.retry&&extra.reconciled)
 assert.deepEqual(extra.out,['pulse','sync'])
 assert.deepEqual(extra.hints.map(row=>row[0]),['0:12','0:25','0:29','0:30'])
 assert.match(extra.hints[0][1],/最长30秒/)
 assert.match(extra.hints[2][1],/还可录 1 秒/)
 console.log('PASS transient pulse failure and 30 second voice countdown')
 const tries=await p.evaluate(async()=>{
  const real=NearLink.connectPair,prior=requesting,results=[]
  requesting=true
  try{
   for(const [op,status] of [['history',598],['image',408],['voice',598],['postImage',598],['sync',495],['send',408],['room',598],['pulse',408]]){
    let count=0
    NearLink.connectPair=id=>{count++;queueMicrotask(()=>ntReply(id,btoa(String(status))))}
    results.push([await rpc(op).catch(e=>e),count])
   }
   return results
  }finally{NearLink.connectPair=real;requesting=prior}
 })
 assert.deepEqual(tries,[[598,2],[408,2],[598,2],[598,2],[495,1],[408,1],[598,1],[408,1]])
 console.log('PASS bounded media/history retries and no replay on TLS or writes')
 console.log('PASS recovery after dropped patch, single send, pulse, 200 room events during sync, image budget')
}
