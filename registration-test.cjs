'use strict'
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),c=require('node:crypto'),https=require('node:https'),cp=require('node:child_process'),assert=require('node:assert/strict')
const sleep=require('node:timers/promises').setTimeout
process.umask(0o077)
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cn-pilot-'))
const random=()=>c.randomBytes(32).toString('hex')
const root=__dirname,opts={version:12,build:105,regional:true,campus:true,features:'delta1-room1'}
const password=random(),tok=[random(),random(),random()]
const fixtures=require('./lab/qa/checks/upgrade.cjs')
let name
function setup(){
 process.chdir(dir);fs.mkdirSync('db')
 for(const k of ['NT105_DB_KEY_FILE','NT104_CASE_FILE']){
  process.env[k]=path.resolve(k)
  fs.writeFileSync(process.env[k],c.randomBytes(32))
 }
 const db=fixtures.seed(tok)
 db.exec('CREATE TABLE IF NOT EXISTS invites(digest TEXT PRIMARY KEY,owner INTEGER,expires INTEGER)')
 name='pilotCN'
 const salt=random()
 db.prepare("UPDATE members SET login=?,pw=?,salt=? WHERE id=2").run(name,c.scryptSync(password,salt,32),salt)
 db.close()
 const m=require('./lab/large.json')
 fs.copyFileSync(root+'/lab/large.bin','db/ota-'+m.digest+'.bin')
 cp.execFileSync('openssl',['req','-new','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1','-nodes','-days','1','-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1','-keyout','key.pem','-out','cert.pem'],{stdio:'ignore'})
}
function http(route,d,token){
 return new Promise((ok,bad)=>{
 const h={};if(d)h['Content-Type']='application/json';if(token)h.Authorization='Bearer '+token
 const req=https.request({host:'127.0.0.1',port:18443,path:route,method:d?'POST':'GET',ca:fs.readFileSync('cert.pem'),headers:h,timeout:4000},r=>{
 let out='';r.on('data',v=>out+=v);r.on('end',()=>{try{ok([r.statusCode,d?JSON.parse(out):out])}catch(e){bad(e)}})
 });req.on('error',bad);req.on('timeout',()=>req.destroy());req.end(d?JSON.stringify({...opts,...d}):undefined)
 })
}
async function phase(ver,task) {
 const bin=root+'/lab/release.cjs'
 const child=cp.spawn(process.execPath,[bin],{env:{...process.env,NT105_LOCAL:'synthetic'},stdio:'ignore'})
 const dead=new Promise(r=>child.once('exit',r))
 try{
 let up=false
 for(let i=0;i<60&&child.exitCode===null;i++){
 await sleep(80)
 try{if((await http('/health'))[1]==='NTLAB03_OK'){up=true;break}}catch{}
 }
 assert(up&&child.exitCode===null,'local startup')
 await task()
 }finally{if(child.exitCode===null)child.kill('SIGTERM');await dead}
 const db=require('./lab/storage.cjs')('db/devices.sqlite');assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');db.close()
 console.log('PASS',ver,'shutdown and encrypted DB integrity')
}
async function go(){
 setup()
 for(const n of [500,9999]){
  const db=require('./lab/storage.cjs')('db/devices.sqlite')
  db.prepare('INSERT INTO users(id,name,expires) VALUES(?,?,?)').run(n,'lab'+n,Date.now()+8640000)
  db.close()
  await phase('boundary',async()=>{
   const req=(d,t)=>http('/full',d,t)
   const join=async name=>{
    const [status,r]=await req({op:'manage',command:'invite'},tok[0])
    assert.equal(status,200)
    return req({op:'register',name,pass:'X8'+random(),age:26,gender:'',agree:true,visible:false,invite:r.code})
   }
   const [status,res]=await join('Member'+(n+1))
   assert.equal(status,200)
   const [ok,view]=await req({op:'sync',contacts:0},res.session)
   assert.equal(ok,200);assert.equal(view.me.id,n+1);assert(view.scale)
   const [again,old]=await req({op:'sync',target:2,contacts:0},tok[0])
   assert.equal(again,200);assert.equal(old.messages.length,3);assert(old.me.admin)
   if(n===9999)assert.equal((await join('Overflow'))[0],409)
   console.log('PASS invited registration',n+1,'original owner session and three historical DMs')
  })
 }
 await phase('reopen',async()=>{
  const [status,res]=await http('/full',{op:'sync',contacts:0,search:'NT110000'},tok[0])
  assert.equal(status,200);assert.equal(res.peers.find(x=>x.id===10000).name,'Member10000')
  console.log('PASS restart, account 10000 and owner session')
 })
}
go().catch(e=>{console.error(e.name,e.code,e.message,e.stack.split('\n').filter(x=>x.includes('registration-test.cjs')));process.exitCode=1}).finally(()=>{process.chdir(root);fs.rmSync(dir,{force:true,recursive:true})})
