'use strict'
const {DatabaseSync}=require('node:sqlite'),fs=require('node:fs'),c=require('node:crypto'),https=require('node:https'),net=require('node:net')
process.umask(0o077)
const cfg=process.env.NT_CFG||'./'
const ip=fs.readFileSync(cfg+'ip','utf8').trim()
if(!net.isIPv4(ip))throw Error('IPv4')
const gateDigest=fs.readFileSync(cfg+'gate.sha256','utf8').trim()
if(!/^[a-f0-9]{64}$/.test(gateDigest))throw Error('Missing deployment access configuration')
const gateBytes=Buffer.from(gateDigest,'hex')
function gateOk(header){
 return typeof header==='string'&&/^[a-f0-9]{64}$/.test(header)&&c.timingSafeEqual(c.createHash('sha256').update(header).digest(),gateBytes)
}

const cert=fs.readFileSync(cfg+'cert'),key=fs.readFileSync(cfg+'key')
const pin=new c.X509Certificate(cert).fingerprint256.replaceAll(':','').toLowerCase()
const random=()=>c.randomBytes(16).toString('hex'),hash=v=>c.createHash('sha256').update(v).digest('hex')
const db=new DatabaseSync('nt9.db')
db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;
CREATE TABLE IF NOT EXISTS members(id INTEGER PRIMARY KEY,login TEXT UNIQUE,salt TEXT,pw BLOB,session TEXT,expires INTEGER,age INTEGER,visible INTEGER DEFAULT 1,face TEXT,gender TEXT,bio TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS chat(id INTEGER PRIMARY KEY,author INTEGER,body TEXT,ts INTEGER);
CREATE TABLE IF NOT EXISTS portraits(id INTEGER PRIMARY KEY,rev TEXT,jpeg TEXT);
CREATE TABLE IF NOT EXISTS blocks(id INTEGER PRIMARY KEY);
CREATE TABLE IF NOT EXISTS reports(id INTEGER PRIMARY KEY,author INTEGER,target INTEGER,ts INTEGER);
CREATE TABLE IF NOT EXISTS direct(id INTEGER PRIMARY KEY,sender INTEGER NOT NULL,recipient INTEGER NOT NULL,body TEXT NOT NULL,ts INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS direct_pair ON direct(sender,recipient,id);
CREATE TABLE IF NOT EXISTS peer_blocks(owner INTEGER,target INTEGER,PRIMARY KEY(owner,target));
CREATE TABLE IF NOT EXISTS read_marks(owner INTEGER,peer INTEGER,last INTEGER,PRIMARY KEY(owner,peer));
CREATE TABLE IF NOT EXISTS usage_day(uid INTEGER,day TEXT,ms INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(uid,day));
CREATE TABLE IF NOT EXISTS privileges(uid INTEGER PRIMARY KEY,until_ms INTEGER NOT NULL DEFAULT 0,suspended INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS moderation(id INTEGER PRIMARY KEY,author INTEGER,target INTEGER,reason TEXT,note TEXT,ts INTEGER,status TEXT NOT NULL DEFAULT 'pending');
CREATE TABLE IF NOT EXISTS migration093(done INTEGER PRIMARY KEY);
CREATE TABLE IF NOT EXISTS invites094(slot INTEGER PRIMARY KEY,digest TEXT NOT NULL UNIQUE,expires INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS member_session ON members(session);
`)
const run=(s,...a)=>db.prepare(s).run(...a),get=(s,...a)=>db.prepare(s).get(...a),all=(s,...a)=>db.prepare(s).all(...a)
if(!get('SELECT done FROM migration093 WHERE done=1')){
 db.exec(`BEGIN IMMEDIATE;
 INSERT INTO direct(id,sender,recipient,body,ts) SELECT id,author,3-author,body,ts FROM chat WHERE author IN (1,2);
 INSERT OR IGNORE INTO peer_blocks SELECT id,3-id FROM blocks WHERE id IN (1,2);
 INSERT INTO moderation(author,target,reason,note,ts) SELECT author,target,'其他','旧版举报',ts FROM reports;
 INSERT INTO migration093 VALUES(1);COMMIT;`)
}
const pos=new Map(),seen=new Map(),last=new Map(),ticks=new Map()
const reqIP=new Map(),reqGlobal=new Map(),reqMember=new Map(),authIP=new Map(),authName=new Map(),authGlobal=new Map()
const windows=[reqIP,reqGlobal,reqMember,authIP,authName,authGlobal]
function take(map,key,limit,period){
 const now=Date.now();let w=map.get(key)
 if(!w||w.end<=now){
  if(map.size>=2048&&!map.has(key))return false
  w={n:0,end:now+period};map.set(key,w)
 }
 if(w.n>=limit)return false
 w.n++;return true
}

const faces=['🌸','🧢','🎧','🐱','🌻','🏀'], reasons=['骚扰','诈骗','不当内容','冒充他人','其他']
const code=n=>'NT9:'+ip+':'+pin+':'+n
fs.writeFileSync('address',code('0'.repeat(32))+'\n')
const member=id=>get('SELECT * FROM members WHERE id=?',id)
const suspended=id=>!!get('SELECT suspended FROM privileges WHERE uid=?',id)?.suspended
const blocked=(a,b)=>!!get('SELECT 1 FROM peer_blocks WHERE (owner=? AND target=?) OR (owner=? AND target=?)',a,b,b,a)
function clean(){
 const now=Date.now()
 for(const [id,p] of pos)if(p.until<=now)pos.delete(id)
 for(const map of windows)for(const [k,w] of map)if(w.end<=now)map.delete(k)
}
setInterval(clean,10000).unref()
function publicInfo(m,x){
 const pic=get('SELECT * FROM portraits WHERE id=?',m.id)
 return {id:m.id,rev:pic?.rev,jpeg:pic&&!(Array.isArray(x.known)&&x.known.includes(m.id+':'+pic.rev))?pic.jpeg:undefined,name:m.login,age:m.visible?m.age:null,face:m.face,gender:m.gender,bio:m.bio}}
function distance(a,b){
 if(!a||!b)return null
 const d=Math.PI/180
 const km=12742*Math.asin(Math.min(1,Math.sqrt(Math.sin((a[0]-b[0])*d/2)**2+Math.cos(a[0]*d)*Math.cos(b[0]*d)*Math.sin((a[1]-b[1])*d/2)**2)))
 return [2,5,10,15,20].find(n=>km<=n)||null
}
const dateKey=n=>new Date(n+8*3600000).toISOString().slice(0,10)
function quota(id,now,active){
 const day=dateKey(now),prior=ticks.get(id)
 if(prior&&now-prior<=10000&&now>=prior){
  const midnight=Math.floor((now+8*3600000)/86400000)*86400000-8*3600000
  const delta=now-Math.max(prior,midnight)
  if(delta>0)run('INSERT INTO usage_day(uid,day,ms) VALUES(?,?,?) ON CONFLICT(uid,day) DO UPDATE SET ms=MIN(3600000,ms+excluded.ms)',id,day,delta)
 }
 if(active)ticks.set(id,now);else ticks.delete(id)
 const ms=get('SELECT ms FROM usage_day WHERE uid=? AND day=?',id,day)?.ms||0
 const until=get('SELECT until_ms FROM privileges WHERE uid=?',id)?.until_ms||0
 return {day,left:Math.ceil((3600000-ms)/1000),vip:until>now,until}
}
function handle(x,token,addr){
 const now=Date.now(),op=x.op
 if(!x||typeof x!=='object'||x.version!==11)return 426
 if(op==='register'||op==='login'){
  if(!take(authGlobal,'all',40,60000)||!take(authIP,addr,8,60000))return 429
  if(typeof x.name!=='string'||!/^([\p{L}\p{N}_]){2,14}$/u.test(x.name)||typeof x.pass!=='string'||x.pass.length<8||x.pass.length>80)return 400
  let m=get('SELECT * FROM members WHERE login=?',x.name)
  if(op==='register'){
   if(x.pass.length<10||!/[A-Za-z]/.test(x.pass)||!/[0-9]/.test(x.pass)||!Number.isInteger(x.age)||x.age<18||x.age>110||!faces.includes(x.face)||!['♂','♀',''].includes(x.gender)||x.agree!==true)return 400
   if(typeof x.invite!=='string'||!/^\d{10}$/.test(x.invite))return 410
   db.exec('BEGIN IMMEDIATE')
   try{
    const row=get('SELECT slot FROM invites094 WHERE digest=? AND expires>?',hash('invite094:'+x.invite),now)
    if(!row||member(row.slot)){db.exec('ROLLBACK');return 410}
    if(m){db.exec('ROLLBACK');return 409}
    const id=row.slot,salt=random()
    run('INSERT INTO members(id,login,salt,pw,age,visible,face,gender) VALUES(?,?,?,?,?,?,?,?)',id,x.name,salt,c.scryptSync(x.pass,salt,32),x.age,x.visible===false?0:1,x.face,x.gender)
    run('DELETE FROM invites094 WHERE slot=?',id)
    db.exec('COMMIT');m={id}
   }catch(e){db.exec('ROLLBACK');throw e}
  }else{
   if(!take(authName,hash(x.name),6,300000))return 429
   const test=c.scryptSync(x.pass,m?.salt||random(),32)
   if(!m||!c.timingSafeEqual(test,m.pw))return 401
   if(suspended(m.id))return 423
  }
  const session=random()
  quota(m.id,now,false);pos.delete(m.id);seen.delete(m.id)
  run('UPDATE members SET session=?,expires=? WHERE id=?',hash(session),now+7*86400000,m.id)
  return {session}
 }
 const m=get('SELECT * FROM members WHERE session=? AND expires>?',hash(token),now)
 if(!m)return 401
 const id=m.id
 if(!take(reqMember,id,90,60000))return 429
 if(suspended(id)){pos.delete(id);seen.delete(id);ticks.delete(id);return 423}
 if(!['logout','pause','sync','profile','hide','loc','block','unblock','report','send'].includes(op))return 400
 const q=quota(id,now,op!=='logout'&&op!=='pause')
 if(op==='logout'){run('UPDATE members SET session=NULL WHERE id=?',id);pos.delete(id);seen.delete(id);return {ok:true}}
 if(op==='pause'){seen.delete(id);return {ok:true}}
 if(op==='profile'){
  if(!faces.includes(x.face)||typeof x.bio!=='string'||x.bio.length>36)return 400
  if(x.photo==='')run('DELETE FROM portraits WHERE id=?',id)
  else if(x.photo!==undefined){
   if(typeof x.photo!=='string'||x.photo.length>32000||!/^[/]9j[/][a-zA-Z0-9+/]+=*$/.test(x.photo))return 400
   const jpg=Buffer.from(x.photo,'base64')
   if(jpg.length<100||jpg.readUInt16BE(jpg.length-2)!==0xffd9||jpg.toString('base64')!==x.photo)return 400
   run('INSERT OR REPLACE INTO portraits VALUES(?,?,?)',id,hash(x.photo),x.photo)
  }
  run('UPDATE members SET visible=?,face=?,bio=? WHERE id=?',x.visible?1:0,x.face,x.bio,id)
 }
 if(op==='hide')pos.delete(id)
 if(op==='loc'){
  if(!Array.isArray(x.cell)||x.cell.length!==2||!x.cell.every(Number.isInteger)||Math.abs(x.cell[0])>9000||Math.abs(x.cell[1])>18000)return 400
  pos.set(id,{shareArea:x.shareArea===true,xy:x.cell.map(n=>n/100),until:now+15*60000})
 }
 const target=Number.isInteger(x.target)&&x.target!==id?member(x.target):null
 if(['block','unblock','report','send'].includes(op)&&!target)return 400
 if(op==='block')run('INSERT OR IGNORE INTO peer_blocks VALUES(?,?)',id,target.id)
 if(op==='unblock')run('DELETE FROM peer_blocks WHERE owner=? AND target=?',id,target.id)
 if(op==='report'){
  if(!reasons.includes(x.reason)||typeof x.note!=='string'||x.note.length>200)return 400
  if(get('SELECT id FROM moderation WHERE author=? AND target=? AND ts>?',id,target.id,now-60000))return 429
  run('INSERT INTO moderation(author,target,reason,note,ts) VALUES(?,?,?,?,?)',id,target.id,x.reason,x.note,now)
 }
 if(op==='send'){
  if(suspended(target.id)||blocked(id,target.id))return 403
  if(!q.vip&&q.left<=0)return 402
  if(typeof x.text!=='string'||!x.text.trim()||x.text.length>500)return 400
  if(now-(last.get(id)||0)<400)return 429
  run('INSERT INTO direct(sender,recipient,body,ts) VALUES(?,?,?,?)',id,target.id,x.text.trim(),now);last.set(id,now)
 }
 seen.set(id,now);clean()
 const me=member(id),mine=pos.get(id)
 const peers=all('SELECT * FROM members WHERE id<>? ORDER BY id',id).filter(p=>!suspended(p.id)&&!blocked(id,p.id)).map(p=>{
  const theirs=pos.get(p.id),range=distance(mine?.xy,theirs?.xy)
  const area=range&&mine?.shareArea&&theirs?.shareArea&&x.areas===true?theirs.xy:undefined
  const recent=get('SELECT id,body,ts,sender FROM direct WHERE (sender=? AND recipient=?) OR (sender=? AND recipient=?) ORDER BY id DESC LIMIT 1',id,p.id,p.id,id)
  if(x.read===p.id&&x.target===p.id&&recent)run('INSERT INTO read_marks VALUES(?,?,?) ON CONFLICT(owner,peer) DO UPDATE SET last=MAX(last,excluded.last)',id,p.id,recent.id)
  const read=get('SELECT last FROM read_marks WHERE owner=? AND peer=?',id,p.id)?.last||0
  const unread=get('SELECT COUNT(*) AS n FROM direct WHERE sender=? AND recipient=? AND id>?',p.id,id,read).n
  return {...publicInfo(p,x),online:now-seen.get(p.id)<12000,range,area,recent,unread}
 })
 const selected=peers.find(p=>p.id===x.target)
 const ownedBlocks=all('SELECT target FROM peer_blocks WHERE owner=?',id).map(b=>({id:b.target,name:member(b.target)?.login||'已注销用户'}))
 const messages=selected?all('SELECT id,sender=? AS mine,body,ts FROM direct WHERE (sender=? AND recipient=?) OR (sender=? AND recipient=?) ORDER BY id DESC LIMIT 60',id,id,selected.id,selected.id,id).reverse():[]
 const latestIncoming=peers.reduce((v,p)=>Math.max(v,get('SELECT MAX(id) AS n FROM direct WHERE sender=? AND recipient=?',p.id,id)?.n||0),0)
 return {version:11,radius:20,areaSupport:true,photoSupport:true,me:{...publicInfo(me,x),age:me.age,visible:!!me.visible},peers,ownedBlocks,selected:selected?.id||null,messages,latestIncoming,quota:q,cell:mine?.xy,minutes:Math.ceil(((mine?.until||now)-now)/60000)}
}
const server=https.createServer({cert,key,minVersion:'TLSv1.2',handshakeTimeout:6000,requestTimeout:10000,headersTimeout:7000,connectionsCheckingInterval:1000,maxHeaderSize:8192,keepAliveTimeout:3000},async(q,r)=>{
 const done=(s,x={})=>{if(!r.destroyed&&!r.writableEnded)r.writeHead(s,{'Content-Type':'application/json','Cache-Control':'no-store','Connection':'close'}).end(JSON.stringify(x))}
 try{
  const addr=q.socket.remoteAddress||'unknown'
  if(q.method!=='POST'||q.url!=='/v9'||!gateOk(q.headers['x-neartalk-test-key']))return done(403)
  if(!take(reqGlobal,'all',1800,60000)||!take(reqIP,addr,900,60000))return done(429)
  const token=/^Bearer ([a-f0-9]{32})$/.exec(q.headers.authorization||'')?.[1]
  if(!token)return done(401)
  if(q.headers['content-type']!=='application/json')return done(400)
  const length=Number(q.headers['content-length'])
  if(!Number.isSafeInteger(length)||length<1||length>40000)return done(413)
  const chunks=[];let size=0
  const timeout=setTimeout(()=>q.destroy(),8000)
  try{
   for await(const part of q){size+=part.length;if(size>40000){q.destroy();return}chunks.push(part)}
  }finally{clearTimeout(timeout)}
  if(size!==length)return done(400)
  const x=JSON.parse(Buffer.concat(chunks).toString('utf8'))
  if(!x||typeof x!=='object'||Array.isArray(x))return done(400)
  const v=handle(x,token,addr)
  return typeof v==='number'?done(v):done(200,v)
 }catch(e){return done(400)}
})
server.maxConnections=60
server.maxRequestsPerSocket=20
server.setTimeout(12000,s=>s.destroy())
server.listen(Number(process.env.NT_PORT||8443),process.env.NT_BIND||'0.0.0.0')
