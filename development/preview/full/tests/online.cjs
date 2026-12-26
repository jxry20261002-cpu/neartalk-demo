// Paced loopback sample. No external endpoint, invitations or real accounts.
const https=require('node:https'),ws=require('ws'),assert=require('node:assert/strict')
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
module.exports=async({ca,tokens})=>{
 const live=[],host='127.0.0.1',port=18443
 const agent=new https.Agent({keepAlive:true,maxSockets:12})
 const headers=i=>({Authorization:'Bearer '+tokens[i],'X-NearTalk-Rooms':'2','X-NearTalk-Unread':'1','X-NearTalk-MaxPeer':'500'})
 const connect=i=>new Promise((resolve,reject)=>{
  const s=new ws('wss://127.0.0.1:18443/events',{ca,headers:headers(i),handshakeTimeout:5000})
  live.push(s)
  s.on('message',raw=>{const e=JSON.parse(raw);if(e.type==='unread')s.snapshot=e})
  s.on('error',reject)
  s.once('message',raw=>JSON.parse(raw).type==='ready'?resolve():reject(Error('missing ready')))
 })
 const times=[]
 let bytes=0,failed=0
 const rounds=Number(process.env.NT_MIXED_ROUNDS||0)
 assert(Number.isInteger(rounds)&&rounds>=0&&rounds<=60)
 const sample=ext=>require('node:fs').readFileSync(require('node:path').join(process.env.NT_SERVICE,'server','fixture.'+ext)).toString('base64')
 const jpeg=rounds?sample('jpg'):null,audio=rounds?sample('m4a'):null
 const kinds={text:0,image:0,voice:0}
 const request=(i,op,kind='text')=>new Promise((resolve,reject)=>{
  const start=performance.now()
  const q=https.request({host,port,agent,ca,method:'POST',path:'/full',headers:{...headers(i),'Content-Type':'application/json','Accept-Encoding':'gzip'}},res=>{
   const data=[]
   res.on('data',b=>{bytes+=b.length;data.push(b)})
   res.on('error',reject)
   res.on('end',()=>{
    try{
     if(res.statusCode!==200)failed++
     else{
      const raw=Buffer.concat(data)
      const result=JSON.parse(res.headers['content-encoding']==='gzip'?require('node:zlib').gunzipSync(raw):raw)
      if(op==='sync')assert.equal(result.peers.length,tokens.length-1)
      else if(op==='send'){assert(result.ack);kinds[kind]++}
      else assert(result.pulse)
     }
     times.push(performance.now()-start)
     resolve()
    }catch(e){reject(e)}
   })
  })
  q.on('error',reject)
  q.setTimeout(8000,()=>q.destroy(Error('timeout')))
  q.end(JSON.stringify({version:12,build:94,features:'delta1-room1',campus:true,roomPreview:true,delta:1,op,...(op==='send'?{kind,target:(i+1)%tokens.length+1,clientId:require('node:crypto').randomBytes(16).toString('hex'),...(kind==='text'?{text:'demo'}:kind==='image'?{jpeg}:{audio})}:{})}))
 })
 try{
  for(let i=0;i<tokens.length;i+=10)await Promise.all(tokens.slice(i,i+10).map((_,j)=>connect(i+j)))
  const start=performance.now()
  for(const op of ['sync','pulse'])await Promise.all(tokens.map(async(_,i)=>{await wait(i*25);await request(i,op)}))
  for(let r=0;r<rounds;r++){
   await Promise.all(tokens.map(async(_,i)=>{
    await wait(i*25)
    const slot=(i+r)%20
    if(slot<3)await request(i,'send',['text','image','voice'][slot])
    else await request(i,slot%3?'pulse':'sync')
   }))
  }
  await wait(500)
  assert(live.every(s=>s.readyState===ws.OPEN))
  const old=live[1]
  old.terminate()
  await new Promise(resolve=>old.once('close',resolve))
  await request(0,'send')
  await connect(1)
  const recovered=await new Promise((resolve,reject)=>{
   const timeout=setTimeout(()=>reject(Error('missing snapshot')),4000)
   const s=live.at(-1)
   if(s.snapshot){clearTimeout(timeout);resolve(s.snapshot);return}
   s.once('message',raw=>{clearTimeout(timeout);resolve(JSON.parse(raw))})
  })
  assert(recovered.rows.some(r=>r.peer===1&&r.unread>=1))
  times.sort((a,b)=>a-b)
  console.log('SAMPLE',JSON.stringify({online:tokens.length,rounds,kinds,requests:times.length,failed,bytes,p99Ms:+times[Math.ceil(times.length*.99)-1].toFixed(2),p95Ms:+times[Math.ceil(times.length*.95)-1].toFixed(2),elapsedMs:Math.round(performance.now()-start),reconnected:true}))
  assert.equal(failed,0)
 }finally{for(const s of live)s.terminate();agent.destroy()}
}
