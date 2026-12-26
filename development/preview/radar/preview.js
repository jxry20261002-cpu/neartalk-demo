// Lab-only density preview. These IDs never enter data.peers or an RPC.
let ntDemo=null,ntPriorView=null
const ntIllustrations=[
 ['a2eee4','242939','197364'],['ffd095','5f322a','f37756'],['b6d5ff','212434','465e93'],['f5b5c7','352137','fff2ed'],['ffe8aa','24212e','393953'],['c0c2ff','44312f','9971cb'],['d0ecc9','ac522e','558358'],['f9b18c','211e28','283452'],['f0c4e3','292437','be465f'],['90dad9','8a4534','e7ac3b']]
function ntIllustratedFace(i){
 const [bg,h,t]=ntIllustrations[i].map(s=>'#'+s), f=[1,3,5,6,8].includes(i), skin=['#ffd4af','#ffdbbf','#eab086','#ffdec3'][i%4],hair=[
 'M20 42L15 32 22 20 17 18Q33 16 39 6L40 14Q64 4 74 20L83 20 78 28Q88 35 79 51L70 39 70 48 57 30 58 43 48 36 39 46 40 36 27 45 28 37 21 53Z',
 'M18 46Q9 11 45 12T81 51Q66 44 61 27Q52 41 25 43L23 56Z',
 'M17 50Q7 21 25 18Q33 5 54 12L63 7 65 12 79 11 76 17Q88 26 79 53L74 37 57 33 52 25Q43 39 28 39L22 53Z',
 'M18 49Q11 12 48 11T82 47L73 53 68 37 64 44 54 43 48 31 48 43 29 44 26 36 22 54Z'
 ][i%4]
 return `<svg xmlns="http://www.w3.org/2000/svg" class="portrait" viewBox="0 0 100 100" aria-hidden="true"><path fill="${bg}" d="M0 0h100v100H0z"/><circle cx="27" cy="25" r="48" fill="#fff" opacity=".18"/><g transform="rotate(${[-5,-10,8,6,-6,7][i%6]} 50 50)">
 ${f?`<path fill="${h}" d="M6 85C24 68-2 8 48 9S76 63 96 84Q62 96 6 85"/>${i===1||i===6?`<circle cx="30" cy="16" r="14" fill="${h}"/><path d="M17 24Q30 13 40 19" stroke="#fff2b7" stroke-width="5" fill="none"/>`:''}`:''}
 <path fill="${t}" d="M4 110Q10 74 41 74H59Q92 75 97 111"/><path fill="#fff" opacity=".74" d="M29 78Q50 69 71 78L59 91 50 84 41 91Z"/>
 <rect x="41" y="61" rx="8" width="18" height="22" fill="${skin}"/><path fill="#c86b56" opacity=".55" d="M41 74q11 10 18 0V64H41Z"/>
 <g fill="${skin}"><circle cx="21" cy="54" r="7"/><circle cx="79" cy="54" r="7"/><rect x="22" y="19" width="56" height="56" rx="25"/></g>
 <path fill="${h}" d="${hair}"/><path fill="none" stroke="#fff" opacity=".13" stroke-linecap="round" stroke-width="4" d="M29 26Q38 18 48 19"/>
 <g fill="#ec8365" opacity=".5"><ellipse cx="32" cy="58" rx="6" ry="3"/><ellipse cx="68" cy="58" rx="6" ry="3"/></g>
 <g fill="#271d28">${[1,7,8].includes(i)?'<path d="M32 52q5-8 10 0m16 0q5-8 10 0" stroke="#312331" fill="none" stroke-width="3" stroke-linecap="round"/>':'<ellipse cx="37" cy="51" rx="2.6" ry="3.8"/><ellipse cx="63" cy="51" rx="2.6" ry="3.8"/>'}</g>
 <path d="M44 61Q50 66 56 61${i%3?'Q51 74 44 61':''}" stroke="#8d433d" fill="${i%3?'#c56050':'none'}" stroke-linecap="round" stroke-width="2"/>
 ${[2,5,9].includes(i)?'<g fill="none" stroke="#34293a" stroke-width="2.5"><circle cx="36" cy="52" r="10"/><circle cx="64" cy="52" r="10"/><path d="M46 51h8M26 51l-7-3m55 3 7-3"/></g>':''}
 ${[0,3,7].includes(i)?'<path d="M16 47C10-5 90-5 84 47" fill="none" stroke="#fff" stroke-width="6"/><g fill="#f8fffd" stroke="#65758c" stroke-width="1.4"><rect x="9" y="41" width="13" height="23" rx="6"/><rect x="78" y="41" width="13" height="23" rx="6"/></g>':''}
 ${[4,8].includes(i)?`<path d="M20 35Q18 7 50 7Q81 7 80 35Z" fill="${i===4?'#ea632e':'#e24965'}"/><rect x="15" y="29" width="69" height="12" rx="5" fill="${i===4?'#ff804d':'#f76a85'}"/><rect x="43" y="31" width="14" height="7" rx="1" fill="white"/>`:''}</g></svg>`
}
function ntPortrait(i){return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(ntIllustratedFace([0,1,2,3,4,5,7,6,9,8][i%10]))}
function ntPreviewSize(n){
 if(!data||activeTab!=='near')return
 if(n&&!ntDemo)ntPriorView=[ntZoom,ntX,ntY,ntPhase,ntStart,ntPicked,$('nearOnline').value,$('nearGender').value]
 ntSheet(false);ntTouches.clear();ntLayoutKey=''
 if(n){
  const names='南星 梨子 阿川 可乐 星屿 小满 阿泽 夏禾 远山 月白 木木 叶子 方糖 小雨 北辰 梧桐 晨光 云朵 阿宁 桃子'.split(' ')
  ntDemo=Array.from({length:n},(_,i)=>({
   id:-2000+i,online:i%5!==2,sector:(i*3)%8,range:[1,5,10,20,5,2,10,20,10][i%9],gender:i%2?'♀':'♂',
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
 $('ntGuide').textContent=n?'仅模拟头像和距离 · 不发消息 · 附近展示设置不变':'上北下南 · 头像自动避让 · 方位看资料卡'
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
  b.append(pic,p.name+' · '+ntDistance(p)+' · '+(p.online?'在线':'离线'))
  b.onclick=()=>{
   if(!ntDemo)return
   ntStart=nearbyPeople(data).findIndex(q=>q.id===p.id);ntPicked=p.id
   ntSheet(false);ntZoomTo(ntZoom);ntRadarDraw()
  }
  return b
 })
 $('people').replaceChildren(...(items.length?items:['暂无符合条件的模拟成员']))
}
