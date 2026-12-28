// Private adult device lab; never shares a database or login with production.
const {memberLimit,maxPeer}=require('./limits.cjs')
const {gzip}=require('node:zlib')
const {WebSocketServer,WebSocket}=require('ws')
const https=require('node:https'), fs=require('node:fs'), crypto=require('node:crypto')
const {DatabaseSync}=require('node:sqlite')
const {strict:assert}=require('node:assert')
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
function database(path){
 const db=new DatabaseSync(path,{timeout:2500})
 db.exec(`CREATE TABLE IF NOT EXISTS invites(digest TEXT PRIMARY KEY,owner INTEGER,expires INTEGER);
 CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,name TEXT UNIQUE,session TEXT UNIQUE,expires INTEGER,used INTEGER DEFAULT 0,day INTEGER,mute INTEGER DEFAULT 0);
 CREATE TABLE IF NOT EXISTS msgs(seq INTEGER PRIMARY KEY AUTOINCREMENT,id INTEGER,peer INTEGER,text TEXT,time INTEGER,report INTEGER DEFAULT 0);`)
 return db
}
if(process.argv[2]==='invite'){
 if(process.getuid()===0)throw Error('Run as ntlab03')
 console.log(issue(database('db/devices.sqlite'),true))
 process.exit(0)
}
function fail(status,error){throw Object.assign(Error(error),{status})}
const tls={key:fs.readFileSync('key.pem'),cert:fs.readFileSync('cert.pem'),minVersion:"TLSv1.2",handshakeTimeout:8000,requestTimeout:9000,headersTimeout:6000,connectionsCheckingInterval:2000,maxHeaderSize:8192}
const large=require('./large.cjs')
function service(db,release=require('./update.json')){
 const updates=require('./update.cjs')(release,db)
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
   if(group&&Boolean(s.regional)!==cityEvent)continue
   if(cityEvent&&s.city!==-event.msg.peer)continue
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
   if(req.url!=='/events'||!user||core.suspended(user.id)||req.headers.origin){
    socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');return
   }
   hub.handleUpgrade(req,socket,head,s=>{
    const id=user.id
    sockets.get(id)?.terminate()
    s.maxPeer=req.headers['x-neartalk-maxpeer']===String(maxPeer)?maxPeer:200
    s.regional=req.headers['x-neartalk-region']==='1'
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
   for(const s of sockets.values()){
    if(!s.alive||s.expires<=Date.now())s.terminate()
    else{s.alive=false;s.ping()}
   }
  },20000).unref()
  server.operations=ops
  server.shutdown=()=>{ops.stop();clearInterval(tick);for(const s of sockets.values())s.terminate()}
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
 function sync(d,auth){
  const {action,room,peer}=d,now=Date.now()
  const user=db.prepare('SELECT * FROM users WHERE session=? AND expires>?').get(hash(auth),now)
  if(!user)fail(401,'登录已失效，请重新配对')
  const {id}=user,admin=id===1
  if(core.suspended(id))fail(423,'账号暂停')
  if(core.upgraded(id))fail(426,'请使用完整版')
  if(room==='dm'&&(core.suspended(peer)||core.blocked(id,peer)||core.upgraded(peer)))fail(403,'请双方升级再私聊')
  if(action==='logout'){
   db.prepare('UPDATE users SET session=NULL WHERE id=?').run(id)
   sockets.get(id)?.terminate();last.delete(id);return {logout:true}
  }
  if(!['group','dm','admin'].includes(room))fail(400,'无效页面')
  if((room==='admin'||['hide','mute','restore','dismiss','invite'].includes(action))&&!admin)fail(403,'仅管理员可操作')
  if(action==='invite')return {code:issue(db,false)}
  if(room==='dm'&&(!Number.isSafeInteger(peer)||peer===id||!db.prepare('SELECT 1 FROM users WHERE id=?').get(peer)))fail(400,'请先选择私聊对象')
  const q=core.quota(id,now,action!=='pause'&&room!=='admin')
  if(action==='pause'||room==='admin')last.delete(id)
  else last.set(id,now)
  if(action==='beat')return {left:q.left}
  if(action==='report'&&room==='group')notify({type:'refresh'},1)
  if(admin&&['hide','mute','restore','dismiss'].includes(action))notify({type:'refresh',reconcile:action==='hide'})
  if(action==='report'&&room==='group')db.prepare('UPDATE msgs SET report=1 WHERE seq=? AND peer=0 AND id<>?').run(d.seq,id)
  if(admin&&room==='admin'){
   if(action==='restore')db.exec('UPDATE users SET mute=0')
   if(['hide','mute','dismiss'].includes(action)){
    const target=db.prepare('SELECT * FROM msgs WHERE seq=? AND peer=0 AND report=1').get(d.seq)
    if(target){
     if(action==='mute')db.prepare('UPDATE users SET mute=? WHERE id=?').run(now+600000,target.id)
     db.prepare('UPDATE msgs SET report=0,retracted=MAX(retracted,?),text=? WHERE seq=?').run(+(action==='hide'),action==='hide'?'已由管理员撤回':target.text,target.seq)
    }
   }
  }
  let error=''
  if(action==='send'&&room!=='admin'){
   const text=String(d.text||'').trim()
   if(!text||text.length>300)error='请输入 1–300 字'
   else if(!q.vip&&(!q.left||user.used>=3600000&&user.day===day()))error='今日 60 分钟已用完'
   else if(room==='group'&&user.mute>now)error='群内禁言中'
   else if(/刷单返利|加微|代开发票/.test(text))error='小N助手 · 请勿发布广告'
   else if(room==='group'&&db.prepare('SELECT count(*) n FROM msgs WHERE id=? AND peer=0 AND text=? AND time>?').get(id,text,now-10000).n>=2){
    user.mute=now+600000
    db.prepare('UPDATE users SET mute=? WHERE id=?').run(user.mute,id)
    error='小N助手 · 重复刷屏，禁言 10 分钟'
   }else{
    const seq=db.prepare('INSERT INTO msgs(id,peer,text,time) VALUES(?,?,?,?)').run(id,room==='group'?0:peer,text,now).lastInsertRowid
    if(room==='dm')db.prepare('INSERT INTO direct(sender,recipient,body,ts) VALUES(?,?,?,?)').run(id,peer,text,now)
    const msg={id,peer:room==='group'?0:peer,seq,text,time:now,report:0}
    notify({type:'message',msg},msg.peer,id)
    db.prepare('DELETE FROM msgs WHERE (peer>=0 AND seq<=?) OR time<?').run(seq-3000,now-86400000)
   }
  }
  let where='peer=0',args=[]
  if(room==='dm'){where='((id=? AND peer=?) OR (id=? AND peer=?))';args=[id,peer,peer,id]}
  if(room==='admin')where='peer=0 AND report=1'
  const messages=db.prepare('SELECT * FROM msgs WHERE '+where+' AND time>? ORDER BY seq DESC LIMIT 50').all(...args,now-86400000).reverse().filter(m=>room==='admin'||!core.blocked(id,m.id)&&!core.suspended(m.id))
  const people=db.prepare('SELECT id,name FROM users ORDER BY id').all().map(p=>({...p,online:now-(last.get(p.id)||0)<(sockets.has(p.id)?45000:9000)}))
  return {id,admin,people,messages,error,muted:user.mute>now,left:q.left}
 }
 return attach(https.createServer(tls,async(req,res)=>{
  ops.track(req,res)
  res.setHeader('Cache-Control','no-store')
  try{
   const member=sessionFor(req)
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
   if(preload&&!cached&&req.url.startsWith('/lab/v2/'))fail(503,'更新准备中')
   if(large.serve(req,res,db)||updates(req,res))return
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
   if(!member){
    const enroll=req.url==='/full'?['login','register'].includes(d.op):d.action==='pair'
    if(!enroll)fail(401,'请登录')
   }else await pace(d,token,res)
   if(res.destroyed)return
   if(req.url==='/full'){
    if(d.op==='operations'&&(member?.id!==1||core.suspended(1)||d.version!==12))fail(403,'仅管理员')
    const value=d.op==='operations'?ops.action(d):core.request(d,token,req.socket.remoteAddress)
    if(typeof value==='number')return fail(value,'操作未完成')
    const raw=JSON.stringify(value)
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
   const result=d.action==='pair'?pair(d,req.socket.remoteAddress):sync(d,token)
   const raw=JSON.stringify(result)
   res.setHeader('Vary','Accept-Encoding')
   // Only compress chat snapshots, never credentials or invitations.
   if(result.messages && raw.length>512 && /(?:^|,)\s*gzip\s*(?:,|$)/i.test(req.headers['accept-encoding']||'')){
    gzip(raw,{level:3},(err,compressed)=>{
     if(res.destroyed)return
     if(err||compressed.length>=Buffer.byteLength(raw))return res.end(raw)
     res.setHeader('Content-Encoding','gzip')
     res.end(compressed)
    })
   }else res.end(raw)
  }catch(e){res.statusCode=e.status||400;res.end(JSON.stringify({error:e.status?e.message:'请求失败'}))}
 }))
}
// Every deployment must pass real TLS requests against an isolated, ephemeral room
// before opening the device port. Test identities never enter the live database.
async function check(){
 const probe=crypto.randomBytes(128)
 const fixture={code:58,sha256:hash('apk'),size:123,wire:probe.length,digest:hash(probe),body:probe.toString('base64')}
 const db=database(':memory:'),listener=service(db,fixture)
 await new Promise((ok,bad)=>listener.once('error',bad).listen(0,'127.0.0.1',ok))
 function call(token,data,status=200){
  return new Promise((resolve,reject)=>{
   const req=https.request({host:'127.0.0.1',port:listener.address().port,ca:tls.cert,agent:false,
    checkServerIdentity:(_,cert)=>{if(!cert.raw.equals(new crypto.X509Certificate(tls.cert).raw))return Error('TLS mismatch')},
    path:'/sync',method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'}},res=>{
     let raw='';res.on('data',b=>raw+=b);res.on('end',()=>{
      if(res.statusCode!==status)return reject(Error('test status '+res.statusCode+' for '+data.action))
      try{resolve(JSON.parse(raw))}catch(e){reject(e)}
     })
    })
   req.on('error',reject);req.end(JSON.stringify({room:'group',action:'read',...data}))
  })
 }
 try{
  const admin=(await call('',{action:'pair',code:issue(db,true),name:'Owner'})).token
  function download(path,token,status){
   return new Promise((resolve,reject)=>{
    https.get({host:'127.0.0.1',port:listener.address().port,ca:tls.cert,agent:false,path,
     checkServerIdentity:(_,cert)=>{if(!cert.raw.equals(new crypto.X509Certificate(tls.cert).raw))return Error('TLS mismatch')},
     headers:{Authorization:'Bearer '+token}},res=>{
      const chunks=[];res.on('data',chunk=>chunks.push(chunk))
      res.on('end',()=>res.statusCode===status?resolve(Buffer.concat(chunks)):reject(Error('Unexpected update status')))
    }).on('error',reject)
   })
  }
  const version=JSON.parse(await download('/lab/version','',200))
  assert.equal(version.code,58);assert(!('body' in version))
  const updatePath='/lab/update/'+version.sha256
  await download(updatePath,'x'.repeat(64),401)
  await download(updatePath+'x',admin,404)
  assert.deepEqual(await download(updatePath,admin,200),probe)
  async function member(name){
   const {code}=await call(admin,{action:'invite'})
   const d={action:'pair',code,name}
   const u=await call('',d)
   await call('',d,403)
   return u.token
  }
  const b=await member('B'),c=await member('C')
  await call(b,{room:'admin',id:1},403)
  await call(c,{action:'invite'},403)
  await call('invalid',{},401)
  const connect=token=>new Promise((resolve,reject)=>{
   const s=new WebSocket('wss://127.0.0.1:'+listener.address().port+'/events',{
    ca:tls.cert,checkServerIdentity:(_,cert)=>{if(!cert.raw.equals(new crypto.X509Certificate(tls.cert).raw))return Error('TLS mismatch')},
    headers:{Authorization:'Bearer '+token},handshakeTimeout:3000})
   s.on('error',reject)
   s.events=[]
   s.on('message',raw=>{const e=JSON.parse(raw);s.events.push(e);if(e.type==='ready')resolve(s)})
  })
  await assert.rejects(connect('invalid'),/401/)
  const [wa,wb,wc]=await Promise.all([admin,b,c].map(connect))
  await Promise.all([admin,b,c].map((t,i)=>call(t,{action:'send',text:'hello'+i,id:1})))
  for(const t of [admin,b,c])assert.equal(new Set((await call(t,{})).messages.map(m=>m.id)).size,3)
  await call(b,{room:'dm',peer:3,action:'send',text:'private'})
  assert.equal((await call(c,{room:'dm',peer:2})).messages[0].text,'private')
  assert.equal((await call(admin,{room:'dm',peer:2})).messages.length,0)
  assert.equal((await call(admin,{})).messages.length,3)
  await new Promise(r=>setTimeout(r,40))
  assert.equal(wa.events.filter(e=>e.msg).length,2)
  assert.equal(wc.events.filter(e=>e.msg?.text==='private').length,1)
  wc.terminate()
  const again=await connect(c)
  assert.equal((await call(c,{room:'dm',peer:2})).messages[0].text,'private')
  again.terminate();wa.terminate();wb.terminate()
  console.log('PASS WSS authentication, delivery, isolation and reconnect')
  const {seq}=(await call(c,{})).messages.find(m=>m.id===2)
  await call(c,{action:'report',seq})
  assert.equal((await call(admin,{room:'admin'})).messages.length,1)
  await call(admin,{action:'mute',room:'admin',seq})
  assert((await call(b,{action:'send',text:'x'})).error)
  db.exec('UPDATE users SET used=3600000 WHERE id=3')
  for(const room of ['dm','group'])assert((await call(c,{room,peer:2,action:'send',text:'x'})).error)
  await call(b,{action:'logout'})
  await call(b,{},401)
  await download(updatePath,b,401)
  console.log('PASS lab update metadata, auth, digest path, bytes, logout')
 }finally{listener.shutdown();listener.close();db.close()}
}
// During a pre-stage the preceding release remains available throughout.
const preload=require('./large.json').prestage===true
let cached=false
async function cacheRelease(){
 for(let i=0;i<4;i++){
  try{await large.prepare();cached=true;return}
  catch{await new Promise(r=>setTimeout(r,5000*(i+1)))}
 }
}
if(preload)cacheRelease()
Promise.all([check(),preload?null:large.prepare()]).then(()=>{
 console.log('PASS 3 TLS clients: enrollment, replay, concurrent group, private isolation, moderation, quota, logout')
 const db=database('db/devices.sqlite')
 const live=service(db).listen(18443,'0.0.0.0')
 live.operations.start()
 process.once("SIGTERM",()=>{live.shutdown();live.close(()=>{db.close();process.exit(0)})})
})

