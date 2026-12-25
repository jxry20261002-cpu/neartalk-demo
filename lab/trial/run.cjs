'use strict'
const fs=require('node:fs'),os=require('node:os'),c=require('node:crypto'),cp=require('node:child_process')
const {promisify}=require('node:util'),wait=promisify(setTimeout),exec=promisify(cp.execFile)
const {counters,cg,round}=require('./counters.cjs')
const {deadline,proof}=require('./ticket.json')
const digest=x=>c.hash('sha256',x)
let phase='new',stop='',root,started,task,node,endTask,at,last,stage=0,hot=0,stress=0,timer,clean=false,dbStats,requests=0
const samples=[],children=[]
const limits=cg()
const state=()=>({phase,stop,clean,stage,samples:samples.length,cores:os.cpus().length,ram:os.totalmem(),
 cpuLimit:limits.cpuMax,memLimit:limits.memMax,requests,dbStats,ws:node?.sockets.size,stats:node?.stats})
function halt(reason){
 if(!stop)stop=reason
 void end()
}
function guard(){
 if(stop||Date.now()>deadline||Date.now()-started>1800000)throw Error('deadline')
}
function sample(){
 const now=counters(),dt=now.t-last.t
 if(dt<650)return
 const usage=cg()
 const tx=round((now.tx-last.tx)*8/dt/1000),rx=round((now.rx-last.rx)*8/dt/1000)
 const cpu=round(100*(1-(now.idle-last.idle)/(now.total-last.total)))
 const app=round((now.proc-last.proc)/(10*dt)),mem=usage.mem,free=now.free
 const meter=node&&require('./db.cjs').meter
 const point={stage,dt:Math.round(dt),tx,rx,cpu,app,mem,free,rss:now.rss,sql:meter?.count,ms:round(meter?.ms),ws:node?.sockets.size,queue:node?.p.waitingCount}
 samples.push(point)
 last=now
 hot=tx>=2.85?hot+1:0
 stress=tx>=2.55||cpu>=85||app>=150?stress+1:0
 if(tx==null||tx<0||cpu==null||dt>5000||!free)return halt('telemetry')
 if(free<350*1048576||mem>(os.totalmem()<4*1024**3?1150*1048576:limits.mem+850*1048576)||now.rss>850*1048576)return halt('memory')
 if(stress>=8||hot>=4||point.queue>100)return halt('resources')
 if(Date.now()-at>45000||Date.now()>deadline||samples.length>1660)return halt('timeout')
}
async function launch(bin,args){
 guard()
 const proc=cp.spawn(bin,args,{cwd:root,stdio:'ignore',env:{LANG:'C',PATH:'/usr/bin:/bin',HOME:root}})
 children.push(proc)
 proc.on('error',()=>halt('startup '+phase))
 proc.on('exit',()=>{if(!endTask)halt('process '+phase)})
}
async function ready(file){
 for(let k=0;k<120;k++){
  guard()
  if(fs.existsSync(root+'/'+file)){await wait(250);return}
  await wait(100)
 }
 throw Error('start timeout')
}
const packages=require('./packages.cjs')
let buf,offset=0,busy=false
async function receive(req,key){
 const size=Math.min(262144,packages.total-offset)
 if(!size||Number(req.headers['x-lab-offset'])!==offset||Number(req.headers['content-length'])!==size)throw Error('offset')
 if(!buf){
  started=at
  phase='preflight'
  last=counters()
  if(last.free<720*1048576)throw Error('memory')
  timer=setInterval(sample,1000)
  phase='dependencies'
  buf=Buffer.alloc(packages.total)
 }
 let count=0
 for await(const chunk of req){
  guard()
  if(endTask||count+chunk.length>size)throw Error('size')
  chunk.copy(buf,offset+count)
  count+=chunk.length
 }
 if(count!==size||endTask)throw Error('length')
 offset+=count
 if(offset===packages.total){
  const archives=packages.split(buf)
  buf=null
  task=init(key,archives)
  task.catch(e=>halt(phase+' '+String(e.code||e.message).replace(/[^a-z0-9 _-]/gi,'').slice(0,32)))
 }
 return {offset}
}
async function init(key,archives){
 phase='preflight'
 const f=fs.statfsSync('/tmp')
 last=counters()
 if(f.bavail*f.bsize<900*1048576||last.free<650*1048576||!Number.isFinite(last.tx)||
   limits.memMax&&limits.memMax<768*1048576||limits.cpuMax&&limits.cpuMax<1)throw Error('preflight')
 root=fs.mkdtempSync('/tmp/nt50-')
 phase='dependencies'
 await require('./deps.cjs')(root,guard,archives)
 guard()
 const bin=root+'/node_modules/@embedded-postgres/linux-x64/native/bin/'
 phase='initdb'
 await exec(bin+'initdb',['-D',root+'/pg','-U','nt_trial','--auth-local=trust','--auth-host=reject','--no-locale','-E','UTF8','--no-sync'],{cwd:root,env:{LANG:'C',HOME:root,PATH:'/usr/bin:/bin'},timeout:25000})
 phase='postgres'
 await launch(bin+'postgres',['-D',root+'/pg','-c','listen_addresses=','-k',root,'-c','unix_socket_permissions=0700','-c','shared_buffers=64MB','-c','work_mem=2MB','-c','max_connections=24','-c','jit=off','-c','max_wal_size=128MB'])
 await ready('.s.PGSQL.5432')
 phase='redis'
 await launch(root+'/redis-server',['--port','0','--unixsocket',root+'/redis.sock','--unixsocketperm','700','--save','','--appendonly','no','--maxmemory','64mb','--dir',root])
 await ready('redis.sock')
 guard()
 Object.assign(process.env,{NT_SCHEMA:'nt_trial50',PGHOST:root,PGDATABASE:'postgres',PGUSER:'nt_trial',PGPORT:'5432',NT_POOL:'8',NT_MEDIA:root+'/media',NT_REDIS_SOCKET:root+'/redis.sock'})
 phase='schema'
 const p=require('./db.cjs').pool()
 try{
  await p.query(require('node:zlib').brotliDecompressSync(require('./schema.br')).toString())
  await p.query('SET search_path=nt_trial50')
  await p.query('INSERT INTO nt_version VALUES(50)')
  const tokens=Array.from({length:1200},(_,i)=>digest(c.createHmac('sha256',key).update(String(i)).digest('hex')))
  await p.query(`INSERT INTO users(name,session,expires,zone)
   SELECT 'trial'||i,s,$2,1+((i-1)/500)::int FROM unnest($1::text[]) WITH ORDINALITY v(s,i)`,[tokens,deadline])
  await p.query("INSERT INTO members(id,login,nickname,face) SELECT id,name,name,'🌸' FROM users")
  await p.query('ANALYZE users;ANALYZE members')
 }finally{await p.end()}
 phase='service'
 node=await require('./server.cjs')()
 phase='ready'
}
async function shutdown(){
 buf=null
 clearInterval(timer)
 if(task)await task.catch(()=>{})
 phase='closing'
 if(node){
  try{dbStats=(await node.p.query(`SELECT pg_database_size(current_database())::text bytes,
  (SELECT count(*) FROM direct) dm,(SELECT count(*) FROM msgs) groups,(SELECT count(*) FROM nt_events) backlog,
  (SELECT count(*) FROM nt_state) active,(SELECT count(*) FROM nt_files) files`)).rows[0]}catch{}
  await node.close().catch(()=>{})
 }
 for(const child of children)if(child.exitCode===null)child.kill('SIGTERM')
 for(let k=0;k<120&&children.some(ch=>ch.exitCode===null&&!ch.signalCode);k++)await wait(100)
 if(root&&children.every(ch=>ch.exitCode!==null||ch.signalCode)){
  await fs.promises.rm(root,{recursive:true,force:true})
  clean=!fs.existsSync(root)
 }else clean=!root
 phase='done'
}
function end(){return endTask??=Promise.resolve().then(shutdown).catch(()=>{phase='cleanup error'})}
function route(req,res,head){
 if(!req.url.startsWith('/qa50/'))return false
 const deny=()=>{if(head)res.destroy();else{res.writeHead(404);res.end('{}')}return true}
 const key=req.headers['x-lab-key']
 if(!key||digest(key)!==proof||Date.now()>deadline||req.headers.origin)return deny()
 at=Date.now()
 const path=req.url.slice(5)
 if(head){
  if(!node||stop||endTask||path!=='/events'||node.sockets.size>=stage)return deny()
  req.url=path;node.upgrade(req,res,head).catch(()=>res.destroy());return true
 }
 const send=value=>{res.setHeader('Cache-Control','no-store');res.end(JSON.stringify(value));return true}
 if(req.method==='GET'&&path==='/state')return send(state())
 if(req.method==='GET'&&/^\/series\/\d+$/.test(path))return send(samples.slice(Number(path.slice(8)),Number(path.slice(8))+100))
 if(req.method!=='POST')return deny()
 if(path==='/begin'&&!task&&!endTask&&!stop&&!busy){
  busy=true
  receive(req,key).then(send,()=>{halt('transfer');deny()}).finally(()=>{busy=false})
  return true
 }
 if(path==='/end'){void end();return send(state())}
 if(!node||stop||phase!=='ready'||endTask)return deny()
 if(path==='/mark'){
  const n=Number(req.headers['x-lab-stage'])
  if(![0,50,100,200,300,400,500,600,700,800,1000,1200].includes(n))return deny()
  stage=n;return send(state())
 }
 if(path==='/full'&&stage>0&&++requests<=150000){
  req.url=path;node.handle(req,res);return true
 }
 return deny()
}
module.exports={route,end}
