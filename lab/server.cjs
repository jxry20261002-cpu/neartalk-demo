const http=require('node:https'),fs=require('node:fs')
const db=new (require('node:sqlite').DatabaseSync)('db/lab.sqlite')
db.exec('CREATE TABLE IF NOT EXISTS lab (id INTEGER PRIMARY KEY, state TEXT)')
const write=db.prepare('INSERT OR REPLACE INTO lab VALUES(1,?)')
const saved=JSON.parse(db.prepare('SELECT state FROM lab WHERE id=1').get()?.state||'null')
const token=fs.readFileSync('token','utf8').trim()
if(!/^[a-f0-9]{32}$/.test(token))throw Error('bad config')
let bucket=0,requests=0
let messages=[],seq=0
const accounts=[0,1].map(()=>({used:0,last:0,mute:0,joined:false}))
if(saved){
 messages=saved.messages;seq=saved.seq
 saved.accounts.forEach((u,i)=>Object.assign(accounts[i],u,{last:0}))
}
let dirty=false
function save(){
 if(dirty){write.run(JSON.stringify({messages,seq,accounts}));dirty=false}
}
setInterval(save,10000)
process.on('SIGTERM',()=>{save();process.exit()})

function serve(d){
 const {id,action,room}=d
 if(![0,1].includes(id)||!['group','dm','admin'].includes(room))throw Error()
 const a=accounts[id],now=Date.now()
 if(a.last && now-a.last<9000)a.used+=now-a.last
 a.last=room==='admin'||action==='pause'?0:now
 let error=''
 const target=messages.find(m=>m.seq===d.seq&&m.room==='group')
 if(room==='group')a.joined=true
 if(action==='report'&&target&&target.id!==id)target.report=true
 if(room==='admin'&&target?.report){
   if(action==='hide')target.text='已由管理员撤回'
   if(action==='mute')accounts[target.id].mute=now+600000
   if(['hide','mute','dismiss'].includes(action))target.report=false
 }
 if(room==='admin'&&action==='restore')accounts.forEach(u=>u.mute=0)
 if(action==='send'&&room!=='admin'){
   const text=String(d.text||'').trim()
   if(!text||text.length>300)error='请输入 1 至 300 字'
   else if(a.used>=3600000)error='本次额度已用完'
   else if(room==='group'&&a.mute>now)error='群内禁言中'
   else if(/刷单返利|加微|代开发票/.test(text))error='小N助手 · 请勿发布广告'
   else if(room==='group'&&messages.filter(m=>m.room===room&&m.id===id&&m.text===text&&now-m.time<10000).length>=2){
    a.mute=now+600000;error='小N助手 · 重复刷屏，禁言 10 分钟'
   }else{
    messages.push({seq:++seq,time:now,room,id,text})
    messages=messages.slice(-300)
   }
 }
 return {error,count:accounts.filter(u=>u.joined).length,left:Math.max(0,3600-Math.floor(a.used/1000)),muted:a.mute>now,
 messages:messages.filter(m=>room==='admin'?m.room==='group'&&m.report:m.room===room).slice(-50)}
}
http.createServer({key:fs.readFileSync('key.pem'),cert:fs.readFileSync('cert.pem'),requestTimeout:8000,headersTimeout:6000},async(req,res)=>{
 res.setHeader('Cache-Control','no-store')
 res.setHeader('X-Content-Type-Options','nosniff')
 if(req.method==='GET'&&req.url==='/health')return res.end('NTLAB03_OK')
 if(req.headers.authorization!=='Bearer '+token){res.writeHead(401);return res.end()}
 const second=Math.floor(Date.now()/1000)
 if(second!==bucket){bucket=second;requests=0}
 if(++requests>15){res.writeHead(429);return res.end()}
 if(req.method!=='POST'||req.url!=='/sync'||req.headers['content-type']!=='application/json'||req.headers['sec-fetch-site']==='cross-site'){res.writeHead(404);return res.end()}
 try{
 let body='';req.setEncoding('utf8')
 for await(const part of req){body+=part;if(body.length>4096)throw Error()}
 const data=JSON.parse(body),result=serve(data);dirty=true;if(data.action!=='read')save()
 res.setHeader('Content-Type','application/json')
 res.end(JSON.stringify(result))
 }catch{res.writeHead(400);res.end()}
}).listen(18443,'0.0.0.0')
