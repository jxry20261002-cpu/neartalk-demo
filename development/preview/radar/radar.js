// Presentation only. Only coarse bands and optional 8-way sectors.
let ntPicked=null, ntStart=0, ntPhase=0, ntLayoutKey=''
const ntOldPref=()=>pref().replace('nt97geo-consent.','nt36geo-consent.')
const ntRing=gender=>gender==='♂'?'blue':gender==='♀'?'pink':'neutral'
function ntAllows50(){return !!data&&data.skyRadius===50&&localStorage.getItem(pref()+'.sky')==='on'}
const ntLimit=()=>ntDemo||ntAllows50()?50:20
const ntRadius=()=>Math.min(ntFilter,ntLimit())
let ntExpiry,ntExpired=false
function ntRefreshRadar(){
 clearTimeout(ntExpiry)
 ntExpired=false
 ntRadarDraw()
 ntExpiry=setTimeout(()=>{
  ntExpired=true;ntRadarDraw()

 },15000)
}
const ntChoices=$('ntRangeBox').querySelectorAll('button')
for(const choice of ntChoices)choice.onclick=()=>ntRange(+choice.dataset.km)
function ntPeers(){
 return ntDemo||geoSharing()&&data.cell&&!ntExpired?nearbyPeople(data):[]
}
const ntTrial=$('ntTrial'),ntDraft=$('ntTrialText'),ntBubble=$('ntTrialBubble')
function ntClearTrial(){
 ntTrial.hidden=true;ntDraft.value='';ntBubble.hidden=true;ntBubble.textContent=''
 ntTrial.querySelector('button').disabled=true
 $('ntHello').hidden=false
}
$('ntHello').onclick=()=>{
 if(!ntDemo)return
 if(!ntDemo.some(q=>q.id===ntPicked))return
 $('ntHello').hidden=true;ntTrial.hidden=false;ntDraft.focus()
}
ntDraft.oninput=()=>{ntTrial.querySelector('button').disabled=!ntDraft.value.trim()}
ntTrial.onsubmit=e=>{
 e.preventDefault()
 if(!ntDemo||ntTrial.hidden||!ntDraft.value.trim())return
 ntBubble.textContent=ntDraft.value.trim();ntBubble.hidden=false
 ntDraft.value='';ntDraft.oninput();ntDraft.focus()
}
const ntDirections=['北','东北','东','东南','南','西南','西','西北']
function ntDistance(p){
 if(!ntDemo&&(p.fix?.uncertain||lowAccuracy||fixFailed))return '定位不准 · 仅供参考'
 const direction=ntDirections[p.sector]
 return (direction?direction+' · ':'')+'约 '+p.range+' 公里内'
}
// Fit individual avatars in the available rectangle. Score seats by coarse
// direction and band, displacing only for collisions. No geographic projection.
function ntPositions(peers){
 const w=ntField.clientWidth,h=ntField.clientHeight,n=peers.length
 if(!n||!w||!h)return []
 let size=n<=5?54:n<=15?48:n<=30?42:n<=50?36:n<=100?30:24
 let seats=[]
 for(;size>=5;size--){
  seats=[]
  const pitch=size+(size<19?5:size<32?8:14),margin=pitch/2
  const nx=Math.floor(w/pitch),ny=Math.floor((h-pitch)/(.91*pitch))+1
  for(let j=0;j<ny;j++){
   const cols=nx-(j%2)
   for(let i=0;i<cols;i++){
    const x=(i-(cols-1)/2)*pitch,y=(j-(ny-1)/2)*.91*pitch
    if(Math.hypot(x,y)<margin+22||Math.abs(x)<margin+30&&y>0&&y<margin+38)continue
    seats.push({x,y})
   }
  }
  if(seats.length>=n)break
 }
 const bands=[1,2,5,10,20,50].filter(d=>d<=ntRadius())
 const slots=[]
 for(const p of peers){
  const a=Number.isInteger(p.sector)&&!p.fix?.uncertain&&!lowAccuracy&&!fixFailed?p.sector*Math.PI/4:p.id*2.399963
  const level=bands.findIndex(d=>d>=p.range)
  const fraction=bands.length===1?.66:.32+.66*level/(bands.length-1)
  const X=Math.sin(a)*(w-size)*fraction/2,Y=-Math.cos(a)*(h-size)*fraction/2
  let best=Infinity,index=0
  for(const [i,q] of seats.entries()){
   const score=(q.x-X)**2+(q.y-Y)**2+(q.penalty||0)
   if(score<best){best=score;index=i}
  }
  const seat=seats.splice(index,1)[0]
  if(!seat)break
  for(const q of seats){
   const sep=(q.x-seat.x)**2+(q.y-seat.y)**2
   q.penalty=Math.max(q.penalty||0,Math.max(0,(w*h/n)*.64-sep))
  }
  slots.push({p,x:50+100*seat.x/w,y:50+100*seat.y/h,size})
 }
 return slots
}
function ntDismiss(){
 ntClearTrial()
 ntPicked=null;ntWindow.inert=$('skyFooter').inert=false
 $('ntContact').scrollTop=0
 $('ntContact').hidden=$('skyBack').hidden=true
 for(const b of $('ntDots').children)b.setAttribute('aria-pressed','false')
}
function ntOpen(id){
 if(!ntPeers().some(q=>q.id===id))return
 if(!ntDemo)return showPeer(id)
 ntPicked=id;ntRadarDraw()
}
function ntRadarDraw(){
 if(!data)return
 const peers=ntPeers(),sharing=!!ntDemo||geoSharing(),waiting=!ntDemo&&sharing&&!data.cell
 const limit=ntLimit(),radius=ntRadius()
 const key=JSON.stringify([radius,lowAccuracy,fixFailed,ntField.clientWidth,ntField.clientHeight,peers.map(p=>[p.id,p.name,p.range,p.sector,p.fix?.uncertain,p.rev,p.face,photos.has(p.id),p.online,p.gender])])
 if(!peers.some(q=>q.id===ntPicked)&&!(ntDemo&&ntPicked===-1))ntPicked=null
 if(ntLayoutKey!==key){
  ntLayoutKey=key
  const slots=ntPositions(peers)
  $('ntDots').replaceChildren(...slots.map(({p,x,y,size})=>{
   const btn=document.createElement('button')
   btn.type='button';btn.className='nt-dot';btn.dataset.id=p.id;btn.dataset.ring=ntRing(p.gender)
   btn.setAttribute('aria-label',p.name+'，'+ntDistance(p)+'，'+(p.online?'在线':'离线'))
   btn.dataset.count=1
   btn.style.width=size+'px';btn.style.fontSize=Math.round(size*.44)+'px';btn.style.left=x+'%';btn.style.top=y+'%'
   btn.classList.toggle('tiny',size<24)
   btn.style.setProperty('--hue',[166,203,38,18,87][Math.abs(p.id)%5])
   btn.classList.toggle('live',!!p.online)
   paintFace(btn,p,p.portrait)
   btn.onclick=()=>ntOpen(p.id)
   return btn
  }))
 }
 for(const btn of $('ntDots').children){
  const pressed=String(ntPicked)===btn.dataset.id
  if(btn.getAttribute('aria-pressed')!==String(pressed))btn.setAttribute('aria-pressed',String(pressed))
 }
 showFixControls()

 show('ntListCount',sharing&&!waiting&&(ntDemo||!ntExpired)?(ntDemo?'模拟 · ':'')+peers.length+' 人 · 在线 '+peers.filter(p=>p.online).length+' 人':'')
 const p=peers.find(p=>p.id===ntPicked)
 const offer=!!ntDemo&&ntPicked===-1
 $('skyShop').hidden=!ntDemo||!peers.length
 $('skyOffer').hidden=!offer
 $('ntContact').setAttribute('aria-label',offer?'商家活动详情':'个人主页')
 $('ntBio').hidden=$('skyPosts').hidden=offer
 $('ntHello').hidden=offer||!ntTrial.hidden
 $('ntContact').hidden=$('skyBack').hidden=!p&&!offer
 $('ntQuiet').hidden=peers.length>0
 $('ntWindow').inert=$('skyFooter').inert=!!p||offer
 $('skyScope').hidden=!peers.length
 $('skyExpand').hidden=!!ntDemo||!sharing||data.skyRadius!==50||ntAllows50()
 $('ntList').classList.toggle('demo',!!ntDemo)
 for(const b of ntChoices){
  b.hidden=+b.dataset.km>limit
  b.setAttribute('aria-pressed',String(+b.dataset.km===radius))
 }
 $('ntScale').hidden=!sharing
 $('ntGuide').hidden=!!ntDemo||!sharing||!(lowAccuracy||fixFailed)
 $('locate').hidden=!!ntDemo
 $('ntBio').disabled=!!ntDemo
 show('dTitle',sharing?'附近筛选':'附近展示')
 show('dKm',radius+' km')
 show('dState',$('nearOnline').checked?'已过滤暂时离线的人':'当前显示全部状态')
 const count=peers.filter(q=>q.online).length
 show('skyOptions',ntDemo?'模拟 · '+peers.length+' 人':!sharing?(data.cell?'停止待确认':'展示已关'):ntExpired?'连接中断':waiting?'定位中':count+' 人在线')
 show('skyScope',(ntX||ntY?'回到我':ntZoom>1?'查看全景':radius+' km 全景')+' · '+peers.length+' 人')
 $('ntField').classList.toggle('quiet',!sharing||waiting||!ntDemo&&ntExpired)
 show('ntTotal',ntDemo?'模拟 · '+peers.length+'人':!sharing?(data.cell?'停展待确认':'展示已关闭'):ntExpired?'连接中断':waiting?'等待定位':'附近 '+peers.filter(q=>q.online).length+' 人在线')
 if(p){
  $('skyPosts').querySelector('p').textContent=['骑车到河边，刚好赶上橘色的晚霞。','周六想去看插画展，有一起的吗？','绕湖散步，发现了一家旧书店。','今天试了新豆子，有淡淡的柑橘味。','还差一位球友，一起来打双打吧！'][(p.id+2000)%5]
  $('ntMini').dataset.ring=ntRing(p.gender)
  paintFace($('ntMini'),p,p.portrait)
  show('ntName',p.name);show('ntDist',ntDistance(p))
  show('ntAbout','模拟用户 · '+p.bio)
  $('ntBio').setAttribute('aria-label','模拟用户 '+p.name)
  return
 }
 if(peers.length)return
 const filtered=!!ntDemo||data.peers.some(q=>q.range)
 const [title,hint,cta,action]=!sharing?
  (localStorage.getItem(ntOldPref())==='on'?
    ['请重新确认附近展示','新增大致方位，离线后最多展示 1 小时','查看说明',toggleGeo]:
    ['看看谁在附近','开启后，附近成员也能看到你的距离档位','开启展示',toggleGeo]):
  !ntDemo&&ntExpired?['正在恢复连接','暂时收不到附近成员的信息','重试',()=>{if(!pending&&!requesting)void sync()}]:
  waiting?['等待大致位置','请检查定位开关和应用权限','重新定位',()=>{if(!locating)locateForSharing()}]:
  filtered?['这个范围还没有人','试试扩大范围或清除筛选','查看全部',()=>{
   $('nearOnline').checked=false;dSelect('nearGender','all');ntRange(ntLimit());renderNearby(data);ntRadarDraw()
  }]:['附近暂时很安静','也可以逛逛大家的动态','去发现',()=>go('discover')]
 show('ntQuietTitle',title);show('ntHint',hint);show('ntTry',cta);$('ntTry').onclick=action
}

