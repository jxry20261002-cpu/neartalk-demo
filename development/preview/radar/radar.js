// Presentation only. No location requests, bearings or peer grid coordinates.
let ntPicked=null, ntStart=0, ntPhase=Math.random()*360, ntLayoutKey=''
const ntOldPref=()=>pref().replace('nt36geo-consent.','nt9geo-consent.')
const ntRing=gender=>gender==='♂'?'blue':gender==='♀'?'pink':'neutral'
const ntRadius=()=>ntFilter
let ntExpiry,ntExpired=false
function ntRefreshRadar(){
 clearTimeout(ntExpiry)
 ntExpired=false
 ntRadarDraw()
 ntExpiry=setTimeout(()=>{
  ntExpired=true;ntRadarDraw()
  if(!ntDemo&&data&&geoSharing())$('people').textContent='等待网络连接恢复…'
 },15000)
}
const ntChoices=$('ntRangeBox').querySelectorAll('button')
for(const choice of ntChoices)choice.onclick=()=>ntZoomTo(ntScales[choice.dataset.km])
$('ntMore').onclick=()=>{
 const peers=nearbyPeople(data)
 const shown=new Set([...$('ntDots').children].map(b=>Number(b.dataset.id)))
 const next=peers.findIndex((p,i)=>!shown.has(peers[(ntStart+i)%peers.length].id))
 ntStart=(ntStart+Math.max(1,next))%Math.max(1,peers.length)
 ntPhase=(ntPhase+113)%360
 ntPicked=peers[ntStart]?.id;ntRadarDraw()
}
function ntPeers(){
 return ntDemo||geoSharing()&&data.cell&&!ntExpired?nearbyPeople(data):[]
}
function ntContactById(id,action){
 if(ntDemo)return toast('模拟用户仅用于预览')
 if(ntPeers().some(p=>p.id===id))action(id)
}
$('ntBio').onclick=()=>ntContactById(ntPicked,showPeer)
$('ntHello').onclick=()=>ntContactById(ntPicked,openChat)
function ntPositions(peers){
 const slots=[], start=ntStart%Math.max(1,peers.length)
 // Interleave bands so a crowded inner circle cannot crowd out distant peers.
 const bands=new Map()
 for(let i=0;i<peers.length;i++){
  const p=peers[(start+i)%peers.length], r=p.range<=2?20:p.range<=5?28:p.range<=10?36:43
  if(!bands.has(r))bands.set(r,[])
  bands.get(r).push(p)
 }
 for(let row=0;row<peers.length&&slots.length<9;row++)for(const [r,group] of bands){
  if(slots.length>=9)break
  const p=group[row]
  if(!p)continue
  // Only the distance band matters. Keep 17% of the canvas between touch targets.
  const base=ntPhase-53+slots.length*137.5
  for(let step=0;step<36;step++){
   const a=(base+step*50)*Math.PI/180,x=50+r*Math.cos(a),y=50+r*Math.sin(a)
   if((y>63&&y<75&&Math.abs(x-50)<10))continue
   if(slots.some(q=>Math.hypot(q.x-x,q.y-y)<17))continue
   slots.push({p,x,y});break
  }
 }
 return slots
}
// Keep the selected name at screen scale. Drop the chip if all sides are occupied.
function ntPlaceName(){
 const label=$('ntPickedName'),dot=$('ntDots').querySelector('[aria-pressed=true]')
 label.hidden=true
 if(!dot||!ntWindow.clientWidth)return
 const frame=ntWindow.getBoundingClientRect(),box=dot.getBoundingClientRect()
 const cx=(box.left+box.right)/2,cy=(box.top+box.bottom)/2
 if(cx<frame.left||cx>frame.right||cy<frame.top||cy>frame.bottom)return
 const others=[...$('ntDots').children,$('ntCenter'),$('ntCenter').querySelector('b')]
  .filter(el=>el!==dot).map(el=>el.getBoundingClientRect())
 label.hidden=false
 const w=label.offsetWidth/2,h=label.offsetHeight/2
 for(const [x,y] of [[cx,box.bottom+h],[cx,box.top-h],[box.left-w,cy],[box.right+w,cy]]){
  if(x-w<frame.left||x+w>frame.right||y-h<frame.top||y+h>frame.bottom)continue
  if(others.some(r=>x+w>r.left&&x-w<r.right&&y+h>r.top&&y-h<r.bottom))continue
  label.style.left=x-frame.left+'px';label.style.top=y-frame.top+'px'
  return
 }
 label.hidden=true
}
function ntRadarDraw(){
 if(!data)return
 const peers=ntPeers(),sharing=!!ntDemo||geoSharing(),waiting=!ntDemo&&sharing&&!data.cell
 $('ntCenter').dataset.ring=ntRing(data.me.gender)
 paintFace($('ntSelf'),data.me)
 const key=JSON.stringify([ntStart,ntPhase,ntRadius(),peers.map(p=>[p.id,p.name,p.range,p.rev,photos.has(p.id),p.online,p.gender])])
 if(ntLayoutKey!==key){
  ntLayoutKey=key
  const slots=ntPositions(peers)
  ntRingLabels(slots)
  $('ntLabels').hidden=slots.length>0
  if(!slots.some(q=>q.p.id===ntPicked))ntPicked=slots[0]?.p.id??null
  $('ntMore').hidden=slots.length===peers.length
  $('ntDots').replaceChildren(...slots.map(({p,x,y})=>{
   const btn=document.createElement('button')
   btn.type='button';btn.className='nt-dot';btn.dataset.id=p.id;btn.dataset.ring=ntRing(p.gender)
   btn.setAttribute('aria-label',p.name+'，约 '+p.range+' 公里内，'+(p.online?'在线':'离线'))
   btn.style.left=x+'%';btn.style.top=y+'%'
   btn.style.setProperty('--hue',[166,203,38,18,87][Math.abs(p.id)%5])
   btn.classList.toggle('live',!!p.online)
   paintFace(btn,p,p.portrait)
   btn.onclick=()=>{
    const id=p.id
    if(!ntPeers().some(q=>q.id===id))return
    if(ntPicked===id)return ntContactById(id,showPeer)
    ntPicked=id;ntRadarDraw()
   }
   return btn
  }))
 }
 for(const btn of $('ntDots').children){
  const pressed=String(ntPicked)===btn.dataset.id
  if(btn.getAttribute('aria-pressed')!==String(pressed)){
   btn.setAttribute('aria-pressed',pressed)
   if(pressed)requestAnimationFrame(ntPlaceName)
  }
 }
 show('ntListCount',sharing&&!waiting&&(ntDemo||!ntExpired)?(ntDemo?'模拟 · ':'')+peers.length+' 人':'')
 const p=peers.find(p=>p.id===ntPicked)
 if(p)show('ntPickedName',p.name)
 else $('ntPickedName').hidden=true
 $('ntContact').hidden=!p;$('ntQuiet').hidden=!!p
 $('ntField').classList.toggle('quiet',!sharing||!ntDemo&&ntExpired)
 show('ntTotal',ntDemo?'模拟 · '+peers.length+'人':!sharing?(data.cell?'停展待确认':'展示已关闭'):ntExpired?'连接中断':waiting?'等待定位':'附近 '+peers.filter(q=>q.online).length+' 人在线')
 if(p){
  $('ntMini').dataset.ring=ntRing(p.gender)
  paintFace($('ntMini'),p,p.portrait)
  show('ntName',p.name);show('ntDist','约 '+p.range+' 公里内')
  show('ntAbout',p.bio||(p.online?'在线 · 点头像查看资料':'暂未在线 · 可以留言'))
  $('ntBio').setAttribute('aria-label','查看 '+p.name+' 的资料')
  return
 }
 const filtered=!!ntDemo||data.peers.some(q=>q.range)
 const [title,hint,cta,action]=!sharing?
  (localStorage.getItem(ntOldPref())==='on'?
    ['请重新确认附近展示','离线后，距离档位最多展示 1 小时','查看说明',toggleGeo]:
    ['看看谁在附近','开启后，附近成员也能看到你的距离档位','开启展示',toggleGeo]):
  !ntDemo&&ntExpired?['正在恢复连接','暂时收不到附近成员的信息','重试',()=>{if(!pending&&!requesting)void sync()}]:
  waiting?['等待大致位置','请检查定位开关和应用权限','重新定位',()=>{if(!locating)locateForSharing()}]:
  filtered?['这个范围还没有人','试试扩大范围或清除筛选','查看全部',()=>{
   $('nearOnline').value=$('nearGender').value='all';ntZoomTo(1);renderNearby(data);ntRadarDraw()
  }]:['附近暂时很安静','也可以逛逛大家的动态','去发现',()=>go('discover')]
 show('ntQuietTitle',title);show('ntHint',hint);show('ntTry',cta);$('ntTry').onclick=action
}

