// Two isolated clients with a real test backend. Only the crowd stress case uses fixture peers.
const assert=require('node:assert/strict')
module.exports=async(a,b)=>{
 await a.waitForSelector('#ntRadar')
 assert.equal(await a.isVisible('#ntMapPanel'),false)
 assert.equal(await a.innerText('#ntQuietTitle'),'看看谁在附近')
 assert.equal(await a.evaluate(()=>window.privateScreen),false)
 await a.waitForTimeout(2600)
 await a.tap('#skyOptions');await a.tap('#ntDemoToggle')
 for(const n of [30,5,15,50,100,200]){
  await a.tap('#skyOptions');await a.tap('#ntSizes button[value="'+n+'"]')
  await a.waitForFunction(()=>[...document.querySelectorAll('.nt-dot img')].every(i=>i.complete&&i.naturalWidth>0))
  assert.equal(await a.evaluate(()=>[...document.querySelectorAll('.nt-dot')].reduce((n,b)=>n+Number(b.dataset.count),0)),n)
  assert.equal(await a.locator('.nt-dot').count(),n)
  assert.equal(await a.locator('.nt-demo-row').count(),0)
  assert(await a.evaluate(()=>!geoSharing()&&!data.cell&&data.peers.every(p=>p.id>0)))
  await a.screenshot({path:'preview-'+n+'.png'})
 }
 await a.locator('.nt-dot').last().tap();const shownName=await a.innerText('#ntName');await a.tap('#skyGrip')
 await a.tap('.nt-dot[aria-pressed="false"] >> nth=0')
 assert.notEqual(await a.innerText('#ntName'),shownName)
 assert.equal(await a.innerText('#ntHello'),'发消息')
 assert.equal(await a.locator('#ntMore').count(),0)
 await a.tap('#ntHello');await a.fill('#ntTrialText','本机模拟');await a.tap('#ntTrial button')
 assert.equal(await a.innerText('#ntTrialBubble'),'本机模拟')
 assert(await a.evaluate(()=>!selected&&!geoSharing()&&data.peers.every(p=>p.id>0)))
 await a.tap('#skyGrip')
 assert.equal(await a.textContent('#ntTrialBubble'),'')
 await a.tap('#skyShop');await a.waitForSelector('#skyOffer')
 assert(!await a.isVisible('#ntHello')&&!await a.isVisible('#skyPosts'))
 await a.tap('#skyGrip');await a.tap('#skyOptions');await a.tap('#ntPull')
 assert(!await a.isVisible('#ntList'))
 await a.tap('#skyOptions');await a.tap('#ntDemoToggle')
 assert.equal(await a.locator('.nt-dot').count(),0)
 assert.equal(await a.evaluate(()=>ntDemo),null)
 assert(!await a.isVisible('#skyShop'))
 console.log('PASS isolated 5 to 200 radar, individual targets, exit without sharing')
 for(const p of [a,b]){
  await p.waitForFunction(()=>!pending&&!requesting)
  await p.evaluate(()=>{
   window.Geo={allowed:()=>true,cancel(){},once(){window.gotCell([3022,12000])}}
   localStorage.setItem(ntOldPref(),'on');ntRadarDraw()
  })
  assert.equal(await p.evaluate(()=>geoSharing()),false)
  assert.match(await p.innerText('#ntQuietTitle'),/重新确认/)
  await p.tap('#ntTry')
  assert.match(await p.innerText('#panelText'),/1 小时/)
  await p.tap('#yes')
  await p.waitForFunction(()=>!!data.cell&&!localStorage.getItem(ntOldPref()))
 }
 await a.bringToFront();await a.waitForFunction(()=>!pending&&!requesting);await a.evaluate(()=>sync())
 await a.waitForSelector('.nt-dot')
 await a.tap('.nt-dot');await a.waitForSelector('#profileBody .profile-top')
 assert.equal(await a.innerText('#profileBody h2'),'林夏')
 await a.waitForSelector('#profilePosts .feed-empty,#profilePosts .social-post')
 assert.equal(await a.innerText('#profileActions .primary'),'发消息')
 await a.tap('#profileSheet .sheettop button')
 assert.equal(await a.evaluate(()=>data.peers.some(p=>p.area)),false)
 assert.equal(await a.evaluate(()=>typeof window.NearMap),'undefined')
 await a.screenshot({path:'radar-pair.png'})
 assert.equal(await a.locator('#near #roomLaunch').count(),0)
 const cdp=await a.context().newCDPSession(a)
 const touch=(type,points=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y],id)=>({x,y,id:id+1}))})
 const center=async selector=>{
  const box=await a.locator(selector).boundingBox()
  return [box.x+box.width/2,box.y+box.height/2]
 }
 const [x,y]=await center('#ntWindow')
 const [ax,ay]=await center('.nt-dot')
 await touch('touchStart',[[ax,ay]])
 await touch('touchMove',[[ax+45,ay+20]])
 await touch('touchEnd')
 await a.waitForFunction(()=>ntX>30)
 assert(!await a.isVisible('#profileSheet'))

 await touch('touchStart',[await center('#skyScope')]);await touch('touchEnd')
 await a.waitForFunction(()=>!ntX&&!ntY)
 await touch('touchStart',[[x-35,y],[x+35,y]])
 await touch('touchMove',[[x-75,y],[x+75,y]])
 await touch('touchEnd')
 await a.waitForFunction(()=>ntZoom>2&&ntRadius()===20)
 assert.equal(await a.evaluate(()=>visualViewport.scale),1)
 await a.tap('#skyOptions');await a.tap('#ntRangeBox [data-km="2"]');await a.tap('#ntRangeBox [data-km="5"]')
 assert.equal(await a.getAttribute('#ntRangeBox [aria-pressed=true]','data-km'),'5')
 await a.tap('#ntRangeBox [data-km="2"]')
 assert.equal(await a.getAttribute('#ntRangeBox [aria-pressed=true]','data-km'),'2')
 await a.tap('#ntRangeBox [data-km="20"]')
 await a.tap('#ntPull');await a.waitForSelector('#ntList',{state:'hidden'});await a.tap('#skyOptions');await a.waitForTimeout(300)
 const [u,v]=await center('#ntPull')
 await touch('touchStart',[[u,v]])
 await touch('touchMove',[[u,v+80]])
 await touch('touchEnd')
 await a.waitForSelector('#ntList',{state:'hidden'})
 await a.tap('#skyOptions');await a.waitForSelector('#ntList');await a.tap('#ntPull')
 await a.waitForSelector('#ntList',{state:'hidden'})
 await b.waitForFunction(()=>!pending&&!requesting);await b.evaluate(()=>sync())
 await b.tap('.nt-dot');await b.tap('#profileActions .primary')
 await b.waitForSelector('#thread :text("历史私聊")')
 await b.tap('#backChats');await b.tap('.nav [data-id="near"]')
 await a.waitForFunction(()=>!pending&&!requesting)
 await a.evaluate(()=>{
  window.savedPeers=data.peers;requesting=true
  data.peers=Array.from({length:30},(_,i)=>({
    name:['南星','乐乐','阿宇','林夏','小满','星野','木木','子言','柚子'][i%9],online:i%4!==1,
    gender:['♂','♀',''][i%3],bio:'周末看展，平时爱骑行。',id:i+100,range:[2,5,10,15,20][i%5]
  }))
  renderNearby(data);ntRefreshRadar()
 })
 try{
  for(const [width,height] of [[320,568],[360,740],[440,900],[390,840]]){
   await a.setViewportSize({width,height})
   await a.waitForFunction(()=>document.querySelectorAll(".nt-dot").length===30,null,{timeout:2500})
   await a.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))))
   assert(await a.evaluate(()=>{
    const r=[...document.querySelectorAll('.nt-dot,#ntCenter')].map(e=>e.getBoundingClientRect())
    const box=$('ntField').getBoundingClientRect()
    return document.documentElement.scrollWidth<=innerWidth&&r.length===31&&r.every((v,i)=>
      v.left>=box.left&&v.right<=box.right&&v.top>=box.top&&v.bottom<=box.bottom&&
      r.slice(i+1).every(t=>Math.hypot(t.x+t.width/2-v.x-v.width/2,t.y+t.height/2-v.y-v.height/2)>(v.width+t.width)/2))
   }))
  }
  assert(await a.evaluate(()=>{
   const dots=[...document.querySelectorAll('.nt-dot')]
   return dots.every(d=>d.dataset.ring===['blue','pink','neutral'][(+d.dataset.id-100)%3]&&
    getComputedStyle(d,'::after').backgroundColor===(d.classList.contains('live')?'rgb(39, 159, 239)':'rgb(145, 158, 168)'))
  }))
  await a.screenshot({path:'radar-crowd.png'})
  const other=a.locator('.nt-dot[aria-pressed=false]').first()
  const next=await other.getAttribute('data-id')
  await other.tap()
  assert.equal(await a.innerText('#profileBody h2'),await a.evaluate(id=>data.peers.find(p=>String(p.id)===id).name,next))
  assert(await a.isVisible('#profileSheet'))
  assert.equal(await a.locator('#ntMore').count(),0)
  await a.tap('#profileSheet .sheettop button');await a.tap('#skyOptions');await a.tap('#ntRangeBox [data-km="2"]')
  assert.equal(await a.locator('.nt-dot').count(),6)
  assert.match(await a.innerText("#ntListCount"),/6 人 · 在线 4 人/)
  assert(await a.evaluate(()=>nearbyPeople(data).every((p,i,a)=>!p.online||i===0||a[i-1].online)))
  assert(await a.evaluate(()=>[...document.querySelectorAll('.nt-dot')].every(b=>b.ariaLabel.includes('2 公里'))))
  await a.tap('#nearOnline');assert(await a.isChecked('#nearOnline'))
  assert.equal(await a.locator('.nt-dot').count(),4)
  await a.tap('#nearOnline');assert(!await a.isChecked('#nearOnline'))
  await a.tap('#ntRangeBox [data-km="20"]');await a.tap('#ntPull')
 }finally{
  await a.evaluate(()=>{requesting=false;data.peers=savedPeers;renderNearby(data);ntRefreshRadar();scrollTo(0,0)})
 }
 for(const p of [a,b]){
  await p.tap('#skyOptions');await p.tap('#locate')
  assert.equal(await p.locator('.nt-dot').count(),0)
  await p.waitForFunction(()=>!data.cell)
 }
 await a.screenshot({path:'radar-off.png'})
 console.log('PASS radar default, two real lab sessions, no grid requests, chat, drag, pinch, recenter, drawer, crowded layout, filters and stop sharing')
}
