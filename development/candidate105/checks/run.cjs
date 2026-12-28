// Run from an isolated temporary directory. No real accounts or credentials.
const {chromium}=require('playwright'),{DatabaseSync}=require('node:sqlite')
const fs=require('node:fs'),path=require('node:path'),cp=require('child_process'),c=require('crypto'),assert=require('node:assert/strict')
const assets=path.resolve(process.argv[2]),release=path.resolve(process.argv[3])
fs.accessSync(path.join(assets,"index.html"))
const tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'nt-full-ui-'))
process.chdir(tmp);console.log('test directory',tmp)
fs.mkdirSync('db');fs.writeFileSync('server.cjs',fs.readFileSync(release,'utf8').replaceAll('0.0.0.0','127.0.0.1'))
cp.execFileSync('openssl',['req','-new','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1','-nodes','-days','1','-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1','-keyout','key.pem','-out','cert.pem'],{stdio:'ignore'})
process.env.NT105_DB_KEY_FILE=path.join(tmp,'labdb.key')
fs.writeFileSync(process.env.NT105_DB_KEY_FILE,c.randomBytes(32),{mode:0o600})
const ca=fs.readFileSync('cert.pem')
let db
const tokens=[1,2].map(()=>c.randomBytes(32).toString('hex'))
const online=Number(process.env.NT_LOCAL_ONLINE||0)
if(online){
 assert([20,50,100,200].includes(online))
 while(tokens.length<online)tokens.push(c.randomBytes(32).toString('hex'))
}
process.env.NT104_CASE_FILE=path.join(tmp,'synthetic-case.key')
fs.writeFileSync(process.env.NT104_CASE_FILE,c.randomBytes(32),{mode:0o600})
if(process.env.NT105_HISTORY==='1')db=require('./upgrade.cjs').seed(tokens)
else{
db=require('../api/lab/storage.cjs')('db/devices.sqlite',true)
db.exec('PRAGMA busy_timeout=5000')
db.exec('CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT UNIQUE,session TEXT UNIQUE,expires INTEGER,used INTEGER DEFAULT 0,day INTEGER,mute INTEGER DEFAULT 0);CREATE TABLE msgs(seq INTEGER PRIMARY KEY AUTOINCREMENT,id INTEGER,peer INTEGER,text TEXT,time INTEGER,report INTEGER DEFAULT 0)')
tokens.forEach((t,i)=>db.prepare('INSERT INTO users VALUES(?,?,?,?,?,?,0)').run(i+1,['陈遥','林夏'][i]||'test'+i,c.createHash('sha256').update(t).digest('hex'),Date.now()+86400000,180000,Math.floor((Date.now()+28800000)/86400000)))
db.exec('CREATE TABLE nt105_origin(version INTEGER PRIMARY KEY,ceiling INTEGER,caseCeiling INTEGER);INSERT INTO nt105_origin VALUES(105,0,0)')
}
process.env.NT105_LOCAL="synthetic"
const meta=require("../api/lab/large.json")
fs.copyFileSync(path.join(__dirname,"../api/lab/large.bin"),"db/ota-"+meta.digest+".bin")
const proc=cp.spawn(process.execPath,['server.cjs'],{stdio:'inherit'})
const errors=[]
;(async()=>{
 let browser
 try{
 // Do not race the server's startup TLS tests on a slow runner.
 for(let i=0;i<100;i++){
  if(proc.exitCode!==null)throw Error('Isolated service exited during startup')
  const r=cp.spawnSync('curl',['--noproxy','*','--max-time','1','-fs','--cacert','cert.pem','https://127.0.0.1:18443/health'])
  if(r.status===0&&String(r.stdout)==='NTLAB03_OK')break
  if(i===99)throw Error('Isolated service startup timeout')
  await new Promise(resolve=>setTimeout(resolve,150))
 }
 browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/chromium',args:['--no-sandbox']})
 const page=require('./page.cjs')({browser,assets,ca,errors})
 if(process.env.NT106_REVIEW==='1')return await require('./review106.cjs')({page,tokens,errors,db,ca})
 if(process.env.NT105_HISTORY==='1')return await require('./history.cjs')({page,tokens,errors,db,ca,assets,browser,meta})
 await require('./visual.cjs')({page,tokens,errors,db});await browser.close();browser=null
 await require('./reconnect.cjs')({ca,tokens})
 }finally{if(browser)await browser.close();proc.kill();db.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