// Gestures transform a local display plane. The displayed bands are the server's
// coarse distance buckets; panning never changes the user's search location.
const ntScales={20:1,10:1.19,5:1.53,2:2.12}
const ntLevels=[20,10,5,2],ntWindow=$('ntWindow'),ntField=$('ntField')
let ntZoom=1,ntX=0,ntY=0,ntFrameView=0
function ntRenderView(){
 ntFrameView=0
 const w=ntField.clientWidth
 if(!w)return
 const edge=w*ntZoom*.43
 ntX=Math.max(-edge,Math.min(edge,ntX));ntY=Math.max(-edge,Math.min(edge,ntY))
 ntField.style.transform='translate3d('+ntX+'px,'+ntY+'px,0) scale('+ntZoom+')'
 ntField.style.setProperty('--reverse',1/ntZoom)
 $('ntMinus').disabled=ntZoom<=1
 $('ntPlus').disabled=ntZoom>=ntScales[2]
 ntPlaceName()
}
function ntChange(z,x,y){
 ntZoom=Math.max(1,Math.min(ntScales[2],z))
 ntX=x;ntY=y
 const level=ntZoom>=1.84?2:ntZoom>=1.37?5:ntZoom>=1.11?10:20
 if(ntFilter!==level){
  ntFilter=level;ntStart=0
  for(const choice of ntChoices)choice.setAttribute('aria-pressed',String(+choice.dataset.km===level))
  if(data){renderNearby(data);ntRadarDraw()}
 }
 if(!ntFrameView)ntFrameView=requestAnimationFrame(ntRenderView)
}
let ntFilter=20
function ntZoomTo(z){ntChange(z,0,0)}
function ntStep(dir){
 const i=ntLevels.indexOf(ntRadius())
 ntZoomTo(ntScales[ntLevels[Math.max(0,Math.min(3,i+dir))]])
}
$('ntPlus').onclick=()=>ntStep(1)
$('ntMinus').onclick=()=>ntStep(-1)
$('ntHome').onclick=()=>ntZoomTo(ntZoom)
function ntRingLabels(slots){
 const labels=[]
 for(const [d,r] of [[2,20],[5,28],[10,36],[20,43]]){
  if(d>ntRadius())continue
  for(let i=0;i<24;i++){
   const angle=(-90+i*15)*Math.PI/180,x=50+r*Math.cos(angle),y=50+r*Math.sin(angle)
   if(slots.some(q=>Math.abs(q.x-x)<15&&Math.abs(q.y-y)<11))continue
   if(labels.some(q=>Math.abs(q.x-x)<14&&Math.abs(q.y-y)<8))continue
   const tag=document.createElement('span')
   tag.textContent=d+' km';tag.style.left=x+'%';tag.style.top=y+'%'
   labels.push({tag,x,y});break
  }
 }
 $('ntLabels').replaceChildren(...labels.map(l=>l.tag))
}
const ntTouches=new Map()
let ntOrigin=null,ntMoved=false,ntBlockClick=0,ntPressed=null
function ntSample(){
 const [a,b=a]=ntTouches.values(),box=ntWindow.getBoundingClientRect()
 return {x:(a.x+b.x-box.left-box.right)/2,y:(a.y+b.y-box.top-box.bottom)/2,
  gap:Math.max(10,Math.hypot(a.x-b.x,a.y-b.y)),zoom:ntZoom,dx:ntX,dy:ntY}
}
ntWindow.addEventListener('pointerdown',e=>{
 if(e.button!==0||ntTouches.size>=2)return
 if(!ntTouches.size){
  ntMoved=false;ntBlockClick=0;ntPressed=e.target.closest('.nt-dot')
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
 const z=Math.max(1,Math.min(ntScales[2],a.zoom*b.gap/a.gap))
 ntChange(z,b.x+(a.dx-a.x)*z/a.zoom,b.y+(a.dy-a.y)*z/a.zoom)
})
function ntEnd(e){
 if(!ntTouches.delete(e.pointerId))return
 const tap=!ntMoved&&e.type==='pointerup'&&ntPressed?.isConnected
 ntBlockClick=performance.now()+450
 ntOrigin=ntTouches.size?ntSample():null
 if(tap)ntPressed.click()
 ntPressed=null
}
for(const type of ['pointerup','pointercancel','lostpointercapture'])ntWindow.addEventListener(type,ntEnd)
ntWindow.addEventListener('click',e=>{
 if(e.detail&&performance.now()<ntBlockClick){e.stopImmediatePropagation();e.preventDefault()}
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
 if(!open)$('ntList').scrollTop=0
}
function ntCollapse(){
 if($('ntShade').hidden)return false
 ntSheet(false);return true
}
function ntScreen(){
 const wide=activeTab==='near'
 $('shell').classList.toggle('nt-wide',wide)
 ntTouches.clear();ntSheet(false)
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
