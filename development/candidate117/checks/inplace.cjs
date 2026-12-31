'use strict'
// Same two web contexts across a resource replacement. This is a WebView-bridge
// test double, not Android package installation or a real platform keystore.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs')
module.exports=async function test({browser,ca,db,tokens,errors,assets}){
 const old=path.resolve(process.env.NT_115_ASSETS)
 assert.notEqual(fs.readFileSync(path.join(old,'index.html'),'utf8'),fs.readFileSync(path.join(assets,'index.html'),'utf8'))
 const make=require('./page.cjs')({browser,assets:old,ca,errors})
 const a=await make(tokens[0],390),b=await make(tokens[1],390)
 const stats=()=>db.prepare('SELECT uid,fp FROM nt104_keys ORDER BY uid').all().map(x=>[x.uid,x.fp])
 async function open(p,id){
  p.setDefaultTimeout(18000)
  await p.waitForFunction(uid=>data?.me?.id===uid&&NTPrivate.ready()&&!requesting&&!pending,id)
  await p.tap('.nav [data-id="messages"]')
  await p.tap('#chatContacts')
  await p.locator('.chat-entry').first().tap()
  await p.waitForSelector('#privateStatus')
 }
 await open(a,1);await open(b,2)
 for(const p of [a,b]){
  assert.equal(await p.locator('#ntRoom').count(),0)
  await p.waitForFunction(()=>NTPrivate.hasPair())
  await p.tap('#privateStatus')
 }
 assert.equal(await a.innerText('#privateCode'),await b.innerText('#privateCode'))
 for(const p of [a,b]){await p.tap('#privateTrust');await p.waitForFunction(()=>NTPrivate.verified())}
 const known=stats();assert.equal(known.length,2)
 async function send(from,to,text){
  await from.fill('#msg',text);await from.tap('#send-chat')
  await to.waitForSelector('#thread :text("'+text+'")')
 }
 await send(a,b,'旧版保留的消息')
 await a.fill('#msg','升级前的未发草稿')
 await a.waitForFunction(()=>window.Lab.loadDraft('d2')==='升级前的未发草稿')
 console.log('PASS original 115 resources, trust and encrypted send, pending draft')
 async function upgrade(p,id){
  await p.route('https://appassets.androidplatform.net/*',r=>{
   const u=new URL(r.request().url())
   if(!/^\/[a-zA-Z0-9_.-]+$/.test(u.pathname))return r.abort()
   return r.fulfill({path:path.join(assets,u.pathname.slice(1))})
  })
  await p.reload()
  await open(p,id)
  assert.equal(await p.locator('#ntRoom,#citySheet,#roomLaunch,#roomInbox').count(),0)
  await p.waitForFunction(()=>NTPrivate.verified())
  await p.waitForSelector('#thread :text("旧版保留的消息")')
  assert.deepEqual(stats(),known)
 }
 await upgrade(a,1)
 assert.equal(await a.inputValue('#msg'),'升级前的未发草稿')
 await a.screenshot({path:path.join(process.env.NT_VISUAL_DIR,'upgrade-draft.png')})
 await send(b,a,'新旧版本互通')
 console.log('PASS first context upgraded, original session, trust and draft retained, old and new interop')
 await upgrade(b,2)
 await b.waitForSelector('#thread :text("新旧版本互通")')
 await send(a,b,'升级后继续私聊')
 await b.screenshot({path:path.join(process.env.NT_VISUAL_DIR,'upgrade-chat.png')})
 assert.equal(db.prepare("SELECT COUNT(*) AS n FROM direct d JOIN nt104_boxes b ON b.mid=d.id WHERE d.body='[加密消息]'").get().n,3)
 assert.deepEqual(errors,[])
 console.log('PASS both contexts upgraded, same identity fingerprints, three sealed rows, historical decryption and group UI removed')
}
