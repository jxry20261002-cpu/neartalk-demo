const $=s=>document.querySelector(s),panel=$('#panel'),content=$('#content'),menu=$('#menu'),nav=$('#nav')
const people=%%PEOPLE%%
let anchor=null
function toggleMenu(v){
 menu.setAttribute('aria-expanded',String(v))
 nav.classList.toggle('show',v)
}
function show(id,person){
 toggleMenu(false)
 const legal=['privacy','terms'].includes(id)
 panel.classList.toggle('legal',legal)
 if(id==='profile'){
  const [name,region,about,post]=people[person]
  content.innerHTML='<div class="eyebrow">雷达 · 模拟资料</div><div class="face f'+person+'"></div><h2>'+name+'</h2><p>'+region+'<br>'+about+'</p><div class="sample">最近动态<br>'+post+'</div><small>人物与动态均为示例。网页不会获取位置，也不会向他人发送消息。</small>'
 }else{
  content.replaceChildren(document.getElementById(id).content.cloneNode(true))
 }
 content.querySelector('h2').id='modalTitle'
 if(!panel.open)panel.showModal()
 panel.scrollTop=0
 if(content.querySelector('video'))content.querySelector('video').play().catch(()=>{})
}
function hide(){
 if(panel.open)panel.close()
}
function route(){
 const id=location.hash.slice(1)
 if(id==='private-chat'){
  show('privacy')
  const topic=[...content.querySelectorAll('h3')].find(h=>h.textContent.includes('私聊与安全码'))
  if(topic){topic.focus({preventScroll:true});topic.scrollIntoView({block:'start'})}
 }else if(['privacy','terms'].includes(id))show(id)
 else hide()
}
document.addEventListener('click',e=>{
 const link=e.target.closest('a'),btn=e.target.closest('button')
 if(btn===menu){toggleMenu(!nav.classList.contains('show'));return}
 toggleMenu(false)
 if(link&&['#privacy','#terms','#private-chat'].includes(link.hash)){
  e.preventDefault()
  if(!panel.classList.contains('legal')||!panel.open)anchor=document.activeElement
  if(location.hash===link.hash)route()
  else location.hash=link.hash
  return
 }
 if(!btn)return
 if(btn.dataset.open){anchor=btn;show(btn.dataset.open,btn.dataset.person)}
 if(btn.classList.contains('close'))hide()
 if(btn.hasAttribute('data-to')){
  const h=content.querySelectorAll('h3')[Number(btn.dataset.to)];h.focus({preventScroll:true});h.scrollIntoView({block:'start'})
 }
 if(btn.closest('.choices')){
  for(const b of content.querySelectorAll('.choices button'))b.setAttribute('aria-pressed',String(b===btn))
  $('.sample').innerHTML=btn.textContent==='青岛市'?'有没有看日出的好地方？<br>明早一起去海边吧！':'周末去哪儿骑车？<br>沿大明湖走走，傍晚很舒服。'
 }
})
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&nav.classList.contains('show')){toggleMenu(false);menu.focus()}})
panel.addEventListener('click',e=>{if(e.target===panel)hide()})
panel.addEventListener('close',()=>{
 if(panel.open)return
 content.replaceChildren()
 if(['#privacy','#terms','#private-chat'].includes(location.hash)){
  try{history.replaceState(null,'',location.href.split('#')[0])}catch(e){location.hash=''}
 }
 if(anchor&&anchor.isConnected)anchor.focus({preventScroll:true})
 anchor=null
})
window.addEventListener('hashchange',route)
route()
