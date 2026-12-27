(()=>{
'use strict'
const overlay=$('ntFull'),log=$('ntLog')
let screen='',generation=0,inFlight=false,refreshQueued=false,previous='',readSeq=0,ackSeq=0
let roomId=1,adminRoom=1
const drafts=new Map(),attempts=new Map()
let backlog=false
const draftKey=()=>data.me.id+':'+roomId
let draftTimer
function storeRoomDraft(){
 clearTimeout(draftTimer)
 if(screen!=='ntRoom'||!data)return
 const key=draftKey(),value=$('ntText').value,attempt=attempts.get(key)
 drafts.set(key,value)
 const clientId=attempt?.text===value.trim()?attempt.clientId:undefined
 window.Lab?.saveDraft?.('r'+roomId,value?JSON.stringify({value,clientId}):'')
}
function restoreRoomDraft(){
 const key=draftKey()
 if(!drafts.has(key)){
  try{
   const {value,clientId}=JSON.parse(window.Lab?.loadDraft?.('r'+roomId)||'{}')
   if(typeof value==='string'&&value.length<=300){
    drafts.set(key,value)
    if(/^[a-f0-9]{32}$/.test(clientId))attempts.set(key,{text:value.trim(),clientId})
   }
  }catch{}
 }
 $('ntText').value=drafts.get(key)||''
}
$('ntText').addEventListener('input',()=>{
 clearTimeout(draftTimer)
 draftTimer=setTimeout(storeRoomDraft,240)
})
document.addEventListener('visibilitychange',()=>{if(document.hidden)storeRoomDraft()})
window.addEventListener('pagehide',storeRoomDraft)
let waitingAction=null,roomMuted=false,roomOnline=null
let pendingTip=0,streamReady=!!window.Lab?.connected?.(),timer=0
$('welcomeUpdate').onclick=()=>Lab.checkUpdate()
window.NativeUpdate={canPublish:()=>false,check:manual=>{if(manual)Lab.checkUpdate()}}
function tip(message){
 clearTimeout(pendingTip)
 $('ntTip').textContent=message
 $('ntTip').hidden=!message
 if(message)pendingTip=setTimeout(()=>{$('ntTip').hidden=true},4500)
}
function el(parent,type,text,fn){
 const n=document.createElement(type);n.textContent=text
 if(fn){n.type='button';n.className='btn';n.onclick=fn}
 parent.append(n);return n
}
function diagnostic(){
 if($('notificationCard').open){
  try{show('ntAlerts',Lab.alertInfo())}catch{show('ntAlerts','可在系统通知设置中检查角标权限')}
 }
}
$('notificationCard').ontoggle=diagnostic
document.querySelectorAll('[data-alert]').forEach(b=>b.onclick=()=>{
 Lab.alertAction(Number(b.dataset.alert));setTimeout(diagnostic,850)
})
let photoTicket=-1,photoDraft=null,photoView=0
const viewer=$('ntPhotoView'),picker=$('ntPhotoFile')
function closePhoto(){
 if(viewer.hidden)return false
 viewer.hidden=true;photoDraft=null;photoView=0
 $('ntPhotoImage').removeAttribute('src')
 $('ntRoom').inert=false
 return true
}
function displayPhoto(src,seq=0){
 photoView=seq
 $('ntPhotoImage').src=src
 $('ntPhotoTitle').textContent=(seq?'群聊图片 · ':'发送到 ')+$('ntTitle').textContent
 $('ntPhotoSend').hidden=!!seq
 $('ntPhotoSend').disabled=false
 $('ntRoom').inert=true;viewer.hidden=false
}
$('ntPhotoClose').onclick=closePhoto
$('ntPhoto').onclick=()=>{
 if(screen!=='ntRoom'||roomMuted||!quotaAvailable())return
 photoTicket=generation;picker.click()
}
picker.onchange=async()=>{
 const file=picker.files[0],ticket=photoTicket
 picker.value='';photoTicket=-1
 if(!file||generation!==ticket)return
 if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>10485760)return tip('请选择 10 MB 内的 JPG、PNG 或 WebP')
 const url=URL.createObjectURL(file)
 try{
  const img=new Image();img.src=url;await img.decode()
  const w=img.naturalWidth,h=img.naturalHeight
  if(ticket!==generation)return
  if(!w||!h||w*h>40000000)throw Error()
  const src=ntCompressPhoto(img,w,h)
  if(!src)throw Error()
  photoDraft={clientId:nonce(),jpeg:src.split(',')[1]}
  displayPhoto(src)
 }catch{if(ticket===generation)tip('图片处理失败，请选择较小的照片')}
 finally{URL.revokeObjectURL(url)}
}
$('ntPhotoSend').onclick=()=>{
 if(!photoDraft||screen!=='ntRoom'||!foreground||document.hidden)return
 if(roomMuted||!quotaAvailable()){closePhoto();updateQuotaUI();return}
 if(waitingAction)return tip('请稍后再发')
 $('ntPhotoSend').disabled=true
 room('photo',photoDraft)
}
function photoMessage(item,m){
 const btn=el(item,'button','查看图片 · '+Math.ceil(m.imageBytes/1024)+' KB',()=>{
  if(!viewer.hidden||waitingAction)return
  operation('room',{roomId,command:'image',seq:m.seq},r=>{
   if(viewer.hidden&&r.roomId===roomId&&r.seq===m.seq&&r.jpeg&&log.querySelector('[data-picture="'+m.seq+'"]'))
    displayPhoto('data:image/jpeg;base64,'+r.jpeg,m.seq)
  })
 })
 btn.className='room-photo';btn.dataset.picture=m.seq
}
function close(){
 closePhoto()
 if(!screen)return false
 storeRoomDraft()
 window.ntCampus?.overlay(false)
 generation++;screen='';overlay.hidden=true;$('shell').inert=false
 $('ntBind').reset();$('ntCode').textContent='';$('ntEmoji').hidden=true
 document.body.style.overflow=''
 // Closing while the room acknowledgement is in flight used to leave the
 // previous unread badge visible until the next full foreground snapshot.
 if(data&&foreground){
  if(!pending&&!requesting)sync()
  else queueRead(120)
 }
 return true
}
function open(which,title,sub=''){
 closePhoto();$('ntPhoto').hidden=true
 if(!data)return
 window.ntCampus?.overlay(true)
 generation++;screen=which;overlay.hidden=false;tip('')
 $('shell').inert=true;document.body.style.overflow='hidden'
 for(const id of ['ntRoom','ntAdmin','ntBind'])$(id).hidden=id!==which
 $('roomHi').style.visibility=which==='ntRoom'?'visible':'hidden'
 show('ntTitle',title);show('ntSub',sub)
 $('ntCode').textContent='';$('ntBind').reset()
 if(which==='ntRoom'){
  restoreRoomDraft()
  backlog=false;$('ntNext').hidden=true;previous='';readSeq=ackSeq=0;log.replaceChildren()
  roomMuted=false;roomOnline=null;updateQuotaUI()
  el(log,'small','正在同步群聊…');room()
 }else if(which==='ntAdmin'){manage('list')}
 else show('ntLogin',data.me.account)
}
window.ntStreamReady=()=>streamReady
window.fullOpen=()=>!!screen
function foldRoomEmoji(){
 if($('ntEmoji').hidden)return false
 $('ntEmoji').hidden=true
 return true
}
window.closeFull=()=>closePhoto()||foldRoomEmoji()||close()
$('ntText').addEventListener('focus',foldRoomEmoji)
$('ntFull').addEventListener('click',e=>{
 if(e.target===viewer||e.target===$('ntPhotoImage'))closePhoto()
 if(!e.target.closest('#ntSmile,#ntEmoji,#ntBack'))foldRoomEmoji()
},true)
window.viewingRoom=()=>screen==='ntRoom'
window.openRoom=(id=1)=>{
 if(!data)return
 if(screen==='ntRoom'&&roomId===id)return
 if(screen)close()
 roomId=id===2?2:1
 window.ntCampus?.restore(roomId)
 open('ntRoom',window.ntCampus?.groups[roomId-1]||'附近群聊 01','正在连接')
}
$('ntBack').onclick=()=>window.closeFull()
if(!$('campusInbox'))$('roomLaunch').onclick=$('roomInbox').onclick=()=>openRoom()
const adminTabs=document.querySelectorAll('#ntGroupAdmin button')
adminTabs.forEach((tab,i)=>tab.onclick=()=>{
 if(inFlight||adminRoom===i+1)return
 adminRoom=i+1
 adminTabs.forEach(t=>t.classList.toggle('selected',t===tab))
 $('ntCases').replaceChildren();$('ntPeople').replaceChildren()
 manage('list')
})
$('adminLaunch').onclick=()=>open('ntAdmin','内测管理','仅管理员可见 · 不涉及真实支付')
$('ntPwd').oninput=()=>passwordHint($('ntPwd'),$('bindRule'))
$('bindLaunch').onclick=()=>{open('ntBind','设置登录密码');$('ntPwd').oninput()}
function counts(n){
 $('roomCount').hidden=!n;show('roomCount',n>99?'99+':n)
 show('roomUnread',n?n+' 条未读':'')
}
window.updateFull=d=>{
 if(window.ntCampus)ntCampus.update(d)
 else counts(d.roomUnread)
 show('ntNumber',d.me.number)
 show('ntAccount','登录账号　'+d.me.account+(d.me.bound?'':' · 请先设置登录密码'))
 $('bindLaunch').hidden=!!d.me.bound
 $('adminLaunch').hidden=!d.me.admin
 if(!window.ntCampus)show('roomCaption','01 · '+(d.peers.filter(p=>p.online).length+1)+' 人在线 · '+(streamReady?'实时连接':'定期同步'))
 if(!backlog&&screen==='ntRoom'&&(d.rooms?.[roomId-1]?.unread??d.roomUnread)&&!inFlight&&readSeq>ackSeq)room()
}
async function operation(op,args,ok){
 const ticket=generation
 if(inFlight){
  if(op==='room'&&!args.command)refreshQueued=true
  else if(!waitingAction)waitingAction=()=>{if(ticket===generation)operation(op,args,ok)}
  else tip('正在处理，请稍后重试')
  return
 }
 inFlight=true
 try{
  await waitIdle()
  if(ticket!==generation)return
  // An older server must reject a second-room operation instead of defaulting to room one.
  const method=args.roomId===2?op+'2':op
  const r=await rpc(method,{...args,target:null,read:null,readThrough:0})
  if(ticket===generation)ok(r)
 }catch(e){
  if(ticket===generation&&op==='bind'&&e===400&&args.pass.length<10)tip('设置未完成，请核对年龄或尝试 10 位以上密码')
  else if(ticket===generation&&args.command==='photo'&&[422,507,426].includes(e))tip(({422:'今天的群聊图片已达 20 张',507:'图片空间暂满，请稍后再发',426:'当前版本暂不支持发送群聊图片'})[e])
  else if(ticket===generation&&args.command==='image'&&e===404)tip('图片已过期或不可见')
  else if(ticket===generation)tip(e===451?'小N助手 · 内容未通过审核，请修改后发送':hints[e]||'暂时无法连接，请重试')
  if(e===401||e===423)location.reload()
 }finally{
  if(ticket===generation&&args.command==='photo'&&photoDraft?.clientId===args.clientId)$('ntPhotoSend').disabled=false
  inFlight=false
  if(waitingAction){
   const next=waitingAction;waitingAction=null;next()
  }
  if(refreshQueued||ticket!==generation){
   refreshQueued=false
   if(screen==='ntRoom')setTimeout(()=>room(),100)
   if(screen==='ntAdmin'&&ticket!==generation)setTimeout(()=>manage('list'),100)
  }
 }
}
$('ntBind').onsubmit=e=>{
 e.preventDefault()
 const pass=$('ntPwd').value
 if(pass!==$('ntPwd2').value)return tip('两次输入的密码不一致')
 if(!passwordHint($('ntPwd'),$('bindRule')))return tip('密码须为 8–80 位，同时包含英文字母和数字')
 operation('bind',{pass,age:Number($('ntAge').value),gender:$('ntGender').value,agree:$('ntAdult').checked,visible:false},()=>{
  data.me.bound=true;close();toast('登录密码已设置，账号为 '+data.me.account)
 })
}
function atEnd(){return log.scrollHeight-log.scrollTop-log.clientHeight<64}
// Both chat surfaces use the same foreground quota. Reading stays available.
function benefits(){
 close()
 go('me')
 $('openMembership').click()
}
$('dmBenefits').onclick=$('roomBenefits').onclick=benefits
window.ntChatState=({allowed,waiting,left,q,active})=>{
 const reason=waiting?'正在确认剩余时长…':'今日时长已用完，零点恢复发送'
 $('quotaExhausted').hidden=allowed
 $('compose').hidden=!allowed
 $('chatComposer').classList.toggle('nt-locked',!allowed)
 if(!allowed&&!$('emojiList').hidden)hideEmoji()
 show('quotaReason',reason)
 if(screen==='ntRoom'){
  const blocked=!allowed||roomMuted
  $('ntText').disabled=$('ntSend').disabled=$('roomHi').disabled=$('ntSmile').disabled=$('ntPhoto').disabled=blocked
  $('roomHi').style.visibility=blocked?'hidden':'visible'
  $('ntCompose').hidden=!allowed
  if(blocked)$('ntEmoji').hidden=true
  $('ntRoomLimit').hidden=allowed
  show('ntRoomReason',reason)
  $('ntText').placeholder=roomMuted?'小N助手 · 群内禁言中':'说点什么…'
  if(roomOnline!==null)show('ntSub',roomOnline+' 人在线 · '+(waiting?'同步中':q.vip?'月度会员':!allowed?'可接收消息':'共享剩余 '+Math.ceil(left/60)+' 分钟'))
 }
 if(q.vip||left>300)quotaWarned=false
 else if(left>0&&!quotaWarned&&active&&(!screen||screen==='ntRoom')){
  quotaWarned=true
  const key='nt.lastQuotaTip.'+data.me.id
  if(localStorage.getItem(key)===q.day)return
  localStorage.setItem(key,q.day)
  const message='今日免费时长仅剩 '+Math.ceil(left/60)+' 分钟，用完仍可收消息'
  if(screen==='ntRoom')tip(message)
  else toast(message)
 }
}
function viewed(){
 if(backlog||screen!=='ntRoom'||document.hidden||!foreground||!atEnd()||!readSeq)return
 window.Lab?.viewed(roomId===2?1000001:0,readSeq)
 if(readSeq>ackSeq&&!inFlight)room()
}
log.onscroll=viewed
function room(command,extra={}){
 if(screen!=='ntRoom'||!foreground||document.hidden)return
 if(command==='send'&&(roomMuted||!quotaAvailable())){updateQuotaUI();return}
 const read=command==='advance'||(!backlog&&atEnd())?readSeq:0
 operation('room',{roomId,command,paged:true,readSeq:read,...extra},r=>{
  if((r.roomId||1)!==roomId)return tip('群聊暂未开放，请稍后再试')
  $('ntPhoto').hidden=!r.roomPhotos
  if(command==='photo'&&photoDraft?.clientId===extra.clientId){
   if(r.photoSeq||r.muted)closePhoto()
   else tip('图片未送达，请稍后重试')
  }
  if(photoView&&!r.messages.some(m=>m.seq===photoView&&m.imageBytes))closePhoto()
  if(read)ackSeq=Math.max(ackSeq,read)
  const advancing=command==='advance'
  backlog=!!r.more;$('ntNext').hidden=!backlog
  if(advancing)window.Lab?.viewed(roomId===2?1000001:0,read)
  if(command==='send'&&!r.muted){
   if(attempts.get(draftKey())?.clientId===extra.clientId)attempts.delete(draftKey())
   if($('ntText').value.trim()===extra.text)$('ntText').value=''
   storeRoomDraft()
  }
  if(command==='report')tip('已提交给管理员')
  roomMuted=!!r.muted;roomOnline=r.online
  data.quota=r.quota;sampleQuota(r.quota);updateQuotaUI()
  if(r.muted&&(command==='send'||command==='photo'))tip('小N助手 · 请勿重复刷屏，已禁言 10 分钟')
  if(command==='send'&&!r.muted)$('ntEmoji').hidden=true
  const key=JSON.stringify(r.messages)
  if(key!==previous){
   const scroll=atEnd()||!previous||command==='send'||command==='photo'
   previous=key;log.replaceChildren()
   if(!r.messages.length)el(log,'small','还没有消息，来打个招呼吧')
   for(const m of r.messages){
    const item=el(log,'article',''),self=m.id===data.me.id
    if(self)item.className='self'
    const sender=self?data.me:data.peers.find(p=>p.id===m.id)
    if(sender)item.append(threadFace(sender,()=>{close();window.openSocialProfile(sender.id)}))
    const top=el(item,'div','')
    if(!self)el(top,'button',m.name,()=>{close();openChat(m.id)})
    el(top,'small',new Date(m.time).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}))
    if(!self)el(top,'button','举报',()=>{if(confirm('将这条消息提交给群管理员？'))room('report',{seq:m.seq})})
    if(m.imageBytes)photoMessage(item,m)
    else el(item,'p',m.text)
   }
   readSeq=r.messages.at(-1)?.seq||0
   if(backlog||advancing)log.scrollTop=0
   else if(scroll)log.scrollTop=log.scrollHeight
  }
  if(!backlog&&readSeq>ackSeq&&atEnd())setTimeout(viewed,200)
 })
}
$('ntNext').onclick=()=>{if(backlog&&!inFlight)room('advance')}
$('ntCompose').onsubmit=e=>{
 e.preventDefault()
 const text=$('ntText').value.trim()
 if(!text)return
 const key=draftKey()
 if(!localStorage.getItem('campus.notice.'+key)){
  if(!confirm('所有受邀成员都能看到群消息，发现页也可能显示预览。请勿公开住址、联系方式和实时行程。确认发送？'))return
  localStorage.setItem('campus.notice.'+key,'1')
 }
 if(attempts.get(key)?.text!==text)attempts.set(key,{text,clientId:nonce()})
 storeRoomDraft()
 room('send',attempts.get(key))
}
$('roomHi').onclick=()=>{if($('ntText').value){tip('已保留正在编辑的内容');return}$('ntText').value='你好 👋';storeRoomDraft();$('ntText').focus()}
$('ntSmile').onclick=()=>{
 const box=$('ntEmoji');box.hidden=!box.hidden
 if(!box.childElementCount)for(const symbol of allEmoji)el(box,'button',symbol,()=>{
  if($('ntText').value.length+symbol.length<=300)$('ntText').value+=symbol
  storeRoomDraft()
 })
}
function manage(command,args={}){
 if(screen!=='ntAdmin')return
 operation('manage',{roomId:adminRoom,command,...args},r=>{
  if(r.code){show('ntCode',r.code);return}
  const cases=$('ntCases'),people=$('ntPeople')
  cases.replaceChildren();people.replaceChildren()
  el(cases,'h3','待处理举报 · '+(r.reports.length+r.cases.length))
  const decide=(item,label,cmd,opts)=>el(item,'button',label,()=>{if(confirm('确认'+label+'？'))manage(cmd,opts)})
  for(const m of r.reports){
   const card=el(cases,'article','')
   el(card,'div',(window.ntCampus?.groups[adminRoom-1]||'群聊')+' · NT'+(100000+m.id)+'　'+m.text)
   for(const [label,op] of [['撤回消息','hide'],['忽略举报','dismiss'],['禁言 10 分钟','mute']])decide(card,label,op,{uid:m.id,seq:m.seq})
  }
  for(const m of r.cases){
   const card=el(cases,'article',''),opts={uid:m.target,reportId:m.id,social:!!m.social}
   el(card,'div','NT'+(100000+m.target)+' · '+m.reason+' '+m.note+(m.content?' · '+m.content:''))
   if(m.social)decide(card,'隐藏被举报内容','remove',opts)
   decide(card,'完成处理','done',opts)
  }
  if(window.ntCampus)el(people,'small','禁言仅限当前群。会员、暂停账号和动态举报适用于整个账号。')
  el(people,'h3','内测成员 · '+r.people.length+' / '+(r.memberLimit||200))
  for(const m of r.people){
   const card=el(people,'article',''),opts={uid:m.id}
   el(card,'div',m.name+' · NT'+(100000+m.id)+(m.vip?' · 会员':''))
   decide(card,m.vip?'取消会员':'开通 30 天会员',m.vip?'free':'vip',opts)
   if(m.id===1)continue
   decide(card,m.muted?'解除禁言':'禁言 10 分钟',m.muted?'unmute':'mute',opts)
   decide(card,m.suspended?'恢复账号':'暂停账号',m.suspended?'resume':'suspend',opts)
  }
 })
}
$('ntInvite').onclick=()=>manage('invite')
// One deadline per foreground view. Bursts cannot postpone the first refresh.
// Direct notifications and the open room can advance an already queued read.
let due=Infinity
function cancelRead(){
 clearTimeout(timer);due=Infinity
}
function queueRead(delay,attempt=0){
 const at=performance.now()+delay
 if(at>=due)return
 cancelRead();due=at
 timer=setTimeout(()=>{due=Infinity;refresh(attempt)},delay)
}
function refresh(attempt=0){
 if(!data||!foreground||document.hidden)return
 if(screen==='ntRoom')room()
 else if(!pending&&!requesting)sync()
 else if(attempt<12)queueRead(150,attempt+1)
}
window.streamEvent=event=>{
 streamReady=event.type!=='down'
 if(event.type==='ready'||!streamReady)window.ntNotifyStatus?.()
 if(!streamReady){cancelRead();return}
 if(event.type==='ready'){
  ntRoomChanged()
  queueRead(selected||screen==='ntRoom'?70:150+Math.floor(Math.random()*1350))
  return
 }
 // The snapshot following ready does not need a second immediate read.
 if(event.type==='unread'&&due!==Infinity)return
 const peer=event.msg?.peer
 if(event.type==='message'&&(peer===0||peer===-1)){
  // Most recipients are outside this room. Fold the whole burst into
  // their next scheduled foreground read instead of polling per event.
  ntRoomChanged()
  if(screen==='ntRoom'&&peer===(roomId===2?-1:0))queueRead(70)
 }else{ntRoomChanged();queueRead(70)}
}
window.addEventListener('pageshow',diagnostic)
const oldStatus=window.ntNotifyStatus
window.ntNotifyStatus=()=>{oldStatus();diagnostic()}
document.addEventListener('visibilitychange',()=>{cancelRead();if(!document.hidden){diagnostic();refresh()}})
setInterval(()=>{if(screen==='ntRoom')room()},4500)
})()