// Gestures transform a local display plane. The displayed bands are the server's
// coarse distance buckets; panning never changes the user's search location.
const ntWindow=$('ntWindow'),ntField=$('ntField')
let ntZoom=1,ntX=0,ntY=0,ntFrameView=0,ntFilter=50
function ntRenderView(){
 ntFrameView=0
 if(!ntField.clientWidth)return
 const clamp=(n,len)=>Math.max(-len*ntZoom*.45,Math.min(len*ntZoom*.45,n))
 ntX=clamp(ntX,ntField.clientWidth);ntY=clamp(ntY,ntField.clientHeight)
 ntField.style.transform='translate3d('+ntX+'px,'+ntY+'px,0) scale('+ntZoom+')'
 ntField.style.setProperty('--reverse',1/ntZoom)
 ntField.style.setProperty('--faceScale',Math.min(1,1.55/ntZoom))
 if(data&&activeTab==='near')ntRadarDraw()
}
function ntChange(z,x,y){
 ntZoom=Math.max(1,Math.min(5,z));ntX=x;ntY=y
 if(!ntFrameView)ntFrameView=requestAnimationFrame(ntRenderView)
}
function ntZoomTo(z){ntChange(z,0,0)}
function ntRange(n){
 ntFilter=n;ntZoomTo(1)
 if(data){renderNearby(data);ntRadarDraw()}
}
$('skyScope').onclick=()=>ntZoomTo(ntZoom>1||ntX||ntY?1:2)
const ntTouches=new Map()
let ntOrigin=null,ntMoved=false,ntBlockClick=0,ntPressed=null,ntTap=null
function ntSample(){
 const [a,b=a]=ntTouches.values(),box=ntWindow.getBoundingClientRect()
 return {x:(a.x+b.x-box.left-box.right)/2,y:(a.y+b.y-box.top-box.bottom)/2,
  gap:Math.max(10,Math.hypot(a.x-b.x,a.y-b.y)),zoom:ntZoom,dx:ntX,dy:ntY}
}
ntWindow.addEventListener('pointerdown',e=>{
 if(e.button!==0||ntTouches.size>=2)return
 if(!ntTouches.size){
  ntMoved=false;ntBlockClick=0;ntTap=null;ntPressed=e.target.closest('.nt-dot')
  if(!ntPressed&&!e.target.closest('#ntCenter')){
   let distance=18
   for(const dot of $('ntDots').children){
    const r=dot.getBoundingClientRect()
    if(r.width>=36)continue
    const d=Math.hypot(e.clientX-r.x-r.width/2,e.clientY-r.y-r.height/2)
    if(d<distance){ntPressed=dot;distance=d}
   }
  }
 }
 ntTouches.set(e.pointerId,{x:e.clientX,y:e.clientY})
 // The dot can be replaced mid-pinch when a distance band changes.
 ntWindow.setPointerCapture(e.pointerId)
 if(ntTouches.size===2)ntMoved=true
 ntOrigin=ntSample()
})
ntWindow.addEventListener('pointermove',e=>{
 if(!ntTouches.has(e.pointerId))return
 ntTouches.set(e.pointerId,{x:e.clientX,y:e.clientY})
 const a=ntOrigin,b=ntSample()
 if(!ntMoved&&Math.hypot(b.x-a.x,b.y-a.y)<6)return
 ntMoved=true
 const z=Math.max(1,Math.min(5,a.zoom*b.gap/a.gap))
 ntChange(z,b.x+(a.dx-a.x)*z/a.zoom,b.y+(a.dy-a.y)*z/a.zoom)
})
function ntEnd(e){
 if(!ntTouches.delete(e.pointerId))return
 const tap=!ntMoved&&e.type==='pointerup'&&ntPressed?.isConnected
 ntBlockClick=performance.now()+450
 ntOrigin=ntTouches.size?ntSample():null
 ntTap=tap?ntPressed:null
 ntPressed=null
}
for(const type of ['pointerup','pointercancel','lostpointercapture'])ntWindow.addEventListener(type,ntEnd)
ntWindow.addEventListener('click',e=>{
 // Wait for the browser click so it cannot land on a newly opened row.
 if(e.detail&&performance.now()<ntBlockClick){
  e.stopImmediatePropagation();e.preventDefault()
  const target=ntTap;ntTap=null
  if(target?.isConnected)target.click()
 }
},true)
ntWindow.addEventListener('wheel',e=>{
 if(!e.deltaY)return
 e.preventDefault();ntChange(ntZoom*Math.exp(-.002*e.deltaY),ntX,ntY)
},{passive:false})
if(window.ResizeObserver)new ResizeObserver(ntRenderView).observe(ntWindow)
function ntSheet(open){
 const wide=$('shell').classList.contains('nt-wide')
 $('ntDraw').classList.toggle('opened',wide&&open)
 $('ntShade').hidden=!wide||!open
 $('ntPull').setAttribute('aria-expanded',String(open))
 $('ntList').hidden=wide&&!open
 $('ntRadar').inert=wide&&open
 if(!open){
  $('ntList').scrollTop=0
  if(wide&&$('ntDraw').contains(document.activeElement))$('skyOptions').focus({preventScroll:true})
 }
 $('skyOptions').setAttribute('aria-expanded',String(open))
 if(wide&&open){ntDismiss();$('ntPull').focus({preventScroll:true})}
}
function ntCollapse(){
 if(ntPicked!==null){ntDismiss();return true}
 if($('ntShade').hidden)return false
 ntSheet(false);return true
}
function ntScreen(){
 const wide=activeTab==='near'
 $('shell').classList.toggle('nt-wide',wide)
 ntTouches.clear();ntDismiss();ntSheet(false)
 if(wide&&!$('skyArt'))ntSky()
 if(wide)requestAnimationFrame(ntRenderView)
}
$('ntShade').onclick=ntCollapse
const ntPull=$('ntPull')
let ntPullY=null,ntSwipeEnd=0
ntPull.onpointerdown=e=>{
 ntPullY=e.clientY;ntSwipeEnd=0;ntPull.setPointerCapture(e.pointerId)
}
ntPull.onpointerup=e=>{
 if(ntPullY!==null&&Math.abs(ntPullY-e.clientY)>15){
  ntSheet(e.clientY<ntPullY);ntSwipeEnd=performance.now()+400
 }
 ntPullY=null
}
ntPull.onpointercancel=()=>{ntPullY=null}
ntPull.onclick=e=>{if(!e.detail||performance.now()>ntSwipeEnd)ntSheet($('ntShade').hidden)}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!document.querySelector('.overlay.show')&&!window.fullOpen?.())ntCollapse()})
// Suppress native scroll momentum here so it cannot consume the next tap.
for(const el of [ntWindow,ntPull])el.addEventListener('touchmove',e=>{
 if(e.cancelable)e.preventDefault()
},{passive:false})

