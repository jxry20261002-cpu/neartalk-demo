'use strict'
const assert=require('node:assert/strict'),https=require('node:https'),c=require('node:crypto')
const {oldText,jpeg,audio}=require('../api/lab/qa/checks/upgrade.cjs')
module.exports=async({page,tokens,errors,db,ca,browser,meta})=>{
 const get=(path,t)=>new Promise((ok,no)=>https.get({hostname:'127.0.0.1',port:18445,path:'/lab/v2/'+path,ca,headers:t?{Authorization:'Bearer '+t}:{}},res=>{
 const chunks=[];res.on('data',b=>chunks.push(b)).on('end',()=>ok([res.statusCode,Buffer.concat(chunks)]))
 }).on('error',no))
 const [status,v]=await get('version')
 assert.equal(status,200);assert.deepEqual(JSON.parse(v),meta)
 const file='update/'+meta.sha256
 assert.equal((await get(file))[0],401)
 const [code,blob]=await get(file,tokens[0])
 assert.equal(code,200);assert.equal(c.hash('sha256',blob),meta.digest);assert.equal(blob.length,meta.wire)
 console.log('PASS authenticated OTA path and digest for cached build '+meta.code+'; anonymous package request denied')
 const old=require('./page.cjs')({browser,ca,errors,assets:process.env.NT_102_ASSETS,build:102})
 async function enter(p){
  await p.waitForFunction(()=>data?.me&&!requesting&&!pending)
  await p.tap('.nav [data-id="messages"]')
  await p.locator('.chat-entry').first().tap()
  await p.waitForSelector('#thread :text("历史私聊")')
  assert((await p.innerText('#thread')).includes(oldText))
  await p.waitForFunction(()=>!requesting&&!pending)
 }
 const first=await old(tokens[0],390)
 await enter(first)
 console.log('PASS 102 actual UI session, inbox and old text after migration')
 const second=await page(tokens[1],360)
 await enter(second)
 assert((await second.innerText('#thread')).includes('历史 · '))
 for(const [op,key,mid,expect] of [['image','jpeg',2,jpeg],['voice','audio',3,audio]]){
  const digest=await second.evaluate(async([op,key,messageId])=>{
   const r=await rpc(op,{target:selected,messageId})
   return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(r[key])))).join(',')
  },[op,key,mid])
  assert.equal(digest,Array.from(c.createHash('sha256').update(expect).digest()).join(','))
 }
 await second.screenshot({path:process.env.NT_VISUAL_DIR+'/upgraded-history.png'})
 assert(!await second.evaluate(()=>NTPrivate.hasPair()))
 console.log('PASS 115 with 102 peer, history badges, JPEG and audio bytes before pairing')
 await first.close()
 const upgraded=await page(tokens[0],390)
 await enter(upgraded)
 for(const a of [upgraded,second]){
  await a.waitForFunction(()=>NTPrivate.hasPair(),null,{timeout:15000})
  await a.tap('#privateStatus')
 }
 assert.equal(await upgraded.innerText('#privateCode'),await second.innerText('#privateCode'))
 for(const a of [upgraded,second]){
  await a.tap('#privateTrust')
  await a.waitForFunction(()=>NTPrivate.verified())
 }
 await second.fill('#msg','升级以后你好')
 await second.tap('#send-chat')
 await upgraded.waitForSelector('#thread :text("升级以后你好")')
 assert((await upgraded.innerText('#thread')).includes(oldText))
 assert.equal(db.prepare('SELECT body FROM direct WHERE id=4').get().body,'[加密消息]')
 assert.deepEqual(errors,[])
 console.log('PASS staggered 102 → 115 pairing and sealed delivery in the same conversation')
}
