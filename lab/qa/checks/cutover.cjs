'use strict'
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict'),crypto=require('node:crypto'),os=require('node:os')
const hash=f=>crypto.hash('sha256',fs.readFileSync(f))
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nt-local-cutover-'))
const z=path.resolve(__dirname,'..')
process.umask(0o077)
process.chdir(dir)
const src=process.env.NT_102_SERVICE
assert(src&&fs.existsSync(src))
const old=fs.readFileSync(src,'utf8')
const fresh=fs.readFileSync(z+'/../release.cjs','utf8')
assert(fresh.includes('/var/lib/ntlab03')&&fresh.includes('0.0.0.0')&&old.includes('0.0.0.0'))
for(const [file,code] of [['new',fresh],['old',old]]){
 fs.writeFileSync(file+'.cjs',code.replaceAll('/var/lib/ntlab03',dir).replaceAll('0.0.0.0','127.0.0.1'))
}
fs.mkdirSync('db');fs.mkdirSync('nt105')
fs.symlinkSync(z+'/tools/node_modules','nt105/node_modules','dir')
cp.execFileSync('openssl',['req','-new','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1','-nodes','-days','1','-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1','-keyout','key.pem','-out','cert.pem'],{stdio:'ignore'})
const random=()=>crypto.randomBytes(32)
for(const [v,k] of [['NT105_DB_KEY_FILE','database.key'],['NT104_CASE_FILE','cases.key']]){
 process.env[v]=path.resolve('nt105/'+k);fs.writeFileSync(process.env[v],random())
}
const tokens=[random().toString('hex'),random().toString('hex')]
require('./upgrade.cjs').seed(tokens).close()
fs.renameSync('db/devices.sqlite','disposable-verification.sqlite')
fs.renameSync('db/old.sqlite','db/devices.sqlite')
const meta=require('../../large.json')
fs.copyFileSync(z+'/../large.bin','db/ota-'+meta.digest+'.bin')
fs.copyFileSync(z+'/../../compat102/lab/large.bin','db/ota-'+require('../../../compat102/lab/large.json').digest+'.bin')
const env={PATH:process.env.PATH,HOME:dir}
const sleep=n=>new Promise(r=>setTimeout(r,n))
async function probe(ver,should=true){
 const proc=cp.spawn(process.execPath,[ver+'.cjs'],{env,stdio:['ignore','ignore','pipe']})
 let error='';proc.stderr.on('data',s=>error+=s)
 const exited=new Promise(ok=>proc.once('exit',ok))
 try{
  for(let i=0;i<70;i++){
   await sleep(125)
   if(proc.exitCode!==null)break
   const ret=cp.spawnSync('curl',['--noproxy','*','-fs','--max-time','1','--cacert','cert.pem','https://127.0.0.1:18443/health'])
   if(ret.status===0&&String(ret.stdout)==='NTLAB03_OK'){assert(should,'Unexpected service readiness');if(ver==='new' && !fs.existsSync('nt105/first-cutover'))cp.execFileSync(process.execPath,[z+'/checks/download.cjs'],{stdio:'inherit'});return}
  }
  assert(!should&&proc.exitCode>0&&error.includes('startup refused'),'startup result: '+error.slice(-241))
 }finally{if(proc.exitCode===null)proc.kill();await exited}
}
async function run(){
 await probe('old')
 fs.cpSync('db','snapshot',{recursive:true})
 const original=hash('snapshot/devices.sqlite')
 await probe('new',false)
 assert(!fs.existsSync('db/devices105.sqlite'))
 fs.writeFileSync('nt105/first-cutover','105')
 await probe('new')
 assert.equal(hash('db/devices.sqlite'),original)
 assert(fs.existsSync('db/devices105.sqlite'))
 fs.renameSync('nt105/first-cutover','nt105/used')
 await probe('new')
 console.log('PASS 102 stop, no authorization refused, cold 105 import, source unchanged, 105 restart')
 const db=require('../../storage.cjs')('db/devices105.sqlite')
 assert.equal(db.prepare('SELECT count(*) n FROM direct').get().n,3)
 assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok')
 require('../lab/checkpoint.cjs')(db,'db/devices105.sqlite','db/cold-copy.sqlite')
 const verify=require('../../tools/verify-recovery.cjs')
 const src='db/cold-copy.sqlite',sum=hash(src)
 const totals=verify(src,sum,true)
 assert.equal(totals.legacy,3)
 assert.equal(totals.recentFormatOver30d,0)
 assert(Object.values(totals).every(Number.isSafeInteger))
 console.log('PASS aggregate-only retention inventory, historical rows untouched')
 assert(verify(src,sum));assert.throws(()=>verify(src,'0'.repeat(64)))
 assert.equal(hash(src),sum)
 console.log('PASS offline recovery copy, checksum, integrity, case binding and unchanged original')
 for(const key of ['database','cases']){
  const f='nt105/'+key+'.key'
  fs.renameSync(f,f+'.saved');fs.writeFileSync(f,random())
  assert.throws(()=>verify(src,sum))
  await probe('new',false)
  fs.renameSync(f,f+'.wrong');fs.renameSync(f+'.saved',f)
 }
 fs.renameSync('db/devices105.sqlite','untouched105.sqlite')
 fs.writeFileSync('nt105/first-cutover','105')
 await probe('new',false)
 assert(!fs.existsSync('db/devices105.sqlite'))
 console.log('PASS wrong DB and evidence keys refused, missing encrypted DB cannot silently re-import')
 fs.renameSync('db','after-failure')
 fs.cpSync('snapshot','db',{recursive:true})
 assert.equal(hash('db/devices.sqlite'),original)
 await probe('old')
 const back=new (require('node:sqlite').DatabaseSync)('db/devices.sqlite',{readOnly:true})
 assert.equal(back.prepare('SELECT body FROM direct WHERE id=1').get().body,require('./upgrade.cjs').oldText)
 assert.equal(back.prepare('PRAGMA integrity_check').get().integrity_check,'ok')
 back.close()
 console.log('PASS restored offline snapshot boots on 102, old chat and integrity verified before any new writes')
}
run().catch(e=>{console.error(e.stack.slice(-680));process.exitCode=1})
