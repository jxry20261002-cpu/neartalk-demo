'use strict'
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
module.exports=async({page,tokens,errors})=>{
 const out=process.env.NT_VISUAL_DIR, report=[],failures=[]
 const p=await page(tokens[0],390)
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
  await p.evaluate(async()=>{
   await document.fonts.ready
   await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
  })
  const {width,height}=p.viewportSize(),file=name+'-'+width+'x'+height+'.png'
  const result=await p.evaluate(name=>{
   const query=s=>document.querySelector(s)
   const root=name==='ops'?query('#ntOps').shadowRoot:document
   const rect=el=>{
    const {x,y,width,height}=el.getBoundingClientRect()
    return [x,y,width,height].map(n=>Math.round(n*10)/10)
   }
   const boxes={}
   for(const selector of ['#shell','header','header .brand','#nearNotice','#toast','#ntPull','.page.active .head','.nav','.nav button','#ntRadar','#locate','#chatSearch','#myProfile','#compose','#msg','#voiceBtn','#emojiBtn','#send-chat','.wrap','main','.metrics','.card']){
    const el=root.querySelector(selector)
    if(el&&el.offsetWidth)boxes[selector]=rect(el)
   }
   const issues=[]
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
    const nav=[...document.querySelectorAll('.nav button')].map(rect)
    if(nav.length!==4||nav.some(([x,y,w,h])=>x<0||x+w>innerWidth+1||y+h>innerHeight+1||h<48||Math.abs(w-nav[0][2])>1))issues.push('navigation alignment')
   }
   if(name==='near'||name==='radar'){
    const pull=boxes['#ntPull'],nav=boxes['.nav']
    if(!pull||Math.abs(pull[1]+pull[3]-nav[1])>1)issues.push('drawer / navigation overlap or gap')
    if(boxes['#toast'])issues.push('floating unread notice over radar')
    if(boxes['#nearNotice']&&query('#nearNotice').scrollWidth>query('#nearNotice').clientWidth+1)issues.push('unread text clipped')
    if(name==='radar'){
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
  await p.screenshot({path:path.join(out,file),animations:'disabled',caret:'hide'})
  report.push({file,...result})
  for(const message of result.issues)failures.push(file+' '+message)
 }
 await p.waitForSelector('#ntRadar')
 for(const [width,height] of [[320,568],[320,640],[360,760],[390,844],[430,932],[600,900],[840,940],[740,360]]){
  await size(width,height)
  await snap('near')
 }
 await size(390,844)
 await p.tap('#ntDemoToggle')
 await p.tap('#ntSizes button[value="30"]')
 await p.waitForFunction(()=>document.querySelectorAll('.nt-dot').length===9)
 await snap('radar')
 await tab('discover')
 for(const [width,height] of [[320,640],[390,844],[840,940]]){
  await size(width,height);await snap('discover')
 }
 await tab('messages')
 await p.waitForSelector('.conversation-row .chat-entry')
 for(const [width,height] of [[320,640],[390,844],[600,900]]){
  await size(width,height);await snap('messages')
 }
 await p.tap('.conversation-row .chat-entry')
 await p.waitForSelector('#thread :text("历史私聊")')
 await p.fill('#msg','周末一起去图书馆吗？')
 for(const [width,height] of [[320,380],[390,844]]){
  await size(width,height);await snap('chat')
 }
 await p.evaluate(()=>demoBack())
 await tab('me')
 for(const [width,height] of [[320,640],[390,844]]){
  await size(width,height);await snap('me')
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
 await p.tap('#opsLaunch')
 await p.waitForSelector('#ntOps h1')
 for(const [width,height] of [[320,640],[390,844],[760,960],[761,960],[768,960],[1080,960],[1081,960],[1440,960]]){
  await size(width,height);await snap('ops')
 }
 await p.close()
 fs.writeFileSync(path.join(out,'report.json'),JSON.stringify({report,failures},null,2))
 console.log('Rendered',report.length,'screens:',out)
 assert.deepEqual(errors,[])
 assert.deepEqual(failures,[])
}
