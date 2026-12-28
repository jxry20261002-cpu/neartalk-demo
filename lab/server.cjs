// Private adult device lab; never shares a database or login with production.
const {memberLimit,maxPeer}=require('./limits.cjs')
const {gzip}=require('node:zlib')
const {WebSocketServer,WebSocket}=require('ws')
const https=require('node:https'), fs=require('node:fs'), crypto=require('node:crypto')


const hash=s=>crypto.createHash('sha256').update(s).digest('hex')
const day=()=>Math.floor((Date.now()+28800000)/86400000)
function issue(db,admin){
 const code=String(crypto.randomInt(10000000,100000000))
 db.prepare('DELETE FROM invites WHERE expires<=? OR owner=1 AND ?=1').run(Date.now(),+admin)
 if(!admin&&db.prepare('SELECT count(*) n FROM invites WHERE owner=0').get().n>=20)fail(429,'有效邀请码已达 20 个，请先撤销或等待过期')
 const now=Date.now()
 db.prepare('INSERT INTO invites VALUES(?,?,?)').run(hash(code),+admin,now+600000)
 if(!admin)db.prepare('INSERT OR REPLACE INTO passes(digest,issued,expires) VALUES(?,?,?)').run(hash(code),now,now+600000)
 return code
}
function fail(status,error){throw Object.assign(Error(error),{status})}
const tls={key:fs.readFileSync('key.pem'),cert:fs.readFileSync('cert.pem'),minVersion:"TLSv1.2",handshakeTimeout:8000,requestTimeout:9000,headersTimeout:6000,connectionsCheckingInterval:2000,maxHeaderSize:8192}
const large=require('./large.cjs')
function service(db){
 const updates=require('./update.cjs')(require('./update.json'),db)
 const last=new Map(),attempts=new Map()
 // Mobile networks can change addresses or share an egress. Authenticate sessions
 // independently of IP, and keep unauthenticated traffic off the member budget.
 const activeSession=db.prepare('SELECT id,expires FROM users WHERE session=? AND expires>?')
 const visitors=new Map()
 let visitorWindow=0,totalVisitors=0
 function sessionFor(req){
  const auth=req.headers.authorization
  if(!auth||!/^Bearer [a-f0-9]{64}$/.test(auth))return null
  return activeSession.get(hash(auth.slice(7)),Date.now())
 }
 function allowVisitor(req){
  const now=Math.floor(Date.now()/10000)
  if(visitorWindow!==now){visitors.clear();totalVisitors=0;visitorWindow=now}
  const addr=req.socket.remoteAddress
  const count=visitors.get(addr)||0
  if(count>=60||totalVisitors>=600)return false
  visitors.set(addr,count+1);totalVisitors++
  return true
 }
 let second=0,count=0,nextRead=0
 const waiting=new Set()
 async function pace(d,token,res){
  if(d.action==='read' && token.length===64){
   const digest=hash(token)
   if(db.prepare('SELECT 1 FROM users WHERE session=? AND expires>?').get(digest,Date.now())){
    const now=Date.now()
    if(waiting.has(digest)||nextRead-now>3000)fail(429,'请稍后重试')
    const at=Math.max(now,nextRead)
    nextRead=at+14
    if(at>now){
     waiting.add(digest)
     try{await new Promise(resolve=>setTimeout(resolve,at-now))}
     finally{waiting.delete(digest)}
    }
   }
  }
  const s=Math.floor(Date.now()/1000)
  if(second!==s){second=s;count=0}
  if(++count>100){res.setHeader('Retry-After','1');fail(429,'请稍后重试')}
 }
 const sockets=new Map()
 const core=require('./core.cjs')(db,{notify,issue,pair,sockets,fail})
 const ops=require('./operations.cjs')(db,core,sockets,issue)
 const hub=new WebSocketServer({noServer:true,maxPayload:4096,perMessageDeflate:false})
 function notify(event,target=0,skip=0){
  const group=event.msg?.peer<=0,cityEvent=event.msg?.peer< -1
  const raw=JSON.stringify(cityEvent?{type:'message',msg:{regional:true,peer:0,id:event.msg.id,seq:event.msg.seq,time:event.msg.time}}:event)
  // Direct messages and private refreshes must not scan every connected socket.
  const recipient=target?sockets.get(target):null
  const destinations=target?(recipient?[[target,recipient]]:[]):sockets
  for(const [id,s] of destinations){
   if(id===skip)continue
   if(!core.eligible(id)){s.terminate();continue}
   if(group&&Boolean(s.regional)!==cityEvent)continue
   if(cityEvent&&(s.city!==-event.msg.peer||s.expires<=Date.now()||core.selectedCity(id)!==s.city))continue
   if(event.msg?.peer===-1&&!s.campus)continue
   if(event.msg&&core.blocked(event.msg.id,id))continue
   if(s.expires<=Date.now()||s.bufferedAmount>131072){s.terminate();continue}
   if(s.readyState===WebSocket.OPEN){
     if(event.msg?.peer>0&&event.msg.id>s.maxPeer)s.send('{"type":"refresh"}')
     else s.send(raw)
     if(event.reconcile&&s.recovery){
      try{s.send(JSON.stringify({type:'unread',rows:core.unreadSnapshot(id,s.campus,Date.now(),s.maxPeer,s.regional)}))}
      catch{s.terminate()}
     }
    }
  }
 }
 function attach(server){
  server.maxConnections=768
  server.keepAliveTimeout=15000
  // Keep the advertised 15s deadline. Allow a late client to retire its
  // pooled TLS socket before the server closes it on a congested link.
  server.keepAliveTimeoutBuffer=5000
  server.on('upgrade',(req,socket,head)=>{
   const user=sessionFor(req)
   if(!user&&!allowVisitor(req)){
    socket.end('HTTP/1.1 429 Too Many Requests\r\nRetry-After: 10\r\nConnection: close\r\n\r\n');return
   }
   if(req.url!=='/events'||!user||!core.eligible(user.id)||core.suspended(user.id)||req.headers.origin){
    socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');return
   }
   hub.handleUpgrade(req,socket,head,s=>{
    const id=user.id
    sockets.get(id)?.terminate()
    s.maxPeer=req.headers['x-neartalk-maxpeer']===String(maxPeer)?maxPeer:200
    s.regional=true
    if(s.regional)s.city=core.selectedCity(id)
    s.campus=req.headers['x-neartalk-rooms']==='2'
    sockets.set(id,s);s.expires=user.expires;s.alive=true
    s.on('error',()=>s.terminate())
    s.on('pong',()=>{s.alive=true})
    s.on('close',()=>{if(sockets.get(id)===s)sockets.delete(id)})
    s.on('message',()=>s.close(1008))
    // Opt in explicitly so legacy clients retain exactly their existing event contract.
    // The synchronous DB read and sends are ordered before subsequent live events.
    try{
     const recovery=req.headers['x-neartalk-unread']==='1'&&core.upgraded(id)
     s.recovery=recovery
     const rows=recovery?core.unreadSnapshot(id,s.campus,Date.now(),s.maxPeer,s.regional):null
     s.send(JSON.stringify(recovery?{type:'ready',unread:true}:{type:'ready'}))
     if(recovery)s.send(JSON.stringify({type:'unread',rows}))
    }catch{s.terminate()}
   })
  })
  const tick=setInterval(()=>{
   for(const [id,s] of sockets){
    if(!core.eligible(id)||!s.alive||s.expires<=Date.now())s.terminate()
    else{s.alive=false;s.ping()}
   }
  },20000).unref()
  server.operations=ops
  server.shutdown=()=>{ops.stop();core.vault.stop();clearInterval(tick);for(const s of sockets.values())s.terminate()}
  server.once('close',server.shutdown)
  return server
 }
 function pair(d,ip){
  const now=Date.now()
  for(const [k,v] of attempts)if(now>=v.until)attempts.delete(k)
  for(const [key,n] of [[ip,8],['all',40]]){
   const slot=attempts.get(key)||{hits:0,until:now+60000}
   if(slot.hits>=n)fail(429,'尝试过多，请等一分钟')
   attempts.set(key,slot)
  }
  const name=String(d.name||'').trim()
  if(!/^[\p{L}\p{N}_-]{1,14}$/u.test(name)||core.review.rejectText(null,"username",name,now))fail(400,'昵称限 1–14 个中英文字、数字、下划线或短横线')
  const invite=db.prepare('SELECT * FROM invites WHERE digest=? AND expires>?').get(hash(String(d.code)),now)
  if(!invite){
   attempts.get(ip).hits++;attempts.get('all').hits++
   fail(403,'邀请码错误、已使用或已过期')
  }
  const id=invite.owner?1:db.prepare('SELECT COALESCE(max(id),0)+1 AS id FROM users').get().id
  if(id===1&&core.member(1)?.pw)fail(409,'请使用已有管理员账号登录')
  if(id>memberLimit||(!invite.owner&&id===1))fail(409,'暂时无法加入')
  if(db.prepare('SELECT 1 FROM users WHERE name=? AND id<>?').get(name,id))fail(409,'昵称已被使用，请换一个')
  const token=crypto.randomBytes(32).toString('hex')
  db.exec('BEGIN IMMEDIATE')
  try{
   if(!db.prepare('DELETE FROM invites WHERE digest=? AND expires>?').run(invite.digest,Date.now()).changes)fail(403,'请重新获取邀请码')
   db.prepare('INSERT INTO users(id,name,session,expires,day) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET session=excluded.session,expires=excluded.expires,name=excluded.name').run(id,name,hash(token),now+86400000,day())
   db.prepare('UPDATE passes SET used=? WHERE digest=?').run(now,invite.digest)
   core.hydrate(id)
   db.exec('COMMIT')
  }catch(e){db.exec('ROLLBACK');throw e}
  sockets.get(id)?.terminate();last.delete(id);notify({type:"refresh"})
  return {token,id}
 }
 return attach(https.createServer(tls,async(req,res)=>{
  ops.track(req,res)
  res.setHeader('Cache-Control','no-store')
  try{
   const member=sessionFor(req)
   let actor=member?.id,entry
   res.once('finish',()=>{
    if(entry&&(['loc','hide'].includes(entry.op)&&res.statusCode===200))return
    if(req.url==='/full')core.security.record('app',actor,entry,res.statusCode)
   })
   // Local rollout probes must stay independent of the public request budget.
   const health=req.method==='GET'&&req.url==='/health'
   // Only disclose sampler freshness, never resource levels or incidents.
   if(health&&req.headers['x-nt-inspect']==='1'&&ops.ready(Date.now()))res.setHeader('X-NT-Inspection','ready')
   if(health&&req.socket.remoteAddress==='127.0.0.1')return res.end('NTLAB03_OK')
   if(!member&&!allowVisitor(req)){
    res.setHeader('Retry-After','10');res.setHeader('Connection','close')
    fail(429,'请稍后重试')
   }
   if(health)return res.end('NTLAB03_OK')
   res.setHeader('Content-Type','application/json;charset=utf-8')

   if(large.serve(req,res,db)||updates(req,res))return
   if(req.url!=='/full')fail(404,'请求无效')
   if(req.method!=='POST'||!['/sync','/full'].includes(req.url)||req.headers['content-type']!=='application/json')fail(404,'请求无效')

   const maxBytes=req.url==='/sync'?16384:member?600000:24576
   if(Number(req.headers['content-length'])>maxBytes){
    res.setHeader('Connection','close');fail(413,'内容过长')
   }
   const chunks=[]
   let size=0
   for await(const chunk of req.iterator({destroyOnReturn:false})){
    size+=chunk.length
    if(size>maxBytes){res.setHeader('Connection','close');fail(413,'内容过长')}
    chunks.push(chunk)
   }
   const body=Buffer.concat(chunks,size).toString('utf8')
   if(body.length>(req.url==='/sync'?4096:200000))fail(413,'内容过长')
   const d=JSON.parse(body)
   const auth=req.headers.authorization||''
   const token=auth.startsWith('Bearer ')?auth.slice(7):''
   if(!d||typeof d!=='object'||Array.isArray(d))fail(400,'请求无效')
   entry=d
   if(d.op==='login'||d.op==='register')actor=0
   if(!member){
    const enroll=req.url==='/full'?['login','register'].includes(d.op):d.action==='pair'
    if(!enroll)fail(401,'请登录')
   }else await pace(d,token,res)
   if(res.destroyed)return
   if(req.url==='/full'){
    if(d.op==='operations'&&(member?.id!==1||!core.eligible(1)||core.suspended(1)||d.version!==12))fail(403,'仅管理员')
    const value=d.op==='operations'?ops.action(d):core.request(d,token,req.socket.remoteAddress)
    if(typeof value==='number')return fail(value,'操作未完成')
    if(value.session)actor=activeSession.get(hash(value.session),Date.now())?.id
    const raw=JSON.stringify(value,(k,v)=>k==='_metadata'?undefined:v)
    // Opt in by encoding, never compress login/registration or credential responses.
    if((d.op==='sync'||d.op==='loc'||d.op==='send')&&value.me||
       ['feed','postImage','comments','history','voice','image','room','room2','cityRoom','cityList'].includes(d.op)&&!value.session){
     res.setHeader('Vary','Accept-Encoding')
     if(raw.length>1024&&/(?:^|,)\s*gzip\s*(?:,|$)/i.test(req.headers['accept-encoding']||'')){
      return gzip(raw,{level:3},(err,bytes)=>{
       if(res.destroyed)return
       if(err||bytes.length+48>=Buffer.byteLength(raw))return res.end(raw)
       res.setHeader('Content-Encoding','gzip')
       res.end(bytes)
      })
     }
    }
    return res.end(raw)
   }
  }catch(e){res.statusCode=e.status||400;res.end(JSON.stringify({error:e.status?e.message:'请求失败'}))}
 }))
}

