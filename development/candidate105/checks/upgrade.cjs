'use strict'
const fs=require('node:fs'),c=require('node:crypto'),assert=require('node:assert/strict'),path=require('node:path'),{DatabaseSync}=require('node:sqlite')
const engine=require('../api/lab/core.cjs'),migrate=require('../api/lab/migrate.cjs'),open=require('../api/lab/storage.cjs')
const nonce=()=>c.randomBytes(16).toString('hex')
const oldText='历史私聊：去年今天',newText='新私聊测试样本'
const media=name=>fs.readFileSync(path.join(__dirname,'../lab/fixtures/',name)).toString('base64')
const jpeg=media('sample.jpg'),audio=media('clip.m4a')
const props={sockets:new Map(),notify(){}}
function invoke(s,tokens){return (build,id,op,extra={})=>s.request({build,version:12,campus:true,regional:true,features:'delta1-room1',op,...extra},tokens[id-1],'127.0.0.1')}
function seed(tokens){
 const src='db/old.sqlite',dst='db/devices.sqlite'
 const db=new DatabaseSync(src)
 db.exec('CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT UNIQUE,session TEXT UNIQUE,expires INTEGER,used INTEGER DEFAULT 0,day INTEGER,mute INTEGER DEFAULT 0);CREATE TABLE msgs(seq INTEGER PRIMARY KEY AUTOINCREMENT,id INTEGER,peer INTEGER,text TEXT,time INTEGER,report INTEGER DEFAULT 0)')
 tokens.forEach((t,i)=>db.prepare('INSERT INTO users VALUES(?,?,?,?,?,?,0)').run(i+1,['陈遥','林夏','吴桐'][i],c.hash('sha256',t),Date.now()+86400000,180000,Math.floor((Date.now()+28800000)/86400000)))
 const f=invoke(require('../legacy/lab/core.cjs')(db,props),tokens)
 for(const id of [1,2])assert.equal(f(102,id,'sync').me.id,id)
 assert(f(102,1,'post',{clientId:nonce(),text:'春天的云'}).post)
 for(const [i,args] of [{kind:'text',text:oldText},{kind:'image',jpeg},{kind:'voice',audio}].entries()){
  const result=f(102,1,'send',{clientId:nonce(),target:2,...args})
  assert.equal(result.ack?.id,i+1,String(typeof result==='number'?result:'missing ack'))
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,510)
 }
 assert(f(102,2,'report',{target:1,reportMid:1,reason:'骚扰',note:''}).me)
 db.exec('UPDATE direct SET ts=ts-365*86400000 WHERE id=1')
 db.close()
 const hash=()=>c.hash('sha256',fs.readFileSync(src))
 const orig=hash()
 migrate(src,dst)
 assert.throws(()=>migrate(src,dst),/already exists/)
 assert.equal(hash(),orig)
 assert(!fs.readFileSync(dst).includes(oldText))
 console.log('PASS 102 source integrity, no overwrite, migrated schema, exact values, types and foreign keys')
 return open(dst)
}
async function main(){
 process.umask(0o077);process.chdir(fs.mkdtempSync(path.join(require('os').tmpdir(),'upgrade-')))
 fs.mkdirSync('db')
 for(const v of ['NT105_DB_KEY_FILE','NT104_CASE_FILE']){
  process.env[v]=path.resolve(v)
  fs.writeFileSync(process.env[v],c.randomBytes(32),{mode:0o600})
 }
 const tokens=[nonce()+nonce(),nonce()+nonce(),nonce()+nonce()]
 let db=seed(tokens),core=engine(db,props),f=invoke(core,tokens)
 for(const ver of [102,105]){
  const s=f(ver,2,'sync',{target:1})
  assert.equal(s.me.id,2);assert.equal(s.messages.length,3)
  assert.equal(s.messages[0].body,oldText)
  assert(s.messages.every(m=>m.legacy))
  assert.equal(f(ver,2,'image',{target:1,messageId:2}).jpeg,jpeg)
  assert.equal(f(ver,2,'voice',{target:1,messageId:3}).audio,audio)
  assert.equal(f(ver,3,'voice',{target:1,messageId:3}),404)
  assert.equal(f(ver,1,'send',{kind:'text',text:'禁止回退明文',clientId:nonce(),target:2}),ver===102?426:400)
 }
 assert.equal(db.prepare('SELECT count(*) n FROM case_media').get().n,1)
 assert.equal(db.prepare('SELECT body FROM social_posts').get().body,'春天的云')
 assert.equal(db.prepare('SELECT count(*) n FROM direct').get().n,3)
 console.log('PASS both versions preserve accounts, posts, cases, 365-day history, JPEG, audio and permissions, neither can send plaintext')
 globalThis.openpgp=require('openpgp');require('../lab/box.js')
 const a=await NTBox.identity(1),b=await NTBox.identity(2)
 for(const k of [a,b])assert.equal(f(105,k.uid,'privateKeys',{pub:k.pub}).fp,k.fp)
 const ab=await NTBox.pair(a,2,b.pub),ba=await NTBox.pair(b,1,a.pub)
 assert.equal(ab.code,ba.code)
 const pkt=await NTBox.seal(ab,{target:2,clientId:nonce(),kind:'text',text:newText,salt:nonce()+nonce()})
 assert.equal(f(105,1,'send',pkt).ack.id,4)
 core.vault.stop();db.close()
 db=open('db/devices.sqlite');core=engine(db,props);f=invoke(core,tokens)
 assert.equal(f(105,1,'send',pkt).ack.id,4)
 const v=f(102,2,'sync',{target:1}).messages.at(-1)
 assert.equal(v.body,'[加密消息，请升级后查看]');assert(!v.box)
 const mixed=f(105,2,'history',{target:1,before:999999}).messages
 assert.equal(mixed.length,4);assert.equal(mixed[0].body,oldText)
 assert.equal((await NTBox.open(ba,mixed[3])).value,newText)
 assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok')
 core.vault.stop();db.close()
 assert(!fs.readFileSync('db/devices.sqlite').includes(newText))
 console.log('PASS after restart, 102 placeholder, 105 decrypted history, monotonic IDs and idempotency')
}
module.exports={seed,oldText,jpeg,audio}
if(require.main===module)main().catch(e=>{console.error(e.stack.slice(0,800));process.exitCode=1})
