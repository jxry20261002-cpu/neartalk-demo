'use strict'
// SG isolation lab: route live WSS through independent TLS workers. The only
// session authority and source for unread recovery remains the writer.
// Dedicated, non-persistent, same-host Redis. No HTTP, cookies or bearer travels
// on this bus. It is safe to drop the bus: reset sessions, then read from DB.
const crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path')
const {EventEmitter}=require('node:events')
const random=()=>crypto.randomBytes(16).toString('hex')
const ident=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s)
const valid=s=>typeof s==='string'&&/^[a-z][a-z0-9]{0,14}$/.test(s)
async function bus(name,onData,lost){
  const m=process.env.NT_MARKET
  if(!['CN','SG'].includes(m)||process.env.NT105_LOCAL!=='synthetic'||process.env['NT_'+m+'_SCALE']!=='1'||!valid(name))throw Error('local lab only')
  const sock=process.env['NT_'+m+'_EDGE_SOCKET'],keyFile=process.env['NT_'+m+'_EDGE_SECRET']
  for(const file of [sock,keyFile]){
    if(!path.isAbsolute(file)||fs.realpathSync(file)!==file)throw Error('private path required')
    const dir=fs.statSync(path.dirname(file)),st=fs.lstatSync(file)
    if([dir,st].some(f=>f.uid!==process.getuid()||(f.mode&0o077))||
       !(file===sock?st.isSocket():st.isFile()&&st.nlink===1&&st.size===32))throw Error('unsafe edge file')
  }
  const key=fs.readFileSync(keyFile),prefix='nt'+m.toLowerCase()+':'+crypto.createHmac('sha256',key).update('namespace').digest('hex').slice(0,24)+':'
  const Redis=require('ioredis')
  const make=()=>new Redis({path:sock,maxRetriesPerRequest:0,enableOfflineQueue:false,lazyConnect:true,retryStrategy:()=>null,commandTimeout:3500})
  const tx=make(),rx=make()
  // The admission limit counts original frames, even when several of
  // them later share one authenticated Redis publication.
  const batches=new Map(),maxBatch=32
  let closed=false,pending=0,queued=0,lease,scheduled
  const nonce=random(),lock=prefix+'live:'+name
  function fail(){
    if(closed)return
    closed=true;clearInterval(lease);clearImmediate(scheduled)
    batches.clear();queued=0;tx.disconnect();rx.disconnect();key.fill(0)
    lost()
  }
  for(const link of [tx,rx])link.on('error',fail).on('close',fail)
  await Promise.all([tx.connect(),rx.connect()])
  if(!await tx.set(lock,nonce,'EX',10,'NX'))throw Error('edge already present')
  lease=setInterval(async()=>{
    try{
      if(!await tx.eval("if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('expire',KEYS[1],10) else return 0 end",1,lock,nonce))fail()
    }catch{fail()}
  },2500).unref()
  rx.on('message',(channel,b64)=>{
    if(closed||channel!==prefix+name||b64.length>400000)return
    let data
    try{
      const raw=Buffer.from(b64,'base64')
      const d=crypto.createDecipheriv('aes-256-gcm',key,raw.subarray(0,12))
      d.setAAD(Buffer.from(channel));d.setAuthTag(raw.subarray(12,28))
      data=JSON.parse(Buffer.concat([d.update(raw.subarray(28)),d.final()]))
    }catch{return}
    if(!valid(data?.from))return
    if(Array.isArray(data.beats)){
      // Only heartbeat controls can share an envelope. Each row goes
      // through the same per-link sequence/session checks as a single frame.
      const op=name==='writer'?'pong':'ping'
      if(data.op!==op||(name==='writer')===(data.from==='writer')||
         !data.beats.length||data.beats.length>maxBatch)return
      for(const entry of data.beats){
        if(closed)return
        if(!Array.isArray(entry)||entry.length!==3)continue
        const [at,link,seq]=entry
        if(!Number.isSafeInteger(at)||Math.abs(Date.now()-at)>8000||
           !ident(link)||!Number.isSafeInteger(seq)||seq<1)continue
        try{onData({from:data.from,op,link,seq,at})}catch{fail();return}
      }
      return
    }
    if(!Number.isSafeInteger(data.at)||Math.abs(Date.now()-data.at)>8000||!ident(data.link))return
    try{onData(data)}catch{fail()}
  })
  await rx.subscribe(prefix+name)
  function publish(to,message,count){
    if(closed)return false
    const channel=prefix+to,iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',key,iv)
    c.setAAD(Buffer.from(channel))
    const raw=Buffer.from(JSON.stringify(message))
    if(raw.length>270000)return false
    const body=Buffer.concat([c.update(raw),c.final()])
    pending+=count
    tx.publish(channel,Buffer.concat([iv,c.getAuthTag(),body]).toString('base64')).then(n=>{
      pending-=count
      if(n!==1&&name!=='writer')fail()
    },fail)
    return true
  }
  function flush(to){
    const batch=batches.get(to)
    if(!batch)return !closed
    batches.delete(to)
    queued-=batch.beats.length
    if(!publish(to,batch,batch.beats.length)){fail();return false}
    return true
  }
  function flushTurn(){
    scheduled=undefined
    for(const to of batches.keys())flush(to)
  }
  function send(to,link,seq,op,value){
    if(closed)return false
    if(pending+queued>=8192){fail();return false}
    if((op==='ping'&&name==='writer')||(op==='pong'&&to==='writer')){
      let batch=batches.get(to)
      if(!batch){batch={from:name,op,beats:[]};batches.set(to,batch)}
      batch.beats.push([Date.now(),link,seq]);queued++
      if(batch.beats.length===maxBatch)return flush(to)
      if(!scheduled)scheduled=setImmediate(flushTurn)
      return true
    }
    // A chat frame, open or close may arrive before the scheduled flush.
    // Write previous controls on this Redis channel first, without waiting
    // for a timer or an acknowledgement. Do not delay application data.
    if(!flush(to))return false
    return publish(to,{at:Date.now(),from:name,link,seq,op,value},1)
  }
  return {send,stop:fail}
}
async function writer(authorize,accept,limit){
  const current=new Map(),recent=new Map()
  let io
  function onData({from,link,seq,op,value}){
    if(from==='writer')return
    let conn=current.get(link)
    if(op==='open'){
      if(seq!==0||conn||recent.has(link))return
      const now=Date.now()
      for(const [k,v] of recent){if(v>now)break;recent.delete(k)}
      if(recent.size>=32768||current.size>=limit)return io.send(from,link,1,'end')
      recent.set(link,now+17000)
      const user=authorize(value?.digest)
      if(!user)return io.send(from,link,1,'end')
      const s=new EventEmitter()
      let serial=0
      function end(){
        if(s.readyState!==1)return
        current.delete(link);s.readyState=3;s.emit('close')
      }
      const write=(cmd,data)=>{
        if(s.readyState===1&&!io.send(from,link,++serial,cmd,data))end()
      }
      conn={from,received:0,s,end}
      current.set(link,conn)
      Object.assign(s,{readyState:1,bufferedAmount:0,ping:()=>write('ping'),send:v=>write('data',v),
        terminate(){write('end');end()},close(){this.terminate()}})
      accept(user,{'x-neartalk-maxpeer':value.max,'x-neartalk-rooms':value.rooms,'x-neartalk-unread':value.unread},s)
      return
    }
    if(!conn||conn.from!==from||seq<=conn.received)return
    if(seq!==++conn.received||op==='end')conn.end()
    else if(op==='pong')conn.s.emit('pong')
  }
  io=await bus('writer',onData,()=>{for(const v of current.values())v.end()})
  return io
}
async function gateway({name,port,tls,limit}){
  if(!valid(name)||name==='writer'||!/^3[0-9]{4}$/.test(String(port)))throw Error('bad gateway')
  const hub=new (require('ws').WebSocketServer)({noServer:true,maxPayload:4096,perMessageDeflate:false})
  const server=require('node:https').createServer(tls,(_,res)=>{res.writeHead(404);res.end()})
  const sockets=new Map()
  let stopping=false
  const io=await bus(name,({link,from,seq,op,value})=>{
    const s=sockets.get(link)
    if(!s||from!=='writer'||seq<=s.recv)return
    if(seq!==++s.recv||op==='end'||s.bufferedAmount>131072)return s.terminate()
    s.last=Date.now()
    if(op==='data')s.send(value)
    if(op==='ping')s.ping()
  },()=>{
    for(const s of sockets.values())s.terminate()
    server.close()
    if(!stopping)process.exitCode=1
  })
  server.maxConnections=limit
  server.on('upgrade',(req,socket,head)=>{
    const h=req.headers,t=h.authorization
    if(req.url!=='/events'||h.origin||!/^Bearer [a-f0-9]{64}$/.test(t||''))return socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n')
    const digest=crypto.hash('sha256',t.slice(7))
    hub.handleUpgrade(req,socket,head,s=>{
      const id=random()
      let seq=0
      sockets.set(id,s)
      s.recv=0;s.last=Date.now()
      s.on('error',()=>s.terminate())
      s.on('message',()=>s.close(1008))
      s.on('pong',()=>{if(s.probed){s.probed=false;io.send('writer',id,++seq,'pong')}})
      const ping=s.ping.bind(s)
      s.ping=()=>{s.probed=true;ping()}
      s.on('close',()=>{sockets.delete(id);io.send('writer',id,++seq,'end')})
      if(!io.send('writer',id,0,'open',{digest,max:h['x-neartalk-maxpeer'],rooms:h['x-neartalk-rooms'],unread:h['x-neartalk-unread']}))s.terminate()
    })
  })
  const tick=setInterval(()=>{
    for(const s of sockets.values())if(Date.now()-s.last>(s.recv?43000:4500))s.terminate()
  },1000).unref()
  process.once('SIGTERM',()=>{stopping=true;clearInterval(tick);io.stop()})
  server.listen(Number(port),'127.0.0.1',()=>process.send?.({ready:name}))
}
module.exports={writer,gateway}