async function start(){
 process.umask(0o077)
 const local=process.env.NT105_LOCAL==='synthetic'
 if(!local){
  if(process.cwd()!=='/var/lib/ntlab03'||process.getuid()===0)throw Error('Unexpected service environment')
  process.env.NT105_BOUNDARIES='/var/lib/ntlab03/nt105/node_modules/@lzxue/l7-tianditu-data'
  process.env.NT105_DB_KEY_FILE='/var/lib/ntlab03/nt105/database.key'
  process.env.NT104_CASE_FILE='/var/lib/ntlab03/nt105/cases.key'
 }
 const dbfile=local?'db/devices.sqlite':'db/devices105.sqlite'
 const open=require('./storage.cjs')
 if(!local&&!fs.existsSync(dbfile)){
  // Run only under the deployment lock after the old service has stopped.
  if(!fs.existsSync('nt105/first-cutover')||!fs.existsSync('db/devices.sqlite'))throw Error('No authorized cutover')
  // Never automatically import the old snapshot twice if a later database disappears.
  fs.writeFileSync('db/.nt105-import-started','105\n',{flag:'wx',mode:0o600})
  require('./migrate.cjs')('db/devices.sqlite',dbfile)
 }
 const db=open(dbfile)
 if(!db.prepare("SELECT name FROM sqlite_master WHERE name='nt105_origin'").get())throw Error('Missing migration marker')
 if(!local){
  if(!fs.existsSync('db/.nt105-import-started'))throw Error('Missing cutover receipt')
  const h=db.prepare('SELECT binding FROM nt105_origin').get()
  if(!h||h.binding!==require('./case-binding.cjs')())throw Error('Evidence key mismatch')
 }
 if(process.argv[2]==='invite'){
  console.log(issue(db,true));db.close();return
 }
 await large.prepare()
 const live=service(db)
 live.listen(18443,local?'127.0.0.1':'0.0.0.0')
 live.operations.start()
 process.once('SIGTERM',()=>{live.shutdown();live.close(()=>{db.close();process.exit(0)})})
}
start().catch(e=>{console.error('NearTalk startup refused',e.code||e.name);process.exit(1)})
