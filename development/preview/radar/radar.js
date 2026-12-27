// Presentation only. Only coarse bands and optional 8-way sectors.
let ntPicked=null, ntStart=0, ntPhase=0, ntLayoutKey=''
const ntOldPref=()=>pref().replace('nt97geo-consent.','nt36geo-consent.')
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
 const peers=ntPeers()
 if(!peers.length)return
 ntPicked=peers[(peers.findIndex(p=>p.id===ntPicked)+1)%peers.length].id
 ntRadarDraw()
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
const ntDirections=['北','东北','东','东南','南','西南','西','西北']
function ntDistance(p){
 if(!ntDemo&&(p.fix?.uncertain||lowAccuracy||fixFailed))return '定位不准 · 仅供参考'
 const direction=ntDirections[p.sector]
 return (direction?direction+' · ':'')+'约 '+p.range+' 公里内'
}
// Allocate staggered seats on concentric circles, in CSS pixels before
// inverse scaling. IDs are stable tie breakers, including for coincident cells.
function ntPositions(peers){
 if(!peers.length)return []
 const n=peers.length,w=ntField.clientWidth||300,plane=w*ntZoom
 const maxSize=n<=10?48:n<=20?40:n<=30?34:n<=50?30:n<=100?26:24
 let size=n>30?Math.max(30,maxSize):Math.min(maxSize,Math.floor(w*.17)),seats=[],inner,outer
 for(;size>=8;size--){
  seats=[]
  inner=.075*w+size/2+12
  outer=plane*.475-size/2-4
  const pitch=size+(size<=24?6:10),rows=1+Math.floor((outer-inner)/pitch)
  if(rows<1)continue
  for(let j=0;j<rows;j++){
   const r=rows===1?outer:inner+j*(outer-inner)/(rows-1)
   const cap=Math.floor(Math.PI/Math.asin(pitch/(2*r)))
   for(let i=0;i<cap;i++){
    const a=(i+(j%2)*.5)*2*Math.PI/cap
    seats.push({a,r,x:50+100*r*Math.sin(a)/plane,y:50-100*r*Math.cos(a)/plane})
   }
  }
  if(seats.length>=Math.min(n,30)||(n>30&&seats.length))break
 }
 if(!seats.length)return []
 size=Math.max(8,size)
 const levels=[1,2,5,10,20].filter(d=>d<=ntRadius())
 const allocated=[]
 for(const p of peers){
  const direction=Number.isInteger(p.sector)?p.sector*Math.PI/4:p.id*2.399963
  const idx=levels.findIndex(d=>p.range<=d)
  const radius=inner+(Math.max(inner,Math.min(outer,w*.43-size/2))-inner)*(levels.length===1 ? .5:idx/(levels.length-1))
  let best=Infinity,target
  for(const q of seats){
   const angle=1-Math.cos(q.a-direction)
   if(n>30&&angle>.18&&!q.p)continue
   const score=(q.r-radius)**2+angle*(q.r+radius)**2*.55+(q.p?(size+10)**2*(1+q.members.length*.25):0)
   if(score<best){best=score;target=q}
  }
  if(!target)target=seats[0]
  if(!target.p){
   target.p=p;target.members=[];target.size=size;allocated.push(target)
  }
  target.members.push(p)
  if(n<=30&&seats.length>1)seats.splice(seats.indexOf(target),1)
 }
 return allocated
}
let ntGroup=null
function ntApplyGroup(){
 if(!ntGroup)return
 const current=ntPeers()
 for(const [i,node] of Array.from($('people').children).entries())node.hidden=!ntGroup.has(current[i]?.id)
}
// Keep the selected name at screen scale. Drop the chip if all sides are occupied.
function ntPlaceName(){
 const label=$('ntPickedName'),dot=$('ntDots').querySelector('[aria-pressed=true]')
 label.hidden=true
 if(!dot||dot.classList.contains('cluster')||!ntWindow.clientWidth)return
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
 const key=JSON.stringify([ntStart,ntPhase,ntRadius(),lowAccuracy,fixFailed,ntField.clientWidth,Math.round(ntZoom*10),peers.map(p=>[p.id,p.name,p.range,p.sector,p.fix?.uncertain,p.rev,photos.has(p.id),p.online,p.gender])])
 if(ntLayoutKey!==key){
  ntLayoutKey=key
  const slots=ntPositions(peers)
  ntRingLabels(slots)
  $('ntLabels').hidden=slots.length>0
  if(!peers.some(q=>q.id===ntPicked))ntPicked=slots[0]?.p.id??null
  $('ntMore').hidden=peers.length<2
  $('ntDots').replaceChildren(...slots.map(({p,x,y,size,members})=>{
   const btn=document.createElement('button')
   btn.type='button';btn.className='nt-dot';btn.dataset.id=p.id;btn.dataset.ring=ntRing(p.gender)
   btn.setAttribute('aria-label',p.name+'，'+ntDistance(p)+'，'+(p.online?'在线':'离线'))
   btn.memberIds=new Set(members.map(q=>q.id))
   btn.dataset.count=members.length;btn.style.width=size+'px';btn.style.fontSize=Math.round(size*.44)+'px';btn.style.left=x+'%';btn.style.top=y+'%'
   btn.style.setProperty('--hue',[166,203,38,18,87][Math.abs(p.id)%5])
   btn.classList.toggle('live',!!p.online)
   if(members.length>1){
    btn.textContent=members.length;btn.style.fontSize=members.length>=100?"var(--text-badge)":"var(--text-caption)";btn.classList.add('cluster')
    btn.setAttribute('aria-label','查看这组 '+members.length+' 人')
    btn.onclick=()=>{
     ntGroup=btn.memberIds
     ntApplyGroup();ntSheet(true)
     show('ntListCount','本组 '+members.length+' 人 · 收起返回')
    }
    return btn
   }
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
  const pressed=btn.memberIds.has(ntPicked)
  if(btn.getAttribute('aria-pressed')!==String(pressed)){
   btn.setAttribute('aria-pressed',pressed)
   if(pressed)requestAnimationFrame(ntPlaceName)
  }
 }
 showFixControls()
 ntApplyGroup()
 show('ntListCount',ntGroup?'本组 '+peers.filter(p=>ntGroup.has(p.id)).length+' 人 · 收起返回':sharing&&!waiting&&(ntDemo||!ntExpired)?(ntDemo?'模拟 · ':'')+peers.length+' 人 · 在线 '+peers.filter(p=>p.online).length+' 人':'')
 const p=peers.find(p=>p.id===ntPicked)
 if(p)show('ntPickedName',p.name)
 else $('ntPickedName').hidden=true
 $('ntContact').hidden=!p;$('ntQuiet').hidden=!!p
 $('ntField').classList.toggle('quiet',!sharing||!ntDemo&&ntExpired)
 show('ntTotal',ntDemo?'模拟 · '+peers.length+'人':!sharing?(data.cell?'停展待确认':'展示已关闭'):ntExpired?'连接中断':waiting?'等待定位':'附近 '+peers.filter(q=>q.online).length+' 人在线')
 if(p){
  $('ntMini').dataset.ring=ntRing(p.gender)
  paintFace($('ntMini'),p,p.portrait)
  show('ntName',p.name);show('ntDist',ntDistance(p))
  const age=p.fix?.age
  const last=Number.isInteger(age)?(age?age+' 分钟前更新':'刚刚更新'):'上次位置'
  show('ntAbout',!p.online?'离线 · '+last:age>=4?'在线 · '+last:p.bio||'在线 · 点头像查看资料')
  $('ntBio').setAttribute('aria-label','查看 '+p.name+' 的资料')
  return
 }
 const filtered=!!ntDemo||data.peers.some(q=>q.range)
 const [title,hint,cta,action]=!sharing?
  (localStorage.getItem(ntOldPref())==='on'?
    ['请重新确认附近展示','新增大致方位，离线后最多展示 1 小时','查看说明',toggleGeo]:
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
const ntScales={20:1,10:1.19,5:1.53,2:2.12,1:2.8}
const ntLevels=[20,10,5,2,1],ntWindow=$('ntWindow'),ntField=$('ntField')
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
 $('ntPlus').disabled=ntZoom>=ntScales[1]
 if(data&&activeTab==='near')ntRadarDraw()
 ntPlaceName()
}
function ntChange(z,x,y){
 ntZoom=Math.max(1,Math.min(ntScales[1],z))
 ntX=x;ntY=y
 const level=ntZoom>=2.45?1:ntZoom>=1.84?2:ntZoom>=1.37?5:ntZoom>=1.11?10:20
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
 ntZoomTo(ntScales[ntLevels[Math.max(0,Math.min(4,i+dir))]])
}
$('ntPlus').onclick=()=>ntStep(1)
$('ntMinus').onclick=()=>ntStep(-1)
$('ntHome').onclick=()=>ntZoomTo(ntZoom)
function ntRingLabels(slots){
 const labels=[]
 for(const [d,r] of [[1,13],[2,20],[5,28],[10,36],[20,43]]){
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
 const z=Math.max(1,Math.min(ntScales[1],a.zoom*b.gap/a.gap))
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
 if(!open)$('ntList').scrollTop=0
 if(!open&&ntGroup){ntGroup=null;renderNearby(data);ntRadarDraw()}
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
