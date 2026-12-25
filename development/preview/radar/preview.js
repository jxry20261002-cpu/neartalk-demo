// Lab-only density preview. These IDs never enter data.peers or an RPC.
let ntDemo=null,ntPriorView=null
function ntPortrait(i){
 const bg=['#b2ebe0','#f7d4e4','#f9dfad','#bcd8fe','#c7bdf5','#ffc3af'][i%6]
 const hair=['#332c43','#864c3f','#263544','#674838','#58384a'][i%5]
 const top=['#275d9b','#e66557','#007d71','#844fa6','#ee8725','#276574','#dc587f'][i%7]
 const skin=['#ffdab9','#f4bd93','#ffe1c8','#d6936d'][i%4]
 const style=i%3===0?'M13 33Q9 8 32 8T51 34L46 26Q33 25 25 18L17 31Z':i%3===1?'M12 35Q5 7 30 9Q52 3 52 33L47 31L40 21L37 26L22 24L16 34Z':'M13 34Q7 9 28 10Q32 3 44 13Q55 13 50 35L45 25L40 21L31 24L32 19L17 28Z'
 const glasses=i%4===1?'<g fill="none" stroke="#2f3541" stroke-width="1.6"><circle cx="24" cy="33" r="6"/><circle cx="40" cy="33" r="6"/><path d="M30 33h4"/></g>':''
 const art='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path fill="'+bg+'" d="M0 0h64v64H0z"/>'+
 (i%2?'<path fill="'+hair+'" d="M11 53V28a21 21 0 1 1 42 0v25Z"/>':'')+
 '<path fill="'+top+'" d="M7 67Q8 47 32 47T57 67Z"/><path fill="'+skin+'" d="M26 43h12v8q-6 7-12 0Z"/><circle fill="'+skin+'" cx="32" cy="31" r="17"/><path fill="'+hair+'" d="'+style+'"/><g fill="#352839"><ellipse cx="24" cy="33" rx="1.6" ry="2.3"/><ellipse cx="40" cy="33" rx="1.6" ry="2.3"/></g>'+glasses+
 '<path stroke="#a34b4b" d="M29 40q3 3 6 0" stroke-linecap="round" fill="none" stroke-width="1.6"/></svg>'
 return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(art)
}
function ntPreviewSize(n){
 if(!data||activeTab!=='near')return
 if(n&&!ntDemo)ntPriorView=[ntZoom,ntX,ntY,ntPhase,ntStart,ntPicked,$('nearOnline').value,$('nearGender').value]
 ntSheet(false);ntTouches.clear();ntLayoutKey=''
 if(n){
  const names='南星 梨子 阿川 可乐 星屿 小满 阿泽 夏禾 远山 月白 木木 叶子 方糖 小雨 北辰 梧桐 晨光 云朵 阿宁 桃子'.split(' ')
  ntDemo=Array.from({length:n},(_,i)=>({
   id:-2000+i,online:i%5!==2,range:[2,5,10,20,5,2,10,20,10][i%9],gender:i%2?'♀':'♂',
   name:names[i%20]+(i>=20?' '+(Math.floor(i/20)+1):''),portrait:ntPortrait(i),
   bio:['周末骑行，喜欢看日落','在找一起看展的搭子','一起散步，顺便拍照','咖啡和独立书店','想约一场羽毛球'][i%5]
  }))
  ntPhase=22;ntStart=0;ntPicked=null
  $('nearOnline').value=$('nearGender').value='all'
  ntZoomTo(1)
 }else if(ntDemo){
  ntDemo=null
  const [z,x,y,phase,start,picked,online,gender]=ntPriorView
  $('nearOnline').value=online;$('nearGender').value=gender
  ntChange(z,x,y);ntPhase=phase;ntStart=start;ntPicked=picked;ntPriorView=null
 }
 $('ntDemoToggle').textContent=n?'退出模拟':'模拟预览'
 $('ntDemoToggle').setAttribute('aria-pressed',String(!!n))
 $('ntSizes').hidden=!n
 for(const b of $('ntSizes').children)b.setAttribute('aria-pressed',String(Number(b.value)===n))
 $('ntGuide').textContent=n?'仅模拟头像和距离 · 不发消息 · 附近展示设置不变':'双指缩放 · 拖动查看 · 头像方向仅为示意'
 $('ntHello').hidden=!!n
 renderNearby(data);ntRadarDraw()
}
$('ntDemoToggle').onclick=()=>ntPreviewSize(ntDemo?0:30)
for(const btn of $('ntSizes').children)btn.onclick=()=>ntPreviewSize(+btn.value)
function ntDemoList(){
 $('nearFilters').hidden=false
 const items=nearbyPeople(data).map(p=>{
  const b=document.createElement('button');b.className='nt-demo-row'
  const pic=document.createElement('img');pic.alt='';pic.src=p.portrait
  b.append(pic,p.name+' · '+p.range+' 公里内 · '+(p.online?'在线':'离线'))
  b.onclick=()=>{
   if(!ntDemo)return
   ntStart=nearbyPeople(data).findIndex(q=>q.id===p.id);ntPicked=p.id
   ntSheet(false);ntZoomTo(ntZoom);ntRadarDraw()
  }
  return b
 })
 $('people').replaceChildren(...(items.length?items:['暂无符合条件的模拟成员']))
}
