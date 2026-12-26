const $=s=>document.querySelector(s), tabs=['附近','发现','消息','我的']
let tab=0,selected=1,range=5,room=1,show=true,old=false,postFilter=0,chatFilter=0
const ring=(id,active=true)=>`<span class="face ${[1,3,5,6,8].includes(id)?'pink':'blue'}">${portrait(id)}${active?`<i class="dot ${id===5||id===9?'away':''}"></i>`:''}</span>`
const rooms=()=>`附近热聊·长清 ${String(room).padStart(2,'0')}厅`
const contact=(i)=>`<button data-act="person:${i}" class="contact">${ring(i)}<div><strong>${names[i]}</strong><small>${bios[i]}</small></div>${icon('arrow',16)}</button>`
const mast=()=>`<header><b>${logo()}NearTalk</b>${tab===3?`<button data-act="设置">${icon('gear',23)}</button>`:`<span class="online"><i></i>32 人在线</span>`}</header>`
const title=(t,action,extra='')=>`<div class="title"><h1>${t}${extra}</h1>${action}</div>`
const nav=()=>`<nav>${tabs.map((t,i)=>`<button data-act="tab:${i}" class="${tab===i?'on':''}"><span>${icon(['near','discover','messages','me'][i],24)}${i===2?'<b class="badge">5</b>':''}</span>${t}</button>`).join('')}</nav>`
function radar(){
 const points=[[69,32],[24,25],[46,12],[27,63],[80,67],[47,79],[13,43],[87,45],[66,85]]
 const people=points.slice(0,range===2?4:range===5?7:9)
 if(selected>people.length)selected=1
 return `<div class="gutter">${title('社交雷达',`<button data-act="pause" class="soft">${icon(show?'pause':'near',15)}${show?'暂停展示':'开启展示'}</button>`)}
 <div class="hint"><i class="dot ${show?'':'away'}"></i>${show?'展示中 · 仅显示大致距离':'展示已关闭'}</div></div>
 <div class="orbit"><div class="disc"><div class="grid"></div>${[94,72,49,27].map(w=>`<div class="circle" style="width:${w}%"></div>`).join('')}
 <div class="sweep"></div><div class="sparkles">✦</div><div class="me">${portrait(0)}<b>我</b></div>
 ${people.map(([x,y],k)=>`<button class="point ${k+1===selected?'chosen':''}" data-act="select:${k+1}" style="left:${x}%;top:${y}%">${ring(k+1)}${k+1===selected?`<strong>${names[k+1]}</strong>`:''}</button>`).join('')}
 </div></div>
 <div class="gutter lower"><div class="range">${[2,5,10,20].map(n=>`<button data-act="range:${n}" class="${n===range?'current':''}">${n} km</button>`).join('')}</div><button class="recenter" data-act="select:1">${icon('target',21)}</button></div>
 <div class="selected gutter"><button data-act="person:${selected}">${portrait(selected)}<div><strong>${names[selected]}</strong><span>约 ${selected<3?2:Math.min(range,selected<8?5:10)} 公里内</span><small>${bios[selected]}</small></div></button><button class="primary" data-act="打招呼">${icon('send',16)}打招呼</button></div>
 <button class="drawer" data-act="list">附近列表 <small>${people.length} 人</small>${icon('arrow',16)}</button>`
}
function discover(){
 let id=postFilter?3:1
 return `<div class="gutter">${title('发现',`<button data-act="发布动态" class="primary">${icon('plus',17)}发布</button>`)}
 <div class="hero r${room}"><button data-act="进入群聊"><b>附近热聊·长清</b><small>0${room} 厅　·　${room===1?18:14} 人在线</small><span>进入群聊 ${icon('go',16)}</span></button>
 <button data-act="room" aria-label="切换群聊">${mascot(room===1?'#38dfbf':'#95b7ff')}${mascot('#ffdb68',true)}<em>✦</em></button></div>
 <div class="dots"><i class="${room===1?'focus':''}"></i><i class="${room===2?'focus':''}"></i></div>
 <div class="filters">${['全部动态','我的关注'].map((s,i)=>`<button class="${postFilter===i?'current':''}" data-act="posts:${i}">${s}</button>`).join('')}</div>
 <article><div class="author"><button data-act="person:${id}">${portrait(id)}<div><b>${names[id]}</b><small>12 分钟前 · 长清大学城</small></div></button><button data-act="更多操作">${icon('more')}</button></div>
 <p>${postFilter?'跑完三公里，刚好碰上这片晚霞。':'今天的晚霞，值得绕远路回宿舍。'}</p>
 <button class="picture" data-act="picture">${sunset()}</button>
 <div class="social"><span>${icon('pin',15)}操场</span><button data-act="like">${icon('heart',19)}<b>36</b></button><button data-act="评论">${icon('messages',19)} 8</button></div></article>
 <div class="author"><button data-act="person:2">${portrait(2)}<div><b>林川</b><small>28 分钟前 · 长清大学城</small></div></button><button data-act="更多操作">${icon('more')}</button></div><p>明天傍晚的羽毛球，有人一起吗？</p></div>`
}
const chats=[['附近热聊·长清 01厅','星野：有人去操场夜跑吗？','20:16',3],['小满','那我们明天图书馆见！','20:12',2],['林川','[图片]','19:56'],['阿梨','语音 · 12″','18:30'],['附近热聊·长清 02厅','小鱼：周末一起去拍照吧','昨天'],['许一','收到，球场见！','昨天'],['星野','晚安，下次一起去。','周四']]
function rows(q=''){
 if(chatFilter)return names.map((n,i)=>i&&n.includes(q)?contact(i):'').join('')||'<p>暂无匹配的联系人</p>'
 return chats.map(([n,msg,time,num],i)=>!n.includes(q)?'':`<button data-act="${n}" class="chat"><span class="chatface">${i===0||i===4?`<span class="roomicon r${i===0?1:2}">${mascot(i?'#95b7ff':'#38dfbf',true)}</span>`:ring(i>4?i-1:i)}</span><div><strong>${n}</strong><small>${i===3?icon('sound',16):''}${msg}</small></div><aside>${time}${num?`<b class="badge">${num}</b>`:''}</aside></button>`).join('')||'<p>暂无匹配的会话</p>'
}
function messages(){
return `<div class="gutter">${title('消息',`<button data-act="消息提醒" class="soft">${icon('bell',15)}提醒已开启</button>`)}
<label class="search">${icon('search',18)}<input type="search" placeholder="搜索群名、昵称或 NT 号"></label>
<div class="filters">${['会话','联系人'].map((s,i)=>`<button class="${chatFilter===i?'current':''}" data-act="chats:${i}">${s}</button>`).join('')}</div><div id="rows">${rows()}</div></div>`
}
const actions=[['near','附近展示'],['bell','消息提醒'],['shield','账号与安全'],['people','黑名单'],['gear','检查更新']]
function mine(){
return `<div class="gutter"><div class="who"><button data-act="person:0" aria-label="查看个人主页">${portrait(0)}</button><div><h1>阿屿</h1><small>NT 100001</small></div><button data-act="编辑资料" class="soft">${icon('edit',15)}编辑资料</button></div>
<p class="bio">${bios[0]}</p><div class="stats"><b>28</b>关注 <span></span><b>46</b>粉丝</div>
<div class="member"><div class="count"><b>${icon('clock',17)}今日免费剩余</b><strong>42:36</strong><div class="progress"></div><small>每天 60 分钟 · 零点恢复</small>${planet()}</div>
<button data-act="会员权益">${icon('crown',18)}月度会员 <span>¥5.9 / 30 天</span><b>查看权益 ${icon('arrow',14)}</b></button></div>
<div class="settings">${actions.map(([ic,label],i)=>`<button data-act="${i===0?'pause':label}">${icon(ic,19)}${label}${i===0?`<span class="switch ${show?'active':''}"></span>`:`<small>${i===1?'已开启':i===4?'概念预览':''}</small>${icon('arrow',15)}`}</button>`).join('')}</div></div>`
}
function render(){
 $('#phone').className=['near','feed','inbox','mine'][tab]
 $('#phone').innerHTML=old?`<img class="old" src="${original[tab]}" alt="现版实际页面">`:`<main>${mast()}${[radar,discover,messages,mine][tab]()}</main>${nav()}`
 $('#tools').innerHTML=`<span>NearTalk · 设计预览</span><button data-act="compare">${old?'返回新方案':'对比现版'}</button>`
 if(old)$('#tools span').textContent='现版 0.9.54 · '+tabs[tab]
 clearTimeout(cycle)
 if(!old&&tab===1&&!matchMedia('(prefers-reduced-motion: reduce)').matches)cycle=setTimeout(nextRoom,6500)
 if($('#rows'))$('input').oninput=e=>$('#rows').innerHTML=rows(e.target.value.trim())
}
let timer,cycle
function nextRoom(){
 if(document.hidden||$('dialog').open||$('main').scrollTop>80){cycle=setTimeout(nextRoom,2500);return}
 room=3-room
 const hero=$('.hero')
 hero.className='hero r'+room
 hero.querySelector('small').textContent=room===1?'01 厅　·　18 人在线':'02 厅　·　14 人在线'
 hero.querySelector('.mascot').outerHTML=mascot(room===1?'#38dfbf':'#95b7ff')
 document.querySelectorAll('.dots i').forEach((dot,i)=>dot.classList.toggle('focus',i===room-1))
 cycle=setTimeout(nextRoom,6500)
}
document.addEventListener('click',e=>{
 let el=e.target.closest('[data-act]');if(!el)return
 const [act,arg]=el.dataset.act.split(':'),i=Number(arg),modal=$('dialog')
 if(act==='close')return modal.close()
 if(act==='person'||act==='picture'||act==='list'){
  modal.innerHTML=`<button data-act="close" aria-label="关闭">${icon('close')}</button>`+(act==='picture'?sunset():act==='list'?'<h2>附近列表</h2>'+names.slice(1,range===2?5:range===5?8:10).map((_,n)=>contact(n+1)).join(''):`<div class="detail">${portrait(i)}<h2>${names[i]}</h2><small>NT ${100001+i}</small><p>${bios[i]}</p></div>`)
  if(!modal.open)modal.showModal()
  return
 }
 if(act==='tab')tab=i
 else if(act==='pause')show=!show
 else if(act==='compare')old=!old
 else if(act==='select')selected=i
 else if(act==='range')range=i
 else if(act==='room')room=3-room
 else if(act==='posts')postFilter=i
 else if(act==='chats')chatFilter=i
 else if(act==='like'){el.querySelector('b').textContent=el.classList.toggle('liked')?37:36;return}
 else{clearTimeout(timer);$('#toast').textContent=act+' · 仅供预览';timer=setTimeout(()=>$('#toast').textContent='',1600);return}
 render()
})
$('dialog').addEventListener('click',e=>{if(e.target===$('dialog'))e.target.close()})
render()