const ntOptions=document.createElement('button')
ntOptions.id='skyOptions'
ntOptions.setAttribute('aria-controls','ntDraw')
ntOptions.setAttribute('aria-label','附近人数与快捷操作')
$('status').after(ntOptions)
ntOptions.onclick=()=>ntSheet(!$('ntDraw').classList.contains('opened'))
const ntExpand=document.createElement('button')
ntExpand.id='skyExpand';ntExpand.className='btn';ntExpand.hidden=true
ntExpand.textContent='扩大到 50 公里'
ntExpand.onclick=()=>{
 ntSheet(false)
 ask('扩大附近展示范围？','双方都同意后，50 公里内的成员可以看到你的距离档位和大致方位。停止展示后将恢复 20 公里默认范围。',()=>{
  if(!geoSharing()||data.skyRadius!==50)return
  localStorage.setItem(pref()+'.sky','on')
  ntRange(50);locateForSharing(true)
 },'同意并刷新')
}
const tools=document.querySelector('.nt-tools')
tools.append($('locate'),$('refreshFix'),$('ntDemoToggle'))
$('ntList').prepend($('ntScale'),$('nearFilters'),$('ntGuide'),$('improveFix'),ntExpand,$('ntSizes'),tools)
$('skyShop').onclick=()=>{if(ntDemo){ntPicked=-1;ntRadarDraw()}}
$('skyBack').onclick=$('skyGrip').onclick=ntDismiss
let ntDragStart
$('skyGrip').onpointerdown=e=>{ntDragStart=e.clientY;$('skyGrip').setPointerCapture(e.pointerId)}
$('skyGrip').onpointerup=e=>{if(e.clientY-ntDragStart>36)ntDismiss()}
for(const k of ['locate','improveFix','refreshFix'])$(k).addEventListener('click',()=>ntSheet(false),true)
