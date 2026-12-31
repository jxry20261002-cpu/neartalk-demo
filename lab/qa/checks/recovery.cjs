'use strict'
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict'),crypto=require('node:crypto'),os=require('node:os')
const recover=require('../../../tools/recovery.cjs'),fixture=require('./upgrade.cjs')
const z=path.resolve(__dirname,'..'),start=process.cwd()
process.umask(0o077)
const base=fs.mkdtempSync(path.join(os.tmpdir(),'nt-dr-local-'))
const random=()=>crypto.randomBytes(32)
async function run(){
 process.chdir(base)
 for(const d of ['db','vault','remote','rebuild','rebuild/nt105'])fs.mkdirSync(d)
 for(const [v,k] of [['NT105_DB_KEY_FILE','database.key'],['NT104_CASE_FILE','cases.key'],['NT_BACKUP_AUTH_FILE','backup.key']]){
  process.env[v]=path.resolve('vault/'+k);fs.writeFileSync(process.env[v],random())
 }
 const tokens=[random().toString('hex'),random().toString('hex')]
 const seed=fixture.seed(tokens)
 seed.exec('PRAGMA journal_mode=WAL; CREATE TABLE recovery_probe(n INTEGER); INSERT INTO recovery_probe VALUES(41)')
 globalThis.openpgp=require('openpgp');require('../lab/box.js')
 const engine=require('../../core.cjs')(seed,{sockets:new Map(),notify(){}})
 const a=await NTBox.identity(1),b=await NTBox.identity(2)
 const invoke=(id,op,args)=>engine.request({version:12,build:105,op,...args},tokens[id-1],'127.0.0.1')
 for(const k of [a,b])assert.equal(invoke(k.uid,'privateKeys',{pub:k.pub}).fp,k.fp)
 const receive=await NTBox.pair(b,1,a.pub)
 const pkt=await NTBox.seal(await NTBox.pair(a,2,b.pub),{target:2,clientId:random().toString('hex').slice(0,32),kind:'text',text:'恢复演练的新消息',salt:random().toString('hex')})
 assert.equal(invoke(1,'send',pkt).ack.id,4)
 engine.vault.stop()
 seed.exec('UPDATE recovery_probe SET n=42')
 assert(fs.statSync('db/devices.sqlite-wal').size>0)
 const auth=process.env.NT_BACKUP_AUTH_FILE
 process.env.NT_BACKUP_AUTH_FILE=process.env.NT105_DB_KEY_FILE
 assert.throws(()=>recover('snapshot','db/devices.sqlite','shared-key'))
 process.env.NT_BACKUP_AUTH_FILE=auth
 fs.chmodSync(auth,0o644)
 assert.throws(()=>recover('snapshot','db/devices.sqlite','public-key'))
 fs.chmodSync(auth,0o600)
 const t=recover('snapshot','db/devices.sqlite','snapshot')
 seed.close()
 assert.equal(recover('replicate','snapshot','remote/01'),t)
 assert.deepEqual(fs.readdirSync('remote/01').sort(),['devices105.sqlite','manifest.json'])
 assert(!fs.readFileSync('remote/01/devices105.sqlite').includes(fixture.oldText))
 assert.throws(()=>recover('replicate','snapshot','remote/01'))
 fs.symlinkSync('remote','linked','dir')
 assert.throws(()=>recover('replicate','snapshot','linked/02'))
 fs.cpSync('snapshot','altered',{recursive:true})
 const altered=fs.readFileSync('altered/devices105.sqlite')
 altered[altered.length-1]^=1
 fs.writeFileSync('altered/devices105.sqlite',altered)
 assert.throws(()=>recover('restore','altered','bad-copy'))
 assert(!fs.existsSync('bad-copy'))
 console.log('PASS same key, exposed key file, linked destination and same-size payload modification refused')
 fs.truncateSync('snapshot/devices105.sqlite',128)
 assert.throws(()=>recover('restore','snapshot','bad'))
 fs.writeFileSync('vault/wrong',random())
 for(const name of ['NT105_DB_KEY_FILE','NT104_CASE_FILE','NT_BACKUP_AUTH_FILE']){
  const old=process.env[name];process.env[name]=path.resolve('vault/wrong')
  assert.throws(()=>recover('restore','remote/01','bad-'+name))
  assert(!fs.existsSync('bad-'+name+'/devices105.sqlite'))
  process.env[name]=old
 }
 fs.cpSync('remote/01','tampered',{recursive:true})
 const m='tampered/manifest.json',data=JSON.parse(fs.readFileSync(m))
 data.body+=' ';fs.writeFileSync(m,JSON.stringify(data))
 assert.throws(()=>recover('restore','tampered','bad-manifest'))
 console.log('PASS authenticated encrypted snapshot, second directory, truncation, altered manifest, wrong DB/case/auth keys and overwrite rejected')
 fs.renameSync('db','quarantined')
 assert.equal(recover('restore','remote/01','rebuild/db'),t)
 assert.throws(()=>recover('restore','remote/01','rebuild/db'))
 process.chdir('rebuild')
 for(const k of ['database.key','cases.key'])fs.copyFileSync('../vault/'+k,'nt105/'+k)
 const db=require('../../storage.cjs')('db/devices105.sqlite',false,true)
 try{
  assert.equal(db.prepare('SELECT n FROM recovery_probe').get().n,42)
  assert.equal(db.prepare('SELECT count(*) n FROM direct').get().n,4)
 }finally{db.close()}
 const dir=process.cwd(),meta=require('../../large.json')
 fs.symlinkSync(z+'/tools/node_modules','nt105/node_modules','dir')
 fs.copyFileSync(z+'/../large.bin','db/ota-'+meta.digest+'.bin')
 fs.writeFileSync('local.cjs',fs.readFileSync(z+'/../release.cjs','utf8').replaceAll('/var/lib/ntlab03',dir).replaceAll('0.0.0.0','127.0.0.1').replaceAll('18443','19447').replaceAll('18740','19749'))
 cp.execFileSync('openssl',['req','-new','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1','-nodes','-days','1','-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1','-keyout','key.pem','-out','cert.pem'],{stdio:'ignore'})
 const p=cp.spawn(process.execPath,['local.cjs'],{env:{PATH:process.env.PATH,HOME:dir},stdio:['ignore','ignore','inherit']})
 const exited=new Promise(ok=>p.once('exit',ok))
 try{
  const opts={hostname:'127.0.0.1',port:19447,ca:fs.readFileSync('cert.pem'),agent:false,timeout:2500}
  const request=(op,fields)=>new Promise((resolve,reject)=>{
   const r=require('node:https').request({...opts,method:op?'POST':'GET',path:op?'/full':'/health',
    headers:op?{'Content-Type':'application/json',Authorization:'Bearer '+tokens[1]}:{}},res=>{
     const chunks=[];res.on('data',d=>chunks.push(d));res.on('error',reject)
     res.on('end',()=>res.statusCode===200?resolve(Buffer.concat(chunks).toString()):reject(Error('Status '+res.statusCode)))
    })
   r.on('error',reject);r.on('timeout',()=>r.destroy(Error('timeout')))
   r.end(op?JSON.stringify({op,build:105,version:12,features:'delta1',target:1,...fields}):undefined)
  })
  for(let i=0;i<80;i++){
   assert.equal(p.exitCode,null)
   if(await request().catch(()=>null)==='NTLAB03_OK')break
   await require('node:timers/promises').setTimeout(150)
  }
  assert.equal(await request(),'NTLAB03_OK')
  const out=JSON.parse(await request('sync'))
  assert.equal(out.me.id,2);assert.equal(out.messages.length,4);assert((await NTBox.open(receive,out.messages[3])).value==='恢复演练的新消息');assert(out.messages[0].body===fixture.oldText)
  for(const [op,messageId,field] of [['image',2,'jpeg'],['voice',3,'audio']])assert(JSON.parse(await request(op,{messageId}))[field]===fixture[field])
  console.log('PASS boot in empty node directory, HTTPS health and authenticated sync, committed WAL, legacy text/image/voice and sealed message exact')
 }finally{if(p.exitCode===null)p.kill();await exited}
}
run().catch(e=>{console.error(e.stack.slice(0,600));process.exitCode=1}).finally(()=>{process.chdir(start);fs.rmSync(base,{recursive:true,force:true})})
