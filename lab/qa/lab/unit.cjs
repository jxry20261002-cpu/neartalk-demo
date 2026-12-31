'use strict'
const {DatabaseSync}=require('node:sqlite'),c=require('node:crypto'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
globalThis.openpgp=require('openpgp')
require('./box.js')
const bin=name=>fs.readFileSync(path.join(__dirname,'fixtures',name))
const inputs={text:'认得这条晚霞吗？周末一起去公园看落日🌤️',image:bin('sample.jpg').toString('base64'),voice:bin('clip.m4a').toString('base64')}
function fresh(baseline=false,file='db/test.sqlite',notify=()=>{}){
 const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'local-only-'))
 process.chdir(dir);fs.mkdirSync('db')
 process.env.NT104_CASE_FILE=path.resolve('audit-test.key')
 fs.writeFileSync(process.env.NT104_CASE_FILE,c.randomBytes(32),{mode:0o600})
 const onDisk=!baseline&&process.env.NT105_TEST_STORAGE==='1'
 if(onDisk){
  process.env.NT105_DB_KEY_FILE=path.resolve('temp-db.key')
  fs.writeFileSync(process.env.NT105_DB_KEY_FILE,c.randomBytes(32),{mode:0o600})
 }
 const db=onDisk?require('../../storage.cjs')(file,true):new DatabaseSync(':memory:')
 db.exec('CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,session TEXT,expires INTEGER,used INTEGER DEFAULT 0,day INTEGER,mute INTEGER DEFAULT 0);CREATE TABLE msgs(seq INTEGER PRIMARY KEY AUTOINCREMENT,id INTEGER,peer INTEGER,text TEXT,time INTEGER,report INTEGER DEFAULT 0)')
 if(!baseline)db.exec("CREATE TABLE nt105_origin(version INTEGER PRIMARY KEY,ceiling INTEGER,caseCeiling INTEGER);INSERT INTO nt105_origin VALUES(105,0,0)")
 const tokens=[null,...Array.from({length:3},()=>c.randomBytes(32).toString('hex'))]
 for(let id=1;id<=3;id++)db.prepare('INSERT INTO users(id,name,session,expires) VALUES(?,?,?,?)').run(id,'Test'+id,c.hash('sha256',tokens[id]),Date.now()+86400000)
 const core=(baseline?require('../../../compat102/lab/core.cjs'):require('../../core.cjs'))(db,{sockets:new Map(),notify})
 const call=(id,op,extra={})=>core.request({version:12,build:baseline?103:105,campus:true,regional:true,features:'delta1-room1',op,...extra},tokens[id],'127.0.0.1')
 return {db,core,call}
}
function args(kind){
 return {kind,target:2,clientId:c.randomBytes(16).toString('hex'),[({text:'text',image:'jpeg',voice:'audio'})[kind]]:inputs[kind]}
}
const sleep=n=>new Promise(done=>setTimeout(done,n))
async function main(){
 const {db,core,call}=fresh()
 const clean=new DatabaseSync(':memory:')
 assert.throws(()=>require('../../core.cjs')(clean,{sockets:new Map(),notify(){}}),/synthetic fixture/)
 assert.equal(clean.prepare("SELECT count(*) n FROM sqlite_master").get().n,0)
 clean.close()
 console.log('PASS refuse unmarked database before schema changes')
 const A=await NTBox.identity(1),B=await NTBox.identity(2),C=await NTBox.identity(3)
 const ab=await NTBox.pair(A,2,B.pub),ba=await NTBox.pair(B,1,A.pub),ca=await NTBox.pair(C,1,A.pub)
 assert.equal(ab.code,ba.code)
 for(const me of [A,B,C])assert.equal(call(me.uid,'privateKeys',{pub:me.pub}).fp,me.fp)
 assert.equal(call(1,'privateKeys',{pub:C.pub}),409)
 const changed=await NTBox.identity(2)
 assert.notEqual((await NTBox.pair(A,2,changed.pub)).code,ab.code)
 assert.equal(call(2,'privateKeys',{pub:changed.pub}),409)
 assert.equal(call(1,'send',args('text')),400)
 assert.equal(call(1,'send',{...args('text'),build:103}),426)
 assert.equal(call(1,'sync',{target:2}).private104,true)
 console.log('PASS no downgrade, wrong version, mismatched keys, device replacement, matching codes')
 // Establish an incoming message for the existing media and retention suite.
 const hello=call(2,'send',await NTBox.seal(ba,{...args('text'),target:1})).ack.id
 assert(call(2,'recall',{target:1,messageId:hello}).me)
 let lastId,first,firstRow,firstBox
 for(const kind of ['text','image','voice']){
  const message={...args(kind),salt:c.randomBytes(32).toString('hex')},box=await NTBox.seal(ab,message)
  assert(!JSON.stringify(box).includes(inputs[kind].slice(0,36)))
  const res=call(1,'send',box)
  assert(res.ack,JSON.stringify(typeof res==='number'?res:'missing ACK'))
  const id=res.ack.id
  assert(id>0);lastId=id
  assert.equal(call(1,'send',box).ack.id,id)
  const retry=await NTBox.seal(ab,message)
  assert.notEqual(retry.box,box.box)
  assert.equal(call(1,'send',retry).ack.id,id)
  assert.equal(call(1,'send',{...retry,commitment:'4'.repeat(64)}),409)
  assert(!JSON.stringify(retry).includes(message.salt))
  const history=call(2,'history',{target:1,before:1e9})
  assert.equal(history.messages.at(-1).id,id)
  assert.equal(call(3,'history',{target:1,before:1e9}).messages.length,0)
  const row=kind==='text'?history.messages.at(-1):call(2,kind,{target:1,messageId:id})
  if(kind!=='text')assert.equal(call(3,kind,{target:1,messageId:id}),404)
  const own=kind==='text'?res.messages.at(-1):call(1,kind,{target:2,messageId:id})
  const result=await NTBox.open(ba,row)
  assert.equal(result.value,inputs[kind]);assert.equal((await NTBox.open(ab,own)).value,inputs[kind])
  await assert.rejects(NTBox.open(ca,row))
  const damaged=Buffer.from(row.box,'base64')
  damaged[damaged.length-1]^=1
  await assert.rejects(NTBox.open(ba,{...row,box:damaged.toString('base64')}))
  await assert.rejects(NTBox.open(ba,{...row,nonce:'d'.repeat(32)}))
  await assert.rejects(NTBox.open(ba,{...row,mine:1}))
  const packet=db.prepare('SELECT packet FROM nt104_boxes WHERE mid=?').get(id)
  const raw=kind==='text'?Buffer.from(inputs[kind]):Buffer.from(inputs[kind],'base64')
  assert(!Buffer.from(packet.packet).includes(raw.subarray(0,32)))
  assert(!JSON.stringify(db.prepare('SELECT * FROM direct').all()).includes(inputs.text))
  assert.equal(db.prepare('SELECT count(*) n FROM direct_media').get().n+db.prepare('SELECT count(*) n FROM direct_voice').get().n,0)
  const evArgs={reportMid:id,target:1,disclose:result.evidence()}
  assert.equal(core.vault.evidence(3,evArgs),null)
  assert.equal(core.vault.evidence(2,evArgs).kind,kind)
  if(kind==='text'){first=result;firstRow=row;firstBox=box}
  console.log('PASS',kind,'bidirectional decrypt, authenticated history, no clear body, no third participant, byte tampering rejected, metadata binding, lost ACK replay idempotent')
  await sleep(420)
 }
 const submit={target:1,reason:'骚扰',note:'',reportMid:firstRow.id,disclose:first.evidence()}
 assert.equal(call(2,'report',{...submit,reportMid:lastId}),404)
 assert.equal(call(2,'report',{...submit,disclose:undefined}),404)
 assert(call(2,'report',submit).me)
 const reports=db.prepare('SELECT * FROM case_media').all()
 assert.equal(reports.length,1)
 const item=reports[0]
 assert(!Buffer.from(item.media).includes(Buffer.from(inputs.text)))
 const ops=require('../../operations.cjs')(db,core,new Map(),()=>{})
 assert.equal(ops.action({action:'details',kind:'member',id:item.case_id}).body,inputs.text)
 assert.equal(db.prepare("SELECT count(*) n FROM events40 WHERE op='details'").get().n,1)
 db.prepare("UPDATE moderation SET status='closed' WHERE id=?").run(item.case_id)
 assert.equal(db.prepare('SELECT count(*) n FROM case_media').get().n,0)
 assert.equal(ops.action({action:'details',kind:'member',id:item.case_id}),404)
 console.log('PASS single report only, consent payload, mismatched evidence rejected, encrypted case item, operator access logged, closure removes evidence')
 assert(call(1,'recall',{target:2,messageId:lastId}).me)
 assert.equal(call(2,'voice',{target:1,messageId:lastId}),404)
 assert(!db.prepare('SELECT 1 FROM nt104_boxes WHERE mid=?').get(lastId))
 assert(call(2,'deleteMessage',{target:1,messageId:firstRow.id}).me)
 core.vault.sweep(Date.now()+61000)
 assert(call(1,'history',{target:2,before:1e9}).messages.some(m=>m.id===firstRow.id))
 assert(!call(2,'history',{target:1,before:1e9}).messages.some(m=>m.id===firstRow.id))
 assert(call(1,'deleteMessage',{target:2,messageId:firstRow.id}).me)
 core.vault.sweep(Date.now()+122000)
 assert.equal(call(1,'send',firstBox),409)
 assert(!db.prepare('SELECT 1 FROM nt104_boxes WHERE mid=?').get(firstRow.id))
 assert(call(1,'block',{target:2}).me)
 assert.equal(call(2,'image',{target:1,messageId:lastId-1}),403)
 assert.equal(call(2,'privateKeys',{pub:B.pub,target:1}),403)
 assert(call(1,'unblock',{target:2}).me)
 core.vault.sweep(Date.now()+29*86400000,true)
 assert.equal(db.prepare('SELECT count(*) n FROM nt104_boxes').get().n,1)
 core.vault.sweep(Date.now()+30*86400000,true)
 assert.equal(db.prepare('SELECT count(*) n FROM nt104_boxes').get().n,0)
 assert.equal(db.prepare('SELECT count(*) n FROM direct').get().n,0)
 const longMsg={...args('text'),text:'🪁'.repeat(250)}
 const longBox=await NTBox.seal(ab,longMsg)
 const next=call(1,'send',longBox)
 const latest=call(2,'sync',{target:1}).messages.at(-1)
 assert.equal((await NTBox.open(ba,latest)).value,longMsg.text)
 console.log('PASS 500 UTF-16 units delivered and verified')

 assert(next.ack.id>lastId)
 const exit=call(2,'exitRequest')
 assert.equal(exit.exit,'pending')
 db.prepare("UPDATE exit_requests SET status='approved' WHERE uid=2").run()
 assert(call(2,'confirmExit',{opened:exit.exitOpened,number:'NT100002'}).closed)
 assert.equal(call(2,'sync'),401)
 assert(!db.prepare('SELECT 1 FROM nt104_keys WHERE uid=2').get())
 console.log('PASS confirmed account closure revokes session and drops device public key')
 console.log('PASS recall, one-sided and bilateral deletion, block, simulated 29/30 day expiry, nonce retirement and monotonic IDs after purge')
 ops.stop();core.vault.stop();db.close()
 // Offline recovery feasibility only. No keys, passwords or backups leave this fixture.
 const pass=c.randomBytes(32).toString('base64')
 const wrapped=await openpgp.encryptKey({privateKey:B.key,passphrase:pass,config:{aeadProtect:true}})
 const restore=async passphrase=>{
  const privateKey=await openpgp.readPrivateKey({binaryKey:wrapped.write()})
  const key=await openpgp.decryptKey({privateKey,passphrase})
  return NTBox.identity(2,Buffer.from(key.write()).toString('base64'))
 }
 await assert.rejects(restore(c.randomBytes(32).toString('base64')))
 const back=await restore(pass)
 assert.equal(back.fp,B.fp)
 assert.equal((await NTBox.open(await NTBox.pair(back,1,A.pub),firstRow)).value,inputs.text)
 console.log('PASS memory-only OpenPGP backup/restore using independent random recovery material, wrong credential rejected, original sample readable')
}
if(require.main===module)main().catch(e=>{console.error(e.message.slice(0,150),e.stack.split('\n').slice(-4));process.exit(1)})
module.exports={inputs,args,fresh}
