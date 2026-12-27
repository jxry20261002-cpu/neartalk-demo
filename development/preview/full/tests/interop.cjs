// Run against the disposable SQLite server created by full/check.cjs.
const assert=require('node:assert/strict'),fs=require('node:fs')
module.exports=async({browser,ca,errors,tokens,page})=>{
 const oldPage=require('./page.cjs')({browser,ca,errors,assets:process.env.NT_PREVIOUS_ASSETS,build:Number(process.env.NT_PREVIOUS_BUILD||88)})
 const current=await page(tokens[0],390),legacy=await oldPage(tokens[1],360)
 async function inbox(p){
  await p.tap('.nav [data-id="messages"]')
  if(p!==current&&p!==legacy)await p.waitForSelector('.media-preview:text("语音 30″")')
  await p.tap('.conversation-row .chat-entry')
  await p.waitForSelector('#thread :text("历史私聊")')
 }
 await inbox(current);await inbox(legacy)
 async function send(p,text){
  await p.fill('#msg',text);await p.tap('#send-chat')
 }
 await send(legacy,'旧端发出')
 await current.waitForSelector('#thread :text("旧端发出")')
 await send(current,'新端回复')
 await legacy.waitForSelector('#thread :text("新端回复")')
 await current.waitForFunction(()=>!pending&&!requesting&&performance.now()>ntSendAfter)
 const audio=fs.readFileSync(process.env.NT_VOICE_FIXTURE).toString('base64')
 const mid=await current.evaluate(async audio=>{
  const r=await rpc('send',{kind:'voice',audio,clientId:nonce()});render(r);return r.ack.id
 },audio)
 async function replay(p){
  await p.bringToFront()
  await p.waitForFunction(id=>chatState(selected).items.has(id),mid)
  assert(!await p.evaluate(id=>chatImages.has(id),mid))
  await p.locator('#thread .voice-play').last().tap()
  await p.waitForFunction(()=>voiceAudio?.currentTime>0)
  assert(await p.evaluate(({mid,audio})=>chatImages.get(mid).src.split(',')[1]===audio,{mid,audio}))
  const duration=await p.evaluate(()=>new Promise((ok,no)=>{
   const media=voiceAudio
   const timeout=setTimeout(()=>no(Error('playback timeout')),40000)
   media.addEventListener('ended',()=>{clearTimeout(timeout);ok(media.currentTime)},{once:true,capture:true})
  }))
  assert(duration>=29.9&&duration<31,'ended at '+duration)
 }
 await replay(legacy)
 await legacy.close()
 const upgraded=await page(tokens[1],360)
 await inbox(upgraded)
 await upgraded.waitForSelector('#thread :text("新端回复")')
 await upgraded.waitForFunction(()=>!pending&&!requesting)
 await upgraded.evaluate(()=>{
  const original=NearLink.connectPair
  NearLink.connectPair=(id,code,body)=>{
   if(JSON.parse(body).op!=='voice')return original(id,code,body)
   NearLink.connectPair=original
   setTimeout(()=>ntReply(id,btoa('503'),Date.now()),50)
  }
 })
 await upgraded.locator('#thread .voice-play').last().tap()
 await upgraded.waitForSelector('#thread .voice-play[aria-label*="点击重试"]')
 await replay(upgraded)
 assert.deepEqual(errors,[])
 console.log('PASS mixed '+(process.env.NT_PREVIOUS_BUILD||88)+'/102 sessions, text, full 30s AAC playback before and after simulated UI upgrade')
}
