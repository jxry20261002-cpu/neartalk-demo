// Included only in the two-room client. No demo members or pre-filled conversations.
;(()=>{
const headline='附近热聊·长清',halls=['01厅','02厅']
const groups=halls.map(hall=>headline+' '+hall)

// Inline shapes use inherited colors and no IDs, including in carousel copies.
function mascot(tone='#329bde',mini=false){
return `<svg viewBox="0 0 140 130" class="mascot" aria-hidden="true">
<path d="M35 108L18 124 19 99C-10 58 25 20 66 20c39-2 69 28 58 61q-19 46-89 27" fill="${tone}" stroke="#fff" stroke-width="5"/>
<ellipse cx="43" cy="72" rx="7" ry="4" fill="#ffbca3"/><ellipse cx="96" cy="72" rx="7" ry="4" fill="#ffbca3"/>
<path d="M49 53v9M89 53v9M61 69q9 12 17 0" stroke="#233b52" stroke-linecap="round" fill="none" stroke-width="6"/>
${mini?'':'<path d="M12 63Q12 9 70 9T128 68" fill="none" stroke="#254866" stroke-width="9"/><g stroke="#254866" stroke-width="5" fill="#9ddcff"><rect x="4" y="55" width="20" height="36" rx="10"/><rect x="116" y="55" width="20" height="36" rx="10"/></g>'}</svg>`
}
function chatArt(i,compact=false){
 const face=mascot(i?"#95b7ff":"#78caff",compact)
 return compact?face:face+mascot("#ffdb68",true)
}
const cards=[],inboxes=[]
let current=0,opened=false
function select(index){
 current=index
 const theme=index?'sky':'mint'
 $('pages').className=$('ntRotate').className=theme
 Array.from($('pages').children).forEach((button,i)=>button.setAttribute('aria-current',String(i===index)))
}
groups.forEach((name,i)=>{
 const theme=i?'sky':'mint',art=chatArt(i)
 const card=document.createElement('button')
 card.type='button';card.className='local-card '+theme
 card.innerHTML='<span class="chat-art">'+art+'</span><span class="campus-title"><strong>'+headline+'</strong><span class="count-campus" hidden></span></span><span class="nt-room-meta"><span class="hall">'+halls[i]+'</span> · <span class="campus-online"></span></span><span class="campus-copy">正在同步群聊…</span><span class="campus-foot"><span class="faces"></span><span class="enter">进入群聊<svg viewBox="0 0 20 20"><path d="M3 10h13m-5-5 5 5-5 5"/></svg></span></span>'
 card.onclick=()=>window.openRoom(i+1)
 $('deck').append(card)
 const dot=document.createElement('button')
 dot.setAttribute('aria-label','切换至'+name)
 dot.onclick=()=>jump(i)
 $('pages').append(dot)
 const row=document.createElement('button')
 row.type='button';row.className='campus-row'
 row.innerHTML='<span class="campus-icon '+theme+'">'+chatArt(i,true)+'</span><span><strong>'+name+'</strong><span class="summary"></span></span><span><time></time><span class="count-campus" hidden></span></span>'
 row.id=i?'roomInbox2':'roomInbox'
 row.onclick=card.onclick
 bindConversationMenu(row,null,()=>removeRoom(i))
 $('campusInbox').append(row)
 inboxes.push(row)
})
// CAROUSEL
realCards[0].querySelector('.campus-copy').id='ntLatest'
realCards[0].querySelector('.count-campus').id='roomCount'
for(const card of deck.children)cards.push({
 index:card.classList.contains('mint')?0:1,
 badge:card.querySelector('.count-campus'),copy:card.querySelector('.campus-copy'),
 faces:card.querySelector('.faces'),status:card.querySelector('.campus-online')
})
function rotationControl(){
 const b=$('ntRotate')
 b.hidden=reduce.matches
 b.setAttribute('aria-label',paused?'继续轮播':'暂停轮播')
 b.classList.toggle('stopped',paused)
}
$('ntRotate').onclick=()=>{paused=!paused;rotationControl();schedule()}
reduce.addEventListener('change',rotationControl)
rotationControl()
function badge(el,n){
 el.hidden=!n
 el.textContent=n>99?'99+':String(n)
}
// Keep the dismissal scoped to this account and device. Never delete room messages.
const roomKey=(uid,id)=>'nt.room.hidden.'+uid+'.'+id
function restore(id){
 if(!data)return
 localStorage.removeItem(roomKey(data.me.id,id))
 renderConversations()
}
function dismissed(d,room){
 const key=roomKey(d.me.id,room.roomId),until=localStorage.getItem(key)
 if(until===null)return false
 if(room.time<=Number(until))return true
 localStorage.removeItem(key)
 return false
}
function unread(d){
 return d.rooms?d.rooms.reduce((n,r)=>n+(dismissed(d,r)?0:r.unread),0):d.roomUnread||0
}
function removeRoom(i){
 const room=data?.rooms?.[i],owner=data?.me.id
 if(!room)return
 ask('删除群聊会话',groups[i]+' 将从本机消息列表移除。群消息会保留，收到新消息或从发现页进入时会重新显示。',()=>{
  if(data?.me.id!==owner)return
  localStorage.setItem(roomKey(owner,room.roomId),String(room.time||0))
  renderConversations()
  const n=(data.dmUnread??data.peers.reduce((v,p)=>v+p.unread,0))+unread(data)
  $('unreadBadge').hidden=!n;show('unreadBadge',n>99?'99+':n)
  toast('已从消息列表移除')
 },'删除会话')
}
function filter(contacts,query){
 let shown=false
 inboxes.forEach((row,i)=>{
  row.hidden=contacts||!!(data?.rooms?.[i]&&dismissed(data,data.rooms[i]))||![groups[i],groups[i].replace(' ',''),'附近群聊'+halls[i]].some(term=>term.includes(query.trim()))
  if(!row.hidden)shown=true
 })
 return shown
}
function update(d){
 if(!d.rooms)return
 const people=new Map([d.me,...d.peers].map(p=>[p.id,p]))
 for(const room of d.rooms){
  const i=room.roomId-1,row=inboxes[i]
  if(!row)continue
  const last=room.preview,author=people.get(last?.id)
  const text=author?(author.id===d.me.id?'我':author.name)+'：'+last.text.replace(/\s+/g,' '):'和大家打个招呼吧'
  badge(row.querySelector('.count-campus'),room.unread)
  row.querySelector('.summary').textContent=text
  row.querySelector('time').textContent=room.time?new Date(room.time).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}):''
  for(const c of cards){
   if(c.index!==i)continue
   badge(c.badge,room.unread)
   c.copy.textContent=text
   c.status.textContent=room.online?room.online+' 人在线':'等你来聊'
   const active=room.faces.map(id=>people.get(id)).filter(Boolean)
   while(c.faces.children.length>active.length)c.faces.lastChild.remove()
   active.forEach((p,k)=>paintFace(c.faces.children[k]||c.faces.appendChild(document.createElement('span')),p))
   c.faces.hidden=!active.length
  }
 }
}
function preferActive(){
 if(!data?.rooms||paused||held||focused||manualUntil>Date.now()||opened)return
 const rooms=data.rooms.filter(x=>x.preview&&!dismissed(data,x))
 const best=rooms.sort((a,b)=>Number(!!b.unread)-Number(!!a.unread)||b.time-a.time)[0]
 if(best){
  select(best.roomId-1)
  display(best.roomId,'instant')
 }
}
window.ntCampus={preferActive,groups,filter,update,restore,unread,overlay(on){opened=on;schedule()}}
})()
