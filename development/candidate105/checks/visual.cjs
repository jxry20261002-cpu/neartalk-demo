'use strict'
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
module.exports=async({page,tokens,errors,db})=>{
 const out=process.env.NT_VISUAL_DIR, report=[],failures=[]
 const p=await page(tokens[0],390)
 const inset=async top=>p.evaluate(t=>{
  window.Lab.statusInsetPx=()=>t*devicePixelRatio
  window.ntApplyTopInset(Lab.statusInsetPx())
 },top)
 const size=async(width,height)=>{
  await p.setViewportSize({width,height})
  await p.evaluate(()=>window.scrollTo(0,0))
 }
 const tab=async id=>{
  await p.tap('.nav [data-id="'+id+'"]')
  await p.waitForSelector('#'+id+'.active')
  await p.evaluate(()=>window.scrollTo(0,0))
 }
 async function snap(name){
  if(['chat','me','messages','discover','radar'].includes(name))await inset(32)
  await p.evaluate(async()=>{
   await document.fonts.ready
   await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
  })
  const tone={chat:0,me:1,radar:2,discover:3}[name]
  if(tone!==undefined)assert.equal(await p.evaluate(()=>Number(document.documentElement.dataset.surface)),tone,name)
  const {width,height}=p.viewportSize(),file=name+'-'+width+'x'+height+'.png'
  const result=await p.evaluate(name=>{
   const query=s=>document.querySelector(s)
   const root=name==='ops'?query('#ntOps').shadowRoot:document
   const rect=el=>{
    const {x,y,width,height}=el.getBoundingClientRect()
    return [x,y,width,height].map(n=>Math.round(n*10)/10)
   }
   const boxes={}
   for(const selector of ['#shell','header','header .brand','#nearNotice','#toast','#skyScope','#ntQuiet','.page.active .head','.nav','.nav button','#ntRadar','#locate','#chatSearch','#myProfile','#compose','#msg','#voiceBtn','#emojiBtn','#send-chat','.wrap','main','.metrics','.card']){
    const el=root.querySelector(selector)
    if(el&&el.offsetWidth)boxes[selector]=rect(el)
   }
   const issues=[]
   const safe=window.Lab.statusInsetPx()/devicePixelRatio
   if(safe>0){
    const top=query(name==='chat'?'.chat-head':'#shell>header')
    if(top&&rect(top)[1]<safe-1)issues.push('control under status bar')
    if(name.startsWith('inset')&&(rect(query('#skyArt'))[1]!==0||rect(query('#skyArt'))[3]<innerHeight-1))issues.push('sky clipped at system bars')
   }
   if(document.documentElement.scrollWidth>innerWidth+1)issues.push('page overflow')
   if(name==='ops'){
    const main=root.querySelector('main')
    const metrics=root.querySelector('.metrics'),cards=[...metrics.children].map(rect)
    const columns=innerWidth>1080?4:2
    if(cards.length!==4||cards.filter(c=>c[1]===cards[0][1]).length!==columns||
       cards.some(c=>Math.abs(c[2]-cards[0][2])>1))issues.push('metric grid')
    if(Math.abs(boxes.header[0]-boxes['.metrics'][0])>1)issues.push('dashboard gutter')
    if(main.scrollWidth>main.clientWidth+1)issues.push('ops overflow')
   }
   if(['near','radar','discover','messages','me'].includes(name)){
    if((boxes.header&&!query('.nt-wordmark')?.clientWidth)||!query('.nav .active .nt-nav-symbol')?.clientWidth)issues.push('missing tab art')
    const nav=[...document.querySelectorAll('.nav button')].map(rect)
    if(nav.length!==4||nav.some(([x,y,w,h])=>x<0||x+w>innerWidth+1||y+h>innerHeight+1||h<48||Math.abs(w-nav[0][2])>1))issues.push('navigation alignment')
   }
   if(name==='near'||name==='radar'||name.startsWith('density')){
    if([...document.querySelectorAll('#ntRangeBox button')].some(el=>el.scrollWidth>el.clientWidth+1))issues.push('distance labels overflow')
    const pull=boxes['#skyScope']||boxes['#ntQuiet'],nav=boxes['.nav']
    if(!pull||pull[1]+pull[3]>nav[1]+1||pull[1]<0)issues.push('scope overlaps navigation')
    if(boxes['#toast'])issues.push('floating unread notice over radar')
    if(boxes['#nearNotice']&&query('#nearNotice').scrollWidth>query('#nearNotice').clientWidth+1)issues.push('unread text clipped')
    if(name==='radar'||name.startsWith('density')){
     const dots=[...document.querySelectorAll('.nt-dot')].map(rect)
     if(dots.some(([x,y,w,h],i)=>dots.slice(i+1).some(([a,b,c,d])=>Math.hypot(x+w/2-a-c/2,y+h/2-b-d/2)<(w+c)/2-1)))issues.push('avatar overlap')
    }
   }
   if(['discover','messages'].includes(name)){
    const title=query('.page.active .head h2'),brand=query('#shell header .brand')
    if(Math.abs(rect(title)[0]-rect(brand)[0])>1)issues.push('title gutter')
    if(parseFloat(getComputedStyle(title).fontSize)<=parseFloat(getComputedStyle(brand).fontSize))issues.push('title hierarchy')
   }
   if(name==='chat'){
    const buttons=['#voiceBtn','#msg','#emojiBtn','#send-chat'].map(s=>boxes[s])
    if(buttons.some(([x,y,w,h],i)=>w<48||h<48||x<0||x+w>innerWidth+1||
       Math.abs(y+h/2-buttons[0][1]-buttons[0][3]/2)>1||i&&x<buttons[i-1][0]+buttons[i-1][2]-1))issues.push('chat targets or alignment')
    const [x,y,w,h]=rect(query('#msg'))
    if(y+h>innerHeight||x<0||w<80)issues.push('message input clipped')
   }
   return {boxes,issues}
  },name)
  await p.screenshot({path:path.join(out,file),animations:name==='ripples'?'allow':'disabled',caret:'hide'})
  report.push({file,...result})
  if(['chat','me','messages','discover','radar'].includes(name))await inset(0)
  for(const message of result.issues)failures.push(file+' '+message)
 }
 if(process.env.NT_POLICY_ONLY==="1"){await p.close();return await require("./policy.cjs")({page,tokens,errors,out})}
 if(process.env.NT_PRIVATE_VISUAL==='1'){
  await require('./membership.cjs')({page,tokens,out,errors})
  await p.waitForSelector('#ntRadar')
  await p.waitForFunction(()=>data?.me&&NTPrivate.ready()&&!requesting&&!pending)
  await tab('discover')
  await p.tap('#roomLaunch')
  await p.waitForSelector('#citySheet')
  assert.equal(await p.locator('#cityQuery,#cityList').count(),0)
  for(const [w,h] of [[320,380],[390,844]]){
   await size(w,h);await snap('local')
   assert(await p.locator('#cityConfirm').isVisible())
  }
  await p.tap('#cityConfirm')
  await p.waitForFunction(()=>document.getElementById('cityHint').textContent.includes('未获取'))
  await snap('no-fix')
  await p.touchscreen.tap(80,120)
  await p.waitForSelector('#citySheet',{state:'hidden'})
  await p.evaluate(()=>window.Geo={cityOnce:epoch=>window.ntCityFix(epoch,{latCell:3665,lngCell:11700,ageMs:1200,mock:false,accuracy:500})})
  await p.tap('#roomLaunch');await p.tap('#cityConfirm')
  await p.waitForSelector('#ntRoom',{timeout:7500})
  assert.equal(await p.locator('#cityCurrent').textContent(),'济南市')
  await snap('joined')
  await p.tap('#citySwitch');await p.tap('#cityLeave')
  await p.waitForFunction(()=>!data.city&&document.getElementById('citySheet').hidden)
  await p.evaluate(()=>delete window.Geo)
  console.log('PASS location denied, outside dismiss, synthetic Jinan grant, city room and explicit exit')
  const other=await page(tokens[1],390)
  for(const a of [p,other]){
   await a.waitForFunction(()=>data?.me&&NTPrivate.ready()&&!requesting&&!pending)
   await a.tap('.nav [data-id="messages"]')
   await a.tap('#chatContacts')
   await a.locator('.chat-entry').first().tap()
   await a.waitForSelector('#privateStatus')
  }
  await p.waitForFunction(()=>NTPrivate.hasPair())
  await p.waitForFunction(()=>document.querySelector('#privateLabel').textContent.includes('核对'))
  await p.fill('#msg','晚风很好')
  await p.tap('#send-chat')
  await p.waitForSelector('#privatePanel[open]')
  assert.equal(db.prepare('SELECT count(*) n FROM direct').get().n,0)
  for(const [w,h] of [[320,380],[359,640],[360,720],[361,720],[390,844],[430,932]]){
   await size(w,h)
   await snap('safety')
   assert(await p.evaluate(()=>{const e=document.querySelector('#privatePanel');return e.scrollWidth<=e.clientWidth+1&&e.getBoundingClientRect().top>=0&&document.querySelector('#privateTrust').getBoundingClientRect().bottom<=e.getBoundingClientRect().bottom}))
  }
  await size(390,844)
  await p.evaluate(()=>demoBack())
  assert.equal(await p.locator('#privatePanel[open]').count(),0)
  await p.tap('#privateStatus')
  await p.touchscreen.tap(5,8)
  await p.waitForSelector('#privatePanel',{state:'hidden'})
  for(const a of [p,other]){await a.waitForFunction(()=>NTPrivate.hasPair());await a.tap('#privateStatus')}
  assert.equal(await p.innerText('#privateCode'),await other.innerText('#privateCode'))
  for(const a of [p,other]){await a.tap('#privateTrust');await a.waitForFunction(()=>NTPrivate.verified())}
  await p.tap('#send-chat')
  await other.waitForSelector('#thread :text("晚风很好")')
  await other.fill('#msg','明天湖边见')
  await other.tap('#send-chat')
  await p.waitForSelector('#thread :text("明天湖边见")')
  await p.waitForTimeout(2100)
  await p.fill('#msg','草稿测试')
  await snap('chat')
  await size(320,380);await snap('chat');await size(390,844)
  const rows=db.prepare('SELECT body FROM direct').all()
  assert.equal(rows.length,2)
  assert(rows.every(r=>r.body==='[加密消息]'))
  await other.reload()
  await other.waitForFunction(()=>data?.me&&NTPrivate.ready()&&!pending&&!requesting)
  await other.tap('.nav [data-id="messages"]')
  await other.locator('.chat-entry').first().tap()
  await other.waitForSelector('#thread :text("明天湖边见")')
  await other.waitForSelector('#thread :text("晚风很好")')
  await p.locator('#thread .bubble').last().dispatchEvent('contextmenu')
  await p.tap('#menuReport')
  await p.waitForSelector('#reportSheet.show')
  await p.waitForTimeout(1000)
  await snap('single-report')
  await p.tap('#reason input[value="骚扰"]')
  await p.waitForFunction(()=>!requesting&&!pending)
  await p.tap('#submitReport')
  await p.waitForSelector('#reportSheet.show',{state:'hidden'})
  const evidence=db.prepare("SELECT * FROM case_media").all()
  assert.equal(evidence.length,1);assert.equal(evidence[0].body,"[已封存]")
  const d=await p.evaluate(async id=>{while(requesting||pending)await new Promise(r=>setTimeout(r,100));return rpc("operations",{action:"details",kind:"member",id})},evidence[0].case_id)
  assert.equal(d.body,"明天湖边见");assert.equal(db.prepare("SELECT count(*) n FROM events40 WHERE op='details'").get().n,1)
  // Exercise the packaged WebView RPC and server with a JPEG and AAC/MP4.
  for(const [kind,file] of [['image','sample.jpg'],['voice','clip.m4a']]){
   const body=fs.readFileSync(path.join(__dirname,'../lab/fixtures',file)).toString('base64')
   await p.waitForTimeout(450)
   const mid=await p.evaluate(async({body,kind})=>{
    while(pending||requesting)await new Promise(r=>setTimeout(r,60))
    requesting=true
    try{
     const result=await rpc('send',{target:selected,clientId:nonce(),kind,[kind==='voice'?'audio':'jpeg']:body})
     render(result);return result.ack.id
    }finally{requesting=false}
   },{body,kind})
   const received=await other.evaluate(async({kind,mid})=>{
    while(pending||requesting)await new Promise(r=>setTimeout(r,60))
    requesting=true
    try{const result=await rpc(kind,{target:selected,messageId:mid});return result[kind==='voice'?'audio':'jpeg']}
    finally{requesting=false}
   },{kind,mid})
   assert.equal(received===body,true)
  }
  console.log('PASS packaged browser crypto / TLS relay: JPEG and voice byte-for-byte')
  // Drop the response only after the test relay persisted the envelope.
  // A retry from a new RPC uses fresh PGP randomness, same durable nonce and salt.
  await p.waitForTimeout(600)
  const recovered=await p.evaluate(async()=>{
   while(requesting||pending)await new Promise(done=>setTimeout(done,50))
   requesting=true
   const saved=window.ntReply
   try{
    const msg={target:selected,kind:'text',clientId:nonce(),salt:nonce()+nonce(),text:'断线恢复样例'}
    window.ntReply=(id,_v,time)=>saved(id,btoa('598'),time)
    let e=0
    try{await rpc('send',msg)}catch(error){e=error}
    window.ntReply=saved
    if(e!==598)return false
    const done=await rpc('send',msg)
    render(done)
    return done.ack.clientId===msg.clientId
   }finally{requesting=false;window.ntReply=saved}
  })
  assert(recovered)
  await other.waitForSelector('#thread :text("断线恢复样例")')
  assert.equal(db.prepare("SELECT count(*) n FROM direct").get().n,5)
  assert.equal(await other.locator('#thread :text("断线恢复样例")').count(),1)
  console.log('PASS lost send confirmation then manual retry over HTTPS -> one row and one bubble')
  await other.evaluate(()=>sessionStorage.clear())
  await other.reload()
  await other.waitForSelector('#shell')
  await other.tap('.nav [data-id="messages"]')
  await other.locator('.chat-entry').first().tap()
  await other.waitForSelector('#privateLabel:text("设备密钥不可用")')
  assert.equal(await other.locator('#thread :text("晚风很好")').count(),0)
  await other.fill('#msg','新设备不应发送')
  await other.tap('#send-chat')
  await other.waitForSelector('#privatePanel[open]')
  assert.equal(db.prepare('SELECT count(*) n FROM direct').get().n,5)
  console.log('PASS fresh browser with same account cannot read old content, overwrite identity or send')
  await other.screenshot({path:path.join(out,'lost-device.png')})
  await other.close()
  fs.writeFileSync(path.join(out,'private.json'),JSON.stringify({report,errors,failures},null,2))
  assert.deepEqual(errors,[]);assert.deepEqual(failures,[])
  console.log('PASS 2 paired browsers over local HTTPS + WSS, pre-verification blocked, matched fingerprints, outside/back dismiss, bidirectional messages, after reload, single report and',report.length,'screens')
  return
 }

 await p.waitForSelector('#ntRadar')
 const guest=await page('',320)
 await guest.tap('#mode')
 await guest.tap('#gender input[value="♀"]')
 assert.equal(await guest.evaluate(()=>dValue('gender')),'♀')
 await guest.screenshot({path:path.join(out,'d-register.png'),animations:'disabled'})
 await guest.close()
 await p.waitForFunction(()=>!requesting&&!pending)
 await p.evaluate(()=>{window.Geo={allowed:()=>true,precise:()=>true,once(){gotCell([3665,11705])},cancel(){}}})
 await p.tap('#ntTry');await snap('d-privacy');await p.tap('#yes')
 await p.waitForFunction(()=>!!data.cell&&!requesting&&!pending)
 await p.tap('#skyOptions')
 for(const [w,h] of [[320,568],[390,844],[430,932]]){
  await size(w,h);await snap('d-filter')
  assert(await p.isVisible('#nearFilters'))
 }
 await p.tap('#nearOnline')
 await p.waitForSelector('#nearOnline:checked')
 await snap('d-online');await p.tap('#nearOnline')
 await p.evaluate(()=>demoBack())
 assert(!await p.isVisible('#ntList'))
 await tab('discover')
 await p.tap('#roomLaunch')
 await p.waitForSelector('#cityList button')
 await p.tap('#citySuggest')
 await p.waitForSelector('#cityList [data-code="370100"][aria-pressed=true]')
 assert(await p.evaluate(()=>!data.city))
 await snap('city-suggest')
 await p.tap('#cityCancel')
 await tab('near')
 await p.tap('#skyOptions');await p.tap('#locate')
 await p.waitForFunction(()=>!data.cell&&!requesting&&!pending)
 for(const [width,height] of [[320,568],[320,640],[360,760],[390,844],[430,932],[600,900],[840,940],[740,360]]){
  await size(width,height)
  await snap('near')
  if([320,390,740].includes(width)){
   await inset(width===740?24:width===390?44:32)
   await snap('inset')
   await inset(0)
  }
 }
 await size(390,844)
 await p.tap('#skyOptions');await snap('sky-settings');await p.tap('#ntDemoToggle')
 await p.tap('#skyOptions')
 assert.equal(await p.locator('select').count(),0,'no OS picker in the client')
 for(const [w,h] of [[320,568],[360,760],[390,844],[430,932],[740,360]]){
  await size(w,h);await snap('d-demo')
  assert(await p.evaluate(()=>{
   const box=document.querySelector('#ntList')
   return box.scrollWidth<=box.clientWidth+1 && [...box.querySelectorAll('.d-choice label,.d-toggle')].every(b=>b.offsetHeight>=44)
  }))
 }
 await size(390,844)
 await p.tap('#nearOnline')
 await p.tap('#nearGender input[value="♀"]')
 assert(await p.evaluate(()=>nearbyPeople(data).length>0&&nearbyPeople(data).every(x=>x.gender==='♀'&&x.online)))
 await p.tap('#nearOnline')
 await p.tap('#nearGender input[value="all"]')
 await p.tap('#ntSizes button[value="30"]')
 await p.waitForFunction(()=>document.querySelectorAll('.nt-dot').length===30)
 const waves=()=>p.evaluate(()=>document.getAnimations().filter(a=>a.animationName==='ntRipple').length)
 assert.equal(await waves(),0,'reduced motion')
 await p.emulateMedia({reducedMotion:'no-preference'})
 for(const [w,h] of [[320,568],[390,844],[430,932],[740,360]]){
  await size(w,h)
  await p.waitForFunction(()=>document.getAnimations().filter(a=>a.animationName==='ntRipple').length===2)
  assert(await p.evaluate(()=>{
   const wave=document.getElementById('ntWaves'),center=document.getElementById('ntCenter')
   const a=wave.getBoundingClientRect(),b=center.getBoundingClientRect()
   return getComputedStyle(wave).pointerEvents==='none'&&Math.abs(a.x+a.width/2-b.x-b.width/2)<1&&Math.abs(a.y+a.height/2-b.y-b.height/2)<1
  }))
  await p.evaluate(()=>document.getAnimations().filter(a=>a.animationName==='ntRipple').forEach(a=>{a.pause();a.currentTime=1750}))
  await snap('ripples')
 }
 await size(390,844)
 await p.evaluate(()=>appForeground(false));assert.equal(await waves(),0,'background')
 await p.evaluate(()=>appForeground(true))
 await p.waitForFunction(()=>!pending&&!requesting)
 assert.equal(await waves(),2)
 await p.tap('#skyOptions');assert.equal(await waves(),0,'settings')
 await p.evaluate(()=>demoBack())
 await tab('messages');assert.equal(await waves(),0,'other tab')
 await tab('near')
 await p.evaluate(()=>ntPreviewSize(30))
 await p.waitForFunction(()=>document.getAnimations().some(a=>a.animationName==='ntRipple'))
 await p.emulateMedia({reducedMotion:'reduce'})
 console.log('PASS radar ripple centering, reduced motion, foreground, settings and tabs')
 for(const w of [320,390,430]){
  await size(w,w===320?568:844)
  for(const n of [5,10,15,20,30,50,100,200]){
   await p.evaluate(n=>ntPreviewSize(n),n)
   await p.waitForTimeout(70)
   assert(await p.evaluate(n=>{
    const dots=[...document.querySelectorAll('.nt-dot')]
    return dots.reduce((s,b)=>s+Number(b.dataset.count),0)===n&&(n>20||dots.length===n)
   },n))
   if(n===20||n===200)await snap('density'+n)
   if(n===200){
    assert.equal(await p.locator('.nt-dot').count(),200)
    await p.locator('.nt-dot').nth(4).tap()
    await p.waitForSelector('#ntContact')
    await snap('sky-member')
    await p.tap('#ntHello');await p.fill('#ntTrialText','你好，一起去看展吗？');await p.tap('#ntTrial button')
    await snap('trial')
    await p.tap('#skyBack',{position:{x:10,y:10}})
    await p.waitForSelector('#ntContact',{state:'hidden'})
    await p.tap('#skyShop');await snap('shop');await p.tap('#skyGrip')
    await p.tap('#skyOptions');await snap('quick');await p.tap('#ntPull')
    assert.equal(await p.locator('.nt-dot').count(),200)
   }
  }
 }
 await size(390,844);await p.tap('#skyOptions');await p.tap('#ntSizes button[value="30"]')
 await snap('radar')
 await p.locator('.nt-dot').first().tap();assert((await p.locator('#ntHello').boundingBox()).height>=48);await p.tap('#skyGrip')
 await size(320,640);await snap('radar')
 await tab('discover')
 await p.waitForSelector('#topicStart')
 assert.equal(await p.locator('#roomLaunch').count(),1)
 assert.equal(await p.locator('#pages,#ntRotate,#deck,#roomInbox2').count(),0)
 assert.equal(await p.innerText('#roomLaunch strong'),'附近热聊')
 for(const [w,h] of [[320,568],[360,740],[390,844],[430,932],[740,360]]){
  await size(w,h)
  assert(await p.evaluate(async()=>{
   const card=$('roomLaunch'),box=card.getBoundingClientRect()
   const src=getComputedStyle(card).backgroundImage.match(/url\("([^"]+)"\)/)
   if(!src)return false
   const img=new Image();img.src=src[1];await img.decode()
   return img.naturalWidth>600&&box.left>=0&&box.right<=innerWidth&&box.height>=100&&
    box.bottom<=document.querySelector('.social-tabs').getBoundingClientRect().top&&
    card.scrollWidth<=card.clientWidth+1&&card.scrollHeight<=card.clientHeight+1
  }))
  await snap('lake')
 }
 await size(390,844)
 await p.locator('#roomLaunch').tap({position:{x:300,y:42}})
 await p.waitForSelector('#cityList [data-code="370100"]')
 for(const [w,h] of [[320,568],[390,844],[740,360]]){
  await size(w,h);await snap('city-pick')
  assert(await p.evaluate(()=>$('cityConfirm').getBoundingClientRect().bottom<=innerHeight&&$('citySheet').scrollWidth<=innerWidth))
 }
 await size(390,844)
 await p.fill('#cityQuery','济南')
 await p.tap('#cityList [data-code="370100"]')
 await snap('city-ready')
 await p.tap('#cityConfirm')
 await p.waitForSelector('#ntLog :text("还没有消息")')
 await snap('city-chat')
 await p.tap('#citySwitch')
 await p.waitForSelector('#cityList button')
 await p.tap('#cityLeave')
 await p.tap('#cityConfirm')
 await p.waitForFunction(()=>!data.city&&$('citySheet').hidden)
 assert(!await p.isVisible('#roomInbox'))
 // A slow city list must not erase the search typed while it is loading.
 await p.evaluate(()=>{
  const send=rpc
  rpc=async(...args)=>{
   if(args[0]==='cityList'){
    rpc=send
    await new Promise(resolve=>window.releaseCities=resolve)
   }
   return send(...args)
  }
 })
 await p.tap('#roomLaunch')
 await p.waitForFunction(()=>!!window.releaseCities)
 await p.fill('#cityQuery','济南')
 await p.evaluate(()=>window.releaseCities())
 await p.waitForSelector('#cityList [data-code="370100"]')
 assert.equal(await p.inputValue('#cityQuery'),'济南')
 assert.equal(await p.locator('#cityList button').count(),1)
 await p.tap('#cityList [data-code="370100"]')
 await p.tap('#cityConfirm')
 await p.waitForSelector('#ntLog :text("还没有消息")')
 await p.tap('#citySwitch')
 await p.waitForSelector('#cityList button')
 await p.evaluate(()=>demoBack())
 assert(await p.isVisible('#ntRoom')&&!await p.isVisible('#citySheet'))
 assert.equal(await p.innerText('#ntTitle'),'附近热聊')
 await p.tap('#ntBack')
 await p.waitForSelector('#topicStart')
 for(const [w,h] of [[320,568],[360,740],[361,740],[390,844]]){
  await size(w,h);await snap('topics')
  assert(await p.evaluate(()=>[...document.querySelectorAll('#topicStart button')].every(b=>b.offsetHeight>=44&&b.getBoundingClientRect().right<=innerWidth)))
 }
 await p.tap('#topicStart button')
 assert((await p.inputValue('#postText')).includes('汤面'))
 await p.fill('#areaManual','旧街道')
 await p.tap('#composer .sheettop .btn')
 await p.tap('#openPost')
 assert.equal(await p.inputValue('#areaManual'),'')
 await p.waitForSelector('#restoreArea')
 await snap('restore-area')
 await p.tap('#restoreArea')
 assert.equal(await p.inputValue('#areaManual'),'旧街道')
 await p.fill('#areaManual','')
 await p.fill('#postText','今天的晚霞，值得绕远路回宿舍。')
 // Exercise the image picker and post renderer with local, generated test pixels.
 const png=await p.evaluate(()=>{
  const c=document.createElement('canvas');c.width=600;c.height=300
  const ctx=c.getContext('2d'),sky=ctx.createLinearGradient(0,0,0,235)
  sky.addColorStop(0,'#5c669c');sky.addColorStop(.65,'#ffae92');sky.addColorStop(1,'#ffdc9e')
  ctx.fillStyle=sky;ctx.fillRect(0,0,600,300)
  ctx.fillStyle='#fff9d7';ctx.beginPath();ctx.arc(375,185,38,0,2*Math.PI);ctx.fill()
  for(let layer=0;layer<3;layer++){
   ctx.fillStyle=['#94657b','#644e72','#373451'][layer]
   for(let x=0;x<600;x++)ctx.fillRect(x,190+layer*34+Math.sin(x/76+layer)*32,1,200)
  }
  return c.toDataURL().split(',')[1]
 })
 await p.setInputFiles('#imageInput',{name:'sunset.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')})
 await p.waitForSelector('#composer .social-image')
 await p.fill('#areaManual','长清大学城商业街')
 for(const [width,height] of [[320,360],[320,420],[390,844]]){
  await size(width,height)
  await p.focus('#areaManual');await p.waitForTimeout(320)
  await snap('post-location')
  assert(await p.evaluate(()=>getComputedStyle(areaManual).outlineStyle==='none'&&getComputedStyle(areaOptions).boxShadow!=='none'))
  assert(await p.evaluate(()=>['areaManual','areaCount'].every(id=>{
   const r=document.getElementById(id).getBoundingClientRect()
   return r.width>40&&r.left>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1
  })))
 }
 await p.tap('#postSubmit')
 await p.waitForSelector('#postFeed .post-locality')
 assert.equal(await p.innerText('#postFeed .post-locality'),'发布于：长清大学城商业街')
 await p.waitForSelector('#postFeed .social-image')
 await p.waitForSelector('#toast',{state:'hidden'})
 for(const [width,height] of [[320,640],[390,844],[840,940]]){
  await size(width,height);await snap('discover')
  assert(await p.evaluate(()=>{
   const rect=s=>document.querySelector('#postFeed '+s).getBoundingClientRect()
   const label=rect('.post-locality')
   return label.top>=rect('.social-image').bottom-1&&label.bottom<=rect('.post-actions').top+1&&label.right<=innerWidth
  }))
 }
 await size(390,844)
 await p.locator('#postFeed .post-comment').first().tap()
 await p.waitForSelector('#commentList .feed-empty')
 for(const [w,h] of [[320,360],[390,844],[430,932]]){
  await size(w,h);await snap('comments-empty')
  assert(await p.evaluate(()=>document.querySelector('#commentList .feed-empty').offsetHeight<72&&document.querySelector('#commentForm').getBoundingClientRect().bottom<=innerHeight+1))
 }
 assert(await p.isDisabled('#commentForm button'))
 await p.fill('#commentText','晚霞好美')
 await p.tap('#commentForm button')
 await p.waitForSelector('.comment-row')
 await p.tap('.comment-row p')
 assert(await p.isVisible('#commentSheet'))
 if(await p.evaluate(()=>!!data.socialSignals)){
  await p.waitForSelector('#replyTarget')
  for(const [w,h] of [[320,360],[390,844],[430,932]]){
   await size(w,h);await snap('reply')
   assert(await p.evaluate(()=>document.activeElement===commentText&&commentForm.getBoundingClientRect().bottom<=innerHeight+1&&commentList.clientHeight>0))
  }
  await p.tap('#replyTarget button')
 }else assert.equal(await p.locator('.reply-link').count(),0)
 await p.evaluate(()=>demoBack())
 await p.waitForSelector('#commentSheet',{state:'hidden'})
 await p.tap('#postFeed .post-comment')
 await p.waitForSelector('.comment-row')
 await p.tap('.comment-row .delete-comment')
 await p.tap('#yes')
 await p.waitForSelector('#commentList .feed-empty')
 await p.tap('#commentSheet .sheettop button')
 await size(390,844)
 await p.tap('#postFeed .post-menu summary')
 await p.waitForSelector('#postFeed .post-menu[open]')
 await snap('post-actions')
 await p.tap('#postFeed .post-like')
 assert.equal(await p.getAttribute('#postFeed .post-like','aria-pressed'),'false')
 await p.locator('#postFeed .post-comment').first().tap()
 await p.waitForSelector('#commentList .feed-empty')
 for(const [w,h] of [[320,360],[390,844],[430,932]]){
  await size(w,h);await snap('comments-empty')
  assert(await p.evaluate(()=>document.querySelector('#commentList .feed-empty').offsetHeight<72&&document.querySelector('#commentForm').getBoundingClientRect().bottom<=innerHeight+1))
 }
 await p.tap('#commentSheet .sheettop button')
 await size(390,844)
 await p.tap('#postFeed .post-menu summary')
 await p.tap('#postFeed .post-text')
 assert.equal(await p.locator('.post-menu[open]').count(),0)
 assert.equal(await p.locator('#postFeed .social-post').count(),1)
 await tab('messages')
 await p.waitForSelector('.conversation-row .chat-entry')
 for(const [width,height] of [[320,640],[390,844],[600,900]]){
  await size(width,height);await snap('messages')
 }
 await size(390,844)
 await p.locator('.conversation-row .chat-entry').first().dispatchEvent('contextmenu')
 await p.waitForSelector('#conversationMenu.show')
 await snap('d-conversation')
 await p.touchscreen.tap(30,100)
 assert(!await p.isVisible('#conversationMenu'))
 await p.tap('.conversation-row .chat-entry')
 await p.waitForSelector('#thread :text("历史私聊")')
 await p.locator('#thread .bubble').first().dispatchEvent('contextmenu')
 await p.waitForSelector('#messageMenu.show')
 await snap('d-message')
 await p.evaluate(()=>demoBack())
 await p.tap('#chatMore');await p.tap('#report')
 await p.tap('#reason input[value="骚扰"]')
 await p.tap('#reason input[value="诈骗"]')
 await p.fill('#reportNote','测试草稿')
 await snap('d-report')
 await p.evaluate(()=>demoBack())
 await p.evaluate(()=>$('report').click())
 assert(await p.isChecked('#reason input[value="诈骗"]'))
 assert.equal(await p.inputValue('#reportNote'),'测试草稿')
 await p.evaluate(()=>demoBack())
 await p.fill('#msg','周末一起去图书馆吗？')
 for(const [width,height] of [[320,380],[390,844]]){
  await size(width,height);await snap('chat')
 }
 await p.evaluate(()=>demoBack())
 await tab('me')
 for(const [width,height] of [[320,640],[390,720],[390,844]]){
  await size(width,height);await snap('me')
  assert(await p.evaluate(()=>{
   const name=$('myName'),previous=name.textContent
   name.textContent='长昵称与会员标识同时出现'
   const gap=$('editMyProfile').getBoundingClientRect().left-$('myTier').getBoundingClientRect().right
   name.textContent=previous
   return gap>=6
  }),'long name overlaps edit button')
  // A tap between the identity and the right edge must not open the sheet.
  const row=await p.locator('#myProfile').boundingBox()
  await p.touchscreen.tap(row.x+row.width-6,row.y+row.height-8)
  assert.equal(await p.isVisible('#profileSheet'),false,'profile opened from whitespace')
  for(const target of ['#myName','#myTier','#ntNumber','#myStats']){
   await p.tap(target)
   assert.equal(await p.isVisible('#profileSheet'),false,'profile opened from '+target)
  }
  const face=p.getByRole('button',{name:'查看个人主页',exact:true})
  assert.equal(await face.getAttribute('id'),'myFace')
  await face.tap()
  await p.waitForSelector('#profileSheet.show .profile-top')
  await snap('self-profile')
  await p.tap('#profileSheet .sheettop button')
  await p.waitForSelector('#profileSheet',{state:'hidden'})
  await p.tap('#editMyProfile')
  await p.waitForSelector('#profileSettings.show')
  assert.equal(await p.isVisible('#profileSheet'),false)
  await p.tap('#closeMyProfile')
  await p.waitForSelector('#profileSettings',{state:'hidden'})
 }
 await size(390,844)
 await p.tap('#bindLaunch')
 await p.tap('#ntGender input[value="♂"]')
 assert.equal(await p.evaluate(()=>dValue('ntGender')),'♂')
 await p.tap('#ntGender input[value=""]')
 await snap('d-bind')
 await p.tap('#ntBack')
 await p.tap('#opsLaunch')
 await p.waitForSelector('#ntOps h1')
 for(const [width,height] of [[320,640],[390,844],[760,960],[761,960],[768,960],[1080,960],[1081,960],[1440,960]]){
  await size(width,height);await snap('ops')
 }
 await size(390,844)
 await p.tap('#ntOps [data-act="tab"][data-key="5"]')
 await p.waitForSelector('#ntOps :text("业务容量")')
 await p.locator('#ntOps :text("业务容量")').first().scrollIntoViewIfNeeded()
 await snap('storage')
 await p.tap('#ntOps [data-act="tab"][data-key="2"]')
 await p.tap('#ntOps #filter input[value="1"]')
 await size(320,640);await snap('d-members')
 await p.tap('#ntOps #filter input[value="0"]')
 await p.tap('#ntOps [data-act="tab"][data-key="7"]')
 if(await p.isVisible('#ntOps [data-act="merchant"]')){
  await p.tap('#ntOps [data-act="merchant"]')
  for(const [width,height] of [[320,520],[390,844],[1000,850]]){
   await size(width,height);await snap('sky-draft')
   assert(await p.locator('#ntOps .modal').evaluate(m=>m.scrollWidth<=m.clientWidth+1))
  }
  await p.evaluate(()=>demoBack())
  assert(!(await p.isVisible('#ntOps .modal'))&&await p.isVisible('#ntOps main'))
  await p.tap('#ntOps [data-act="merchant"]')
  await p.tap('#ntOps #bizKm input[value="5"]')
  assert(await p.isChecked('#ntOps #bizKm input[value="5"]'))
  await p.fill('#ntOps #bizName','云边咖啡')
  await p.fill('#ntOps #bizPlace','商业街')
  await p.fill('#ntOps #bizPromo','午后时光')
  await p.tap('#ntOps [data-act="saveMerchant"]')
  await p.waitForSelector('#ntOps [data-act="archiveMerchant"]')
  await snap('sky-drafts')
  await p.tap('#ntOps [data-act="archiveMerchant"]')
  await p.waitForSelector('#ntOps :text("恢复")')
 }
 await p.tap('#ntOps [data-act="tab"][data-key="6"]')
 await p.waitForSelector('#ntOps :text("双证书版本")')
 for(const [width,height] of [[320,640],[390,844],[760,940],[761,940],[1080,920],[1081,920],[1440,960]]){
  await size(width,height)
  const view=p.locator('#ntOps main')
  assert(await view.evaluate(el=>el.scrollWidth<=el.clientWidth+1))
  await p.locator('#ntOps :text("双证书版本")').last().scrollIntoViewIfNeeded()
  await snap('rotation')
 }
 await p.close()
 await require('./reliability.cjs')({page,tokens,db,out,report})
 fs.writeFileSync(path.join(out,'report.json'),JSON.stringify({report,failures},null,2))
 console.log('Rendered',report.length,'screens:',out)
 assert.deepEqual(errors,[])
 assert.deepEqual(failures,[])
}
