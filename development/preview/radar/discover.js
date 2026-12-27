// One public entry. Older servers include a second room in their sync totals.
;(()=>{
const name='附近热聊',row=document.createElement('button')
row.type='button';row.className='campus-row';row.id='roomInbox'
row.innerHTML='<span class="campus-icon"><svg aria-hidden="true" viewBox="0 0 48 48"><path d="M15 39 5 44l3-10a20 19 0 1 1 7 5"/><path d="M16 23h.1m8 0h.1m8 0h.1" fill="none" stroke-width="4" stroke-linecap="round"/></svg></span><span><strong>附近热聊</strong><span class="summary"></span></span><span><time></time><span class="count-campus" hidden></span></span>'
$('roomLaunch').onclick=row.onclick=()=>window.openRoom()
bindConversationMenu(row,null,removeRoom)
$('campusInbox').append(row)
const current=d=>d?.city&&d.rooms?.find(r=>r.roomId===1)
const roomKey=uid=>'nt.room.hidden.'+uid+'.city.'+data.city.code
function restore(){
 if(!data)return
 localStorage.removeItem(roomKey(data.me.id))
 renderConversations()
}
function dismissed(d,room){
 const key=roomKey(d.me.id),until=localStorage.getItem(key)
 if(until===null)return false
 if(room.time<=Number(until))return true
 localStorage.removeItem(key)
 return false
}
function unread(d){
 const r=current(d)
 return r&&!dismissed(d,r)?r.unread:0
}
function removeRoom(){
 const room=current(data),owner=data?.me.id,city=data?.city?.code
 if(!room)return
 ask('删除群聊会话',name+' 将从本机消息列表移除。群消息会保留，收到新消息或从发现页进入时会重新显示。',()=>{
  if(data?.me.id!==owner||data?.city?.code!==city)return
  localStorage.setItem(roomKey(owner),String(room.time||0))
  renderConversations()
  const n=(data.dmUnread??data.peers.reduce((v,p)=>v+p.unread,0))+unread(data)
  $('unreadBadge').hidden=!n;show('unreadBadge',n>99?'99+':n)
  toast('已从消息列表移除')
 },'删除会话')
}
function filter(contacts,query){
 const room=current(data)
 row.hidden=!data?.city||contacts||!!(room&&dismissed(data,room))||![name,'附近群聊',data.city.name].some(term=>term.includes(query.trim()))
 return !row.hidden
}
function update(d){
 const room=current(d),last=room?.preview
 const author=last&&(last.id===d.me.id?'我':d.peers.find(p=>p.id===last.id)?.name)
 show('cityCaption',d.city?d.city.name+' · 同城聊天':'选择城市，和大家聊聊')
 const n=room?.unread||0
 for(const el of [row.querySelector('.count-campus'),$('roomCount')]){
  el.hidden=!n
  el.textContent=n>99?'99+':String(n)
 }
 row.querySelector('.summary').textContent=author?author+'：'+last.text.replace(/\s+/g,' '):d.city?.name||'选择聊天城市'
 row.querySelector('time').textContent=room?.time?new Date(room.time).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}):''
}
window.ntCampus={filter,update,restore,unread}
})()