// Keep authentication, account settings, invitations and the operations console private.
;(()=>{
 const fields=['shell','ntFull','ntRoom','ntOps','accountSettings'].map($)
 window.ntScreenPrivacy=()=>{
  const [shell,layer,room,ops,settings]=fields
  const locked=shell.hidden||!ops.hidden||(!layer.hidden&&room.hidden)||settings.classList.contains('show')
  window.Lab?.protectScreen?.(locked)
 }
 const watch=new MutationObserver(window.ntScreenPrivacy)
 for(const el of fields)watch.observe(el,{attributes:true,attributeFilter:['hidden','class']})
 window.ntScreenPrivacy()
})()

window.ntSessionCheck=()=>{if(foreground&&!document.hidden&&!pending&&!requesting)void sync()}

// Insets are physical pixels. Read once on load and accept rotation/cutout changes.
window.ntApplyTopInset=px=>{
 if(!Number.isFinite(px)||px<0)return
 document.documentElement.style.setProperty('--nt-inset',Math.ceil(px/(window.devicePixelRatio||1))+'px')
}
function ntReadInset(){window.ntApplyTopInset(window.Lab?.statusInsetPx?.())}
ntReadInset()
window.addEventListener('resize',ntReadInset)
;(()=>{
 const shell=document.getElementById('shell')
 function syncTop(){
  const white=shell.hidden||shell.classList.contains('chat-screen')||document.querySelector('.account-overlay.show,#ntFull.show')
  const tone=white?0:shell.classList.contains('profile-screen')?1:shell.classList.contains('nt-wide')?2:3
  document.documentElement.dataset.surface=String(tone)
 }
 const watcher=new MutationObserver(syncTop)
 for(const el of [shell,...document.querySelectorAll('.account-overlay,#ntFull')])
  watcher.observe(el,{attributes:true,attributeFilter:['class','hidden']})
 syncTop()
})()

function ntScrollGuard(){document.documentElement.toggleAttribute('data-scrolled',window.scrollY>0)}
window.addEventListener('scroll',ntScrollGuard,{passive:true})
ntScrollGuard()
