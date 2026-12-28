'use strict'
const {memberLimit}=require('./limits.cjs')
const os=require('node:os'),fs=require('node:fs'),crypto=require('node:crypto'),http=require('node:http')
const {performance}=require('node:perf_hooks')
const inspection=require('./inspection.cjs')
function memory(){
 const total=os.totalmem()
 // Linux file caches can be reclaimed under pressure.
 try{
  const k=/^MemAvailable:\s+(\d+) kB/m.exec(fs.readFileSync('/proc/meminfo','utf8'))
  if(k&&Number(k[1])*1024<=total)return percent(total-Number(k[1])*1024,total)
 }catch{}
 return percent(total-os.freemem(),total)
}
const {ONLINE_MS}=require('./nearby.cjs')
const DAY=86400000,day=t=>new Date(t+28800000).toISOString().slice(0,10)
const percent=(a,b)=>b?Math.round(1000*a/b)/10:null
const meta=require('./large.json')
const token=()=>crypto.randomBytes(32).toString('hex')
const digest=x=>crypto.createHash('sha256').update(x).digest('hex')
const version=({88:'0.9.56',92:'0.9.60',93:'0.9.61'})[meta.code]||('版本码 '+meta.code)
function cpu(){
 let idle=0,total=0
 for(const {times} of os.cpus()){idle+=times.idle;total+=Object.values(times).reduce((a,b)=>a+b,0)}
 return {idle,total}
}
function create(db,core,sockets,issue){
 const drafts=require("./merchant-drafts.cjs")(db)
 const all=(q,...args)=>db.prepare(q).all(...args)
 const one=(q,...args)=>db.prepare(q).get(...args)
 const run=(q,...args)=>db.prepare(q).run(...args)
 let previous=cpu(),cpuLoad=null,elu=performance.eventLoopUtilization(),loopLoad=null,minute=0
 const buckets=new Map(),vouchers=new Map(),sessions=new Map()
 let maintenanceError=false
 function maintain(now){
  if(now-minute<60000)return
  minute=now
  require('./retention.cjs').maintainContent(db,now)
  run('DELETE FROM group_cases WHERE closed IS NOT NULL AND closed<?',now-30*DAY)
  run('DELETE FROM activity WHERE day<?',day(now-90*DAY))
  run('DELETE FROM passes WHERE expires<?',now-30*DAY)
  core.security.maintain(now)
  require('./retention.cjs').trend(db,inspection.capacity(one).storage,now)
  maintenanceError=false
  for(const m of [vouchers,sessions])for(const [k,v] of m)if(v.until<=now)m.delete(k)
 }
 const network=require('./bandwidth.cjs').create()
 const monitor=inspection.create(db)
 function inspect(now){
  monitor.inspect(now,()=>({mem:memory(),disk:diskUsage()?.pct,...inspection.capacity(one)}))
 }
 inspect(Date.now())
 function sample(){
  network.sample()
  const next=cpu(),delta=performance.eventLoopUtilization(elu)
  if(next.total>previous.total)cpuLoad=percent(next.total-previous.total-next.idle+previous.idle,next.total-previous.total)
  previous=next;elu=performance.eventLoopUtilization();loopLoad=Math.round(delta.utilization*1000)/10
  monitor.observe(cpuLoad,loopLoad,network.latest())
  const now=Date.now()
  if(now-minute>=60000){
   try{maintain(now)}catch{minute=0;maintenanceError=true}
   inspect(now)
  }
 }
 const timer=setInterval(sample,5000);timer.unref()
 function track(req,res){
  if(req.url==='/health')return
  const start=performance.now()
  res.once('close',()=>{
   const k=Math.floor(Date.now()/60000)
   for(const t of buckets.keys())if(t<=k-60)buckets.delete(t)
   if(!buckets.has(k))buckets.set(k,{requests:0,failed:0,limited:0,client:0,ms:0,downloads:0,bytes:0})
   const b=buckets.get(k),code=res.statusCode
   b.requests++;b.ms+=performance.now()-start
   if(!res.writableFinished||code>=500){b.failed++;monitor.failure()}
   else if(code>=400){b.client++;if(code===429)b.limited++}
   else if(req.url.startsWith('/lab/v2/update/')){b.downloads++;b.bytes+=Number(res.getHeader('Content-Length'))||0}
  })
 }
 function diskUsage(){
  let disk=null
  try{const f=fs.statfsSync('db');disk={total:f.blocks*f.bsize,free:f.bavail*f.bsize,pct:percent(f.blocks-f.bavail,f.blocks)}}catch{}
  return disk
 }
 function system(now){
  const disk=diskUsage()
  const traffic={requests:0,failed:0,limited:0,client:0,ms:0,downloads:0,bytes:0}
  for(const [k,b] of buckets)if(k>Math.floor(now/60000)-60)for(const key in traffic)traffic[key]+=b[key]
  traffic.ms=traffic.requests?Math.round(traffic.ms/traffic.requests):null
  return {bandwidth:network.snapshot(),cpu:cpuLoad,loop:loopLoad,cores:os.cpus().length,load:os.loadavg()[0].toFixed(2),
   ram:os.totalmem(),mem:memory(),rss:process.memoryUsage().rss,
   disk,uptime:Math.floor(process.uptime()),hostUptime:Math.floor(os.uptime()),node:process.version,traffic,
   db:one('PRAGMA page_count').page_count*one('PRAGMA page_size').page_size,
   wal:(()=>{try{return fs.statSync(process.env.NT105_LOCAL==='synthetic'?'db/devices.sqlite-wal':'db/devices105.sqlite-wal').size}catch{return 0}})()}
 }
 function snapshot(){
  const now=Date.now(),today=day(now),start=one('SELECT ts FROM telemetry_start').ts
  const members=all(`SELECT m.id,COALESCE(NULLIF(m.nickname,''),m.login) name,m.pw IS NOT NULL bound,p.until_ms expiry,p.suspended,
  COALESCE(u.ms,0) used,j.ts joined, (SELECT build FROM activity a WHERE a.uid=m.id ORDER BY day DESC LIMIT 1) build
  FROM members m LEFT JOIN privileges p ON m.id=p.uid LEFT JOIN joins j ON m.id=j.uid LEFT JOIN usage_day u ON u.uid=m.id AND u.day=? ORDER BY m.id`,today)
  for(const m of members){
   m.online=!m.suspended&&now-core.seen.get(m.id)<ONLINE_MS
   m.connected=sockets.has(m.id);m.vip=m.expiry>now
  }
  const users=members.filter(m=>m.id!==1)
  const series=Array.from({length:30},(_,i)=>{
   const d=day(now-(29-i)*DAY)
   if(d<day(start))return {day:d}
   const counts=one(`SELECT (SELECT count(*) FROM activity WHERE day=? AND uid<>1) active,
    (SELECT count(*) FROM joins WHERE uid<>1 AND date(ts/1000,'unixepoch','+8 hours')=?) joined,
    (SELECT count(*) FROM social_posts WHERE author<>1 AND date(ts/1000,'unixepoch','+8 hours')=?) posts,
    (SELECT count(*) FROM social_comments WHERE author<>1 AND date(ts/1000,'unixepoch','+8 hours')=?) comments`,d,d,d,d)
   const t=one('SELECT * FROM traffic_day WHERE day=?',d)||{dm:0,rose:0,lilac:0}
   return {...counts,...t,day:d,messages:t.dm+t.rose+t.lilac}
  })
  function retention(n){
   // Only fully observed cohorts with a complete return day.
   const r=one(`SELECT COUNT(*) base,COUNT(a.uid) returned FROM joins j LEFT JOIN activity a ON j.uid=a.uid AND a.day=date(j.ts/1000,'unixepoch','+8 hours','+'||?||' days') WHERE j.uid<>1 AND j.ts>=? AND j.ts<?`,n,now-30*DAY,Math.floor((now+28800000)/DAY)*DAY-28800000-n*DAY)
   return {...r,rate:percent(r.returned,r.base)}
  }
  const groups=[0,-1].map((peer,i)=>{
   const row=one('SELECT COUNT(*) messages,COUNT(DISTINCT id) senders,MAX(time) last FROM msgs WHERE (peer=? OR (?=0 AND peer < -1)) AND time>? AND id<>1',peer,peer,now-DAY)
   const active=users.filter(m=>m.online&&(core.roomPresence.get(m.id)?.peer===peer||peer===0&&core.roomPresence.get(m.id)?.peer< -1)&&now-core.roomPresence.get(m.id).at<=15000)
   return {...row,online:active.length,name:i?'历史群聊':'附近热聊',
    pending:one('SELECT COUNT(*) n FROM group_cases WHERE (peer=? OR (?=0 AND peer < -1)) AND closed IS NULL',peer,peer).n}
  })
  const cases=all(`SELECT 'group' kind,seq id,peer,target,opened ts,'群消息' reason FROM group_cases WHERE closed IS NULL
    UNION ALL SELECT 'social',id,0,target,ts,CASE kind WHEN 'post' THEN '动态 · ' ELSE '评论 · ' END||reason FROM social_reports WHERE status='pending'
    UNION ALL SELECT 'member',id,0,target,ts,reason FROM moderation WHERE status='pending'
    UNION ALL SELECT 'exit',uid,0,uid,opened,CASE WHEN status='pending' THEN '注销申请' ELSE '注销核验中' END FROM exit_requests WHERE status IN ('pending','review') ORDER BY ts`)
  const {storage,users:slots,posts}=inspection.capacity(one)
  require('./retention.cjs').trend(db,storage,now)
  const check=monitor.report(now)
  const content=one(`SELECT ? posts,(SELECT count(*) FROM social_comments WHERE hidden=0) comments,(SELECT count(*) FROM social_likes) likes,(SELECT count(*) FROM follows) follows,(SELECT count(*) FROM peer_blocks) blocks`,posts)
  const stats=system(now),alerts=[]
  if(core.security.failed())alerts.push('安全日志写入失败，请核查存储')
  if(one("SELECT COUNT(*) n FROM security106 WHERE ts>? AND status IN (401,403,423,429)",now-600000).n>=10)alerts.push('近 10 分钟认证或访问拒绝已达 10 次')
  if(maintenanceError)alerts.push('定时清理失败，检查数据库和存储空间')
  for(const item of storage)if(item.used>=item.cap*.9)alerts.push(item.name+'已达 90%，请尽快处理')
  if(!check.ok)alerts.push('自动巡检中断，请检查服务及存储')
  if(check.active.length)alerts.push('最近一次巡检 · '+check.active.join('、'))
  const recent=check.history.filter(r=>r.last>now-DAY&&!check.active.includes(r.label))
  if(recent.length)alerts.push('过去 24 小时曾触发 · '+recent.map(r=>r.label).join('、'))
  if(stats.traffic.failed)alerts.push('近一小时出现 '+stats.traffic.failed+' 次服务错误或中断')
  if(cases.some(c=>c.ts<now-DAY))alerts.push('有待办已超过 24 小时')
  // Per-account observation, never a claim that every installation migrated.
  const rotation={dual:0,legacy:0,unknown:0}
  for(const m of members){
   if(m.suspended)continue
   rotation[m.build===92||m.build===93?'dual':m.build>0&&m.build<92?'legacy':'unknown']++
  }
  const updated=users.filter(m=>m.build===meta.code).length
  return {images:all("SELECT id,kind,ts FROM review_jobs WHERE status='pending' AND kind IN ('avatar','post') ORDER BY id LIMIT 30"),merchantDrafts:drafts.list(),now,start,version,meta:{code:meta.code,notes:meta.notes,size:meta.size,updated,rotation,prestage:!!meta.prestage},
   members,groups,series,content,storage,slots,memberLimit,check,stats,alerts,cases,retention:[retention(1),retention(7)],
   passes:all('SELECT id,issued,expires,used,revoked FROM passes ORDER BY id DESC LIMIT 40'),
   events:all('SELECT ts,op,target,ref FROM events40 ORDER BY rowid DESC LIMIT 60')}
 }
 function action(x,web=false){
  const now=Date.now(),{action:op,kind,id}=x
  const audit=(op,t=0,ref=0)=>run('INSERT INTO events40 VALUES(?,1,?,?,?)',now,op,t,ref)
  if(web&&!['snapshot','bandwidth','details','resolve','remove','imageView','imageAllow','imageReject'].includes(op))return 403
  if(['imageView','imageAllow','imageReject'].includes(op)){
   if(!Number.isSafeInteger(id)||id<1)return 400
   const item=one("SELECT owner,body,jpeg,kind FROM review_jobs WHERE id=? AND kind IN ('avatar','post') AND status='pending' AND ts>=?",id,now-7*DAY)
   if(!item)return 409
   audit(op,item.owner,id)
   if(op==='imageView')return {body:item.body,media:Buffer.from(item.jpeg).toString('base64')}
   if(op==='imageAllow'&&item.kind==='post'&&one("SELECT count(*) n FROM social_posts WHERE author=? AND ts>=?",item.owner,now-(now+28800000)%DAY).n>=10)return 429
   try{return core.review.decide(id,op==='imageAllow',now)}catch{return 409}
  }
  if(op==='saveMerchant'||op==='archiveMerchant')return drafts.change(x,audit)
  if(op==='snapshot')return snapshot()
  if(op==='bandwidth')return network.snapshot()
  if(op==='pair'&&!web){
   const code=crypto.randomBytes(9).toString('hex').toUpperCase()
   vouchers.clear();vouchers.set(digest(code),{until:now+120000,owner:one('SELECT session FROM users WHERE id=1').session})
   audit('pair');return {code}
  }
  if(op==='invite'){
   const code=issue(db,false);audit(op);return {code}
  }
  if(!Number.isSafeInteger(id)||id<1)return 400
  if(op==='revoke'){
   const row=one('SELECT * FROM passes WHERE id=? AND revoked IS NULL AND used IS NULL AND expires>?',id,now)
   if(!row||!run('DELETE FROM invites WHERE digest=?',row.digest).changes)return 409
   run('UPDATE passes SET revoked=? WHERE id=?',now,id);audit(op,0,id);return {ok:true}
  }
  if(op==='details'){
   let d
   if(kind==='group')d=one("SELECT g.target,g.excerpt body,m.jpeg media,CASE WHEN m.jpeg IS NOT NULL THEN 'image' END kind FROM group_cases g LEFT JOIN room_media m ON m.seq=g.seq AND m.ts>? WHERE g.seq=? AND g.closed IS NULL",now-DAY,id)
   if(kind==='member')d=one("SELECT m.target,m.note,e.mid,e.kind,e.body,e.media FROM moderation m LEFT JOIN case_media e ON e.case_id=m.id WHERE m.id=? AND m.status='pending'",id)
   if(kind==='social')d=one(`SELECT s.target,s.note,CASE WHEN s.kind='post' THEN p.body ELSE c.body END body,sm.jpeg media,'image' kind FROM social_reports s LEFT JOIN social_posts p ON s.kind='post' AND p.id=s.content_id LEFT JOIN social_media sm ON sm.post=p.id LEFT JOIN social_comments c ON s.kind='comment' AND c.id=s.content_id WHERE s.id=? AND s.status='pending'`,id)
   if(!d)return 404
   audit('details',d.target,id)
   if(kind==='member'&&id>one('SELECT caseCeiling FROM nt105_origin WHERE version=105').caseCeiling)d=require('./evidence.cjs').open(id,d)
   if(d.media)d.media=Buffer.from(d.media).toString('base64')
   return d
  }
  if((op==='approveExit'||op==='rejectExit')&&kind==='exit'){
   if(id===1||!Number.isSafeInteger(x.opened))return 400
   if(!run("UPDATE exit_requests SET status=?,updated=? WHERE uid=? AND opened=? AND status='review'",op==='approveExit'?'approved':'rejected',now,id,x.opened).changes)return 409
   audit(op,id);return {ok:true}
  }
  if(op==='review'&&kind==='exit'){
   if(!run("UPDATE exit_requests SET status='review',updated=? WHERE uid=? AND status='pending'",now,id).changes)return 409
   audit('review',id);return {ok:true}
  }
  if(op==='resolve'||op==='remove'){
   if(!['group','social','member'].includes(kind)||op==='remove'&&kind==='member')return 400
   const row=kind==='group'?one('SELECT peer,target FROM group_cases WHERE seq=? AND closed IS NULL',id):one("SELECT target FROM "+(kind==='social'?'social_reports':'moderation')+" WHERE id=? AND status='pending'",id)
   if(!row)return 409
   const command=kind==='group'?(op==='resolve'?'dismiss':'hide'):(op==='resolve'?'done':'remove')
   const r=core.admin(1,{command,uid:row.target,seq:id,reportId:id,social:kind==='social'},row.peer||0)
   return typeof r==='number'?r:{ok:true}
  }
  if(['mute','unmute','suspend','resume','vip','free'].includes(op)&&id!==1&&[1,2].includes(x.room)){
   const r=core.admin(1,{command:op,uid:id},x.room===2?-1:0)
   return typeof r==='number'?r:{ok:true}
  }
  return 400
 }
 let failures=0,reset=0
 function portal(req,res){
  let who=0,request={}
  res.once('finish',()=>{if(req.method==='POST')core.security.record('console',who,request,res.statusCode)})
  const headers={'Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src data:; media-src data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}
  function finish(status,value,type='application/json'){res.writeHead(status,{...headers,'Content-Type':type+'; charset=utf-8'});res.end(typeof value==='string'?value:JSON.stringify(value))}
  const host='127.0.0.1:'+req.socket.localPort
  if(req.headers.host!==host)return finish(403,{})
  if(req.method==='GET'&&req.url==='/')return finish(200,require('./console.html'),'text/html')
  if(req.method==='GET'&&req.url==='/console.js')return finish(200,require('./console.js.txt'),'text/javascript')
  if(req.method!=='POST'||req.url!=='/api'||req.headers.origin!=='http://'+host||req.headers['content-type']!=='application/json')return finish(403,{})
  let raw=''
  req.on('error',()=>res.destroy())
  req.on('data',chunk=>{raw+=chunk;if(raw.length>4096)req.destroy()})
  req.on('end',()=>{
   try{
    const x=JSON.parse(raw),now=Date.now()
    request=x||{}
    const valid=v=>v&&v.until>now&&v.owner&&one('SELECT 1 FROM users WHERE id=1 AND session=? AND expires>?',v.owner,now)&&core.eligible(1)&&!core.suspended(1)
    if(x.action==='login'){
     if(now>=reset){failures=0;reset=now+60000}
     if(++failures>6)return finish(429,{})
     const key=digest(String(x.code)),entry=vouchers.get(key)
     if(!valid(entry))return finish(401,{})
     who=1;vouchers.delete(key)
     const auth=token()
     sessions.clear();sessions.set(digest(auth),{owner:entry.owner,until:now+1800000})
     return finish(200,{auth})
    }
    const key=digest(req.headers.authorization||'')
    if(!valid(sessions.get(key)))return finish(401,{})
    who=1
    if(x.action==='logout'){sessions.delete(key);return finish(200,{ok:true})}
    const result=action(x,true)
    return typeof result==='number'?finish(result,{}):finish(200,result)
   }catch{if(!res.headersSent)finish(400,{})}
  })
 }
 let listener
 function start(port=18740){
  listener=http.createServer({requestTimeout:10000,headersTimeout:8000},portal)
  listener.on('error',()=>console.warn('Loopback admin unavailable'))
  return listener.listen(port,'127.0.0.1')
 }
 return {start,track,action,ready:monitor.ready,stop(){clearInterval(timer);listener?.close()}}
}
module.exports=create
