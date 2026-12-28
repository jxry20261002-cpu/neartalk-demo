(()=>{
'use strict'
const overlay=$('ntFull'),log=$('ntLog')
let screen='',generation=0,inFlight=false,refreshQueued=false,previous='',readSeq=0,ackSeq=0
const roomId=1
const drafts=new Map(),attempts=new Map()
let backlog=false
const draftKey=()=>data.me.id+':city:'+cityCode
let draftTimer
function storeRoomDraft(){
 clearTimeout(draftTimer)
 if(screen!=='ntRoom'||!data)return
 const key=draftKey(),value=$('ntText').value,attempt=attempts.get(key)
 drafts.set(key,value)
 const clientId=attempt?.text===value.trim()?attempt.clientId:undefined
 window.Lab?.saveDraft?.('r'+cityCode,value?JSON.stringify({value,clientId}):'')
}
function restoreRoomDraft(){
 const key=draftKey()
 if(!drafts.has(key)){
  try{
   const {value,clientId}=JSON.parse(window.Lab?.loadDraft?.('r'+cityCode)||'{}')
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
function close(refreshData=true){
 closePhoto()
 if(!screen)return false
 storeRoomDraft()
 generation++;screen='';overlay.hidden=true;$('shell').inert=false
 $('ntBind').reset();$('ntCode').textContent='';$('ntEmoji').hidden=true
 document.body.style.overflow=''
 // Closing while the room acknowledgement is in flight used to leave the
 // previous unread badge visible until the next full foreground snapshot.
 if(refreshData&&data&&foreground){
  if(!pending&&!requesting)sync()
  else queueRead(120)
 }
 return true
}
function open(which,title,sub=''){
 closePhoto();$('ntPhoto').hidden=true
 if(!data)return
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
window.closeFull=()=>dismissPicker()||closePhoto()||foldRoomEmoji()||close()
$('ntText').addEventListener('focus',foldRoomEmoji)
$('ntFull').addEventListener('click',e=>{
 if(e.target===viewer||e.target===$('ntPhotoImage'))closePhoto()
 if(!e.target.closest('#ntSmile,#ntEmoji,#ntBack'))foldRoomEmoji()
},true)
// One foreground fix authorizes a short session. Never change radar visibility.
const cityPanel=$('citySheet')
let cityCode=0,pickerEpoch=0,saving=false,fixTimer,cityTimer,fixing=false
function stopFix(){
 clearTimeout(fixTimer)
 if(fixing)window.Geo?.cancelCity?.()
 fixing=false
}
function dismissPicker(){
 if(cityPanel.hidden)return false
 if(saving)return true
 stopFix();pickerEpoch++;cityPanel.hidden=true
 $('shell').inert=!!screen;overlay.inert=false
 document.body.style.overflow=screen?'hidden':''
 return true
}
function watchCity(city){
 clearTimeout(cityTimer)
 if(!city)return
 cityTimer=setTimeout(()=>{
  if(data?.city!==city)return
  const wasOpen=screen==='ntRoom'
  resetCity(null)
  if(wasOpen){pickCity();show('cityHint','确认已过期，重新定位后可继续聊天。')}
 },Math.max(0,city.remaining-500))
}
function resetCity(city){
 if(screen==='ntRoom')close(false)
 data.city=city;data.rooms=[];data.roomUnread=0;data.roomPreview=null
 ntRoomChanged();watchCity(city);window.ntCampus.update(data);renderConversations()
}
function pickCity(){
 if(!cityPanel.hidden||!data)return
 show('cityTitle',data.city?data.city.name+' · 群聊设置':'加入附近热聊')
 $('cityLeave').hidden=!data.city
 show('cityConfirm',data.city?'重新确认城市':'定位并加入')
 show('cityHint','不授权也可私聊、看动态。')
 $('cityConfirm').disabled=false
 $('shell').inert=true;overlay.inert=true;cityPanel.hidden=false
 document.body.style.overflow='hidden'
}
$('cityCancel').onclick=dismissPicker
cityPanel.onclick=e=>{if(e.target===cityPanel)dismissPicker()}
$('citySwitch').onclick=pickCity
async function setCity(fix){
 if(saving||cityPanel.hidden)return
 const uid=data.me.id
 saving=true;$('cityConfirm').disabled=true
 show('cityHint',fix?'正在确认城市…':'正在退出…')
 try{
  await waitIdle()
  if(uid!==data?.me.id||!foreground||document.hidden)throw 408
  const result=await rpc(fix?'cityJoin':'cityLeave',fix||{})
  if(uid!==data?.me.id||!('city' in result)||!!result.city!==!!fix)throw 409
  resetCity(result.city)
  saving=false;dismissPicker()
  if(fix)window.openRoom()
  else toast('已退出附近热聊')
 }catch(e){
  if(e===409&&data?.me.id===uid){resetCity(null);$('cityLeave').hidden=true}
  show('cityHint',e===429?'操作频繁，请稍后重试':e===409?'未能确认所在城市，可能靠近市界。请稍后再试。':'暂时无法连接，请重试。')
 }finally{
  saving=false;$('cityConfirm').disabled=false;queueRead(100)
 }
}
$('cityLeave').onclick=()=>{stopFix();setCity(null)}
window.ntCityFix=(epoch,fix)=>{
 if(!fixing||epoch!==pickerEpoch||cityPanel.hidden)return
 stopFix();$('cityConfirm').disabled=false
 if(!fix||!foreground||document.hidden){
  show('cityHint','未获取到可用位置。请检查定位权限和信号后重试。')
  return
 }
 setCity(fix)
}
$('cityConfirm').onclick=()=>{
 if(saving||fixing)return
 const epoch=++pickerEpoch
 fixing=true;$('cityConfirm').disabled=true;show('cityHint','正在获取一次位置…')
 fixTimer=setTimeout(()=>window.ntCityFix(epoch,null),25000)
 try{window.Geo.cityOnce(epoch)}catch{window.ntCityFix(epoch,null)}
}
window.viewingRoom=()=>screen==='ntRoom'
window.openRoom=(id=1)=>{
 if(!data||id!==roomId||screen==='ntRoom')return
 if(!cityPanel.hidden)return
 if(screen)close()
 if(!data.city)return pickCity()
 cityCode=data.city.code
 show('cityCurrent',data.city.name)
 window.ntCampus?.restore()
 open('ntRoom','附近热聊','正在连接')
}
$('ntBack').onclick=()=>window.closeFull()
if(!$('campusInbox'))$('roomLaunch').onclick=$('roomInbox').onclick=()=>openRoom()
$('adminLaunch').onclick=()=>open('ntAdmin','内测管理','仅管理员可见 · 不涉及真实支付')
$('ntPwd').oninput=()=>passwordHint($('ntPwd'),$('bindRule'))
$('bindLaunch').onclick=()=>{open('ntBind','设置登录密码');$('ntPwd').oninput()}
function counts(n){
 $('roomCount').hidden=!n;show('roomCount',n>99?'99+':n)
 show('roomUnread',n?n+' 条未读':'')
}
window.updateFull=d=>{
 watchCity(d.city)
 if(screen==='ntRoom'&&cityCode!==d.city?.code)close(false)
 if(window.ntCampus)ntCampus.update(d)
 else counts(d.roomUnread)
 show('ntNumber',d.me.number)
 show('ntAccount','登录账号　'+d.me.account+(d.me.bound?'':' · 请先设置登录密码'))
 $('bindLaunch').hidden=!!d.me.bound
 $('adminLaunch').hidden=!d.me.admin
 if(!window.ntCampus)show('roomCaption',(d.peers.filter(p=>p.online).length+1)+' 人在线 · '+(streamReady?'实时连接':'定期同步'))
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
  const regional=op==='room'
  const r=await rpc(regional?'cityRoom':op,{...args,city:regional?cityCode:undefined,target:null,read:null,readThrough:0})
  if(regional&&r.city!==cityCode)throw 409
  if(ticket===generation)ok(r)
 }catch(e){
  if(ticket===generation&&op==='room'&&e===409){resetCity(null);pickCity();return}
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
 operation('bind',{pass,age:Number($('ntAge').value),gender:dValue('ntGender'),agree:$('ntAdult').checked,visible:false},()=>{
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
 window.Lab?.viewed(0,readSeq)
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
  if(advancing)window.Lab?.viewed(0,read)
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
  if(!confirm('进入该群的内测成员都能看到群消息和会话预览。请勿公开住址、联系方式和实时行程。确认发送？'))return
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
 operation('manage',{roomId,command,...args},r=>{
  if(r.code){show('ntCode',r.code);return}
  const cases=$('ntCases'),people=$('ntPeople')
  cases.replaceChildren();people.replaceChildren()
  el(cases,'h3','待处理举报 · '+(r.reports.length+r.cases.length))
  const decide=(item,label,cmd,opts)=>el(item,'button',label,()=>{if(confirm('确认'+label+'？'))manage(cmd,opts)})
  for(const m of r.reports){
   const card=el(cases,'article','')
   el(card,'div','附近热聊 · NT'+(100000+m.id)+'　'+m.text)
   for(const [label,op] of [['撤回消息','hide'],['忽略举报','dismiss'],['禁言 10 分钟','mute']])decide(card,label,op,{uid:m.id,seq:m.seq})
  }
  for(const m of r.cases){
   const card=el(cases,'article',''),opts={uid:m.target,reportId:m.id,social:!!m.social}
   el(card,'div','NT'+(100000+m.target)+' · '+m.reason+' '+m.note+(m.content?' · '+m.content:''))
   if(m.social)decide(card,'隐藏被举报内容','remove',opts)
   decide(card,'完成处理','done',opts)
  }
  if(window.ntCampus)el(people,'small','禁言适用于各城市群聊。会员、暂停账号和动态举报适用于整个账号。')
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
 if(event.type==='message'&&peer===-1)return
 if(event.type==='message'&&peer===0){
  // Most recipients are outside this room. Fold the whole burst into
  // their next scheduled foreground read instead of polling per event.
  ntRoomChanged()
  if(screen==='ntRoom')queueRead(70)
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
 show('cityCaption',d.city?d.city.name+' · 同城聊天':'确认所在城市，和大家聊聊')
 const n=room?.unread||0
 for(const el of [row.querySelector('.count-campus'),$('roomCount')]){
  el.hidden=!n
  el.textContent=n>99?'99+':String(n)
 }
 row.querySelector('.summary').textContent=author?author+'：'+last.text.replace(/\s+/g,' '):d.city?.name||'确认所在城市'
 row.querySelector('time').textContent=room?.time?new Date(room.time).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}):''
}
window.ntCampus={filter,update,restore,unread}
})()

;(()=>{
'use strict'
const icons=['M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z','M3 20V4m0 16h18M6 15l5-6 4 3 6-8','M15 21v-2a6 6 0 0 0-12 0v2M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M17 4q6 3 0 7m1 4q4 1 4 6','M4 4h16v13H9l-5 4zM8 9h8M8 13h5','M12 2l9 4v6q-1 6-9 10-8-4-9-10V6zM8 12l3 3 5-6','M3 3h18v7H3zM3 14h18v7H3zM7 6.5h1M7 17.5h1','M12 3v13m-5-5 5 5 5-5M4 16v5h16v-5','M20 8a9 9 0 1 0 0 8M20 3v6h-6']
icons.push('M3 10l2-6h14l2 6M5 12v8h14v-8M9 20v-5h6v5M3 10q3 5 6 0 3 5 6 0 3 5 6 0')
const icon=i=>'<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+icons[i]+'"/></svg>'
const tabs=['运营总览','增长留存','成员管理','社交互动','审核待办','服务器','版本更新','商家草稿']
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
const fmt=n=>n==null?'—':Number(n).toLocaleString('zh-CN')
const pct=n=>n==null?'—':fmt(n)+'%'
const size=n=>n==null?'—':n>=1073741824?(n/1073741824).toFixed(1)+' GB':(n/1048576).toFixed(1)+' MB'
const date=t=>t?new Date(t+28800000).toISOString().slice(5,16).replace('T',' '):'—'
const up=t=>Math.floor(t/86400)+' 天 '+Math.floor(t/3600%24)+' 小时 '+Math.floor(t/60%60)+' 分钟'
const css=`
:host{display:block;color:var(--ink,#182e31);background:var(--control-surface,#f4f6f7);line-height:1.55;font-family:system-ui,-apple-system,"PingFang SC",sans-serif;font-size:var(--text-small,14px);letter-spacing:0;text-align:left;font-variant-numeric:tabular-nums}
*{box-sizing:border-box}button,input,select{font:inherit;color:inherit}button{cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:var(--space-8,8px);min-height:var(--size-dense,36px);background:#fff;border:1px solid #dde2e6;border-radius:var(--radius-control,12px);padding:var(--space-8,8px) var(--space-14,14px);font-size:var(--text-label,13px);font-weight:550}
button:hover{background:#e7edf1}button:disabled{opacity:.5;cursor:wait}h1,h2,h3,p{margin:0}h1{font-size:var(--text-title,24px);letter-spacing:-.6px}h2{font-size:var(--text-body,16px)}h3{font-size:var(--text-small,14px)}small,.sub{color:var(--muted,#525d66);font-size:var(--text-caption,12px)}b{font-weight:650}
.wrap{min-height:calc(100vh - var(--safe-top,0%));display:grid;grid-template-columns:206px minmax(0,1fr)}aside{background:#172129;color:#dce9f3;height:calc(100dvh - var(--safe-top,0%));position:sticky;top:0;padding:var(--space-24,24px) var(--space-16,16px);display:flex;flex-direction:column;z-index:2}
.brand{display:flex;align-items:center;gap:var(--space-10,10px);font-size:var(--text-heading,20px);font-style:normal;letter-spacing:-.9px;font-weight:850;color:white;padding:0 var(--space-8,8px)}
.logo{background:#a6d2f4;color:#1b2832;display:grid;place-items:center;border-radius:var(--radius-control,12px);width:34px;height:34px;font-size:var(--text-title,24px);line-height:1;position:relative;padding-bottom:var(--space-6,6px)}
.logo:after{content:"";width:7px;height:7px;background:inherit;position:absolute;bottom:0;left:3px;transform:skew(-26deg)}
nav{margin-top:var(--space-32,32px);display:grid;gap:var(--space-6,6px)}nav button,aside>button{border:0;background:transparent;color:#b8c4ce;justify-content:start;gap:var(--space-14,14px);padding:var(--space-12,12px) var(--space-16,16px);font-size:var(--text-small,14px);white-space:nowrap}
nav button.on,nav button:hover,aside>button:hover{color:#bce2ff;background:#283b4a}
.notice{margin-left:auto;background:#f9d6b4;color:#884715;border-radius:var(--radius-pill,999px);font-size:var(--text-nav,11px);padding:0 var(--space-6,6px)}
.foot{margin-top:auto;padding:var(--space-16,16px);color:#b9c8d3;font-size:var(--text-caption,12px);border-top:1px solid #314350}
main{min-width:0;max-width:1500px;width:100%;padding:var(--space-32,32px) clamp(var(--space-20,20px),3vw,50px) var(--space-48,48px);margin:0 auto}
header,.row,.bar,.controls,.legend{display:flex;gap:var(--space-12,12px);align-items:center;justify-content:space-between}
header{margin-bottom:var(--space-24,24px)}.controls{flex-wrap:wrap;justify-content:start;gap:var(--space-8,8px)}
.card{background:#fff;border-radius:var(--radius-card,16px);border:1px solid #e1e6ea;padding:var(--space-20,20px);min-width:0;box-shadow:0 3px 10px #21303c03}
.grid,.metrics,.split{display:grid;gap:var(--space-16,16px);margin-bottom:var(--space-16,16px)}.metrics{grid-template-columns:repeat(4,minmax(0,1fr))}.grid{grid-template-columns:repeat(2,minmax(0,1fr))}.split{grid-template-columns:minmax(0,1.9fr) minmax(268px,1fr)}
.value{font-size:var(--text-display,32px);letter-spacing:-1px;font-weight:700;line-height:1.2;margin:var(--space-12,12px) 0 var(--space-10,10px)}
.kpi{position:relative;overflow:hidden}.mini{position:absolute;right:16px;top:47px;width:33%;height:29px}.kpi:first-child{background:linear-gradient(120deg,#2a3d4c,#375165);color:white;border-color:transparent}.kpi:first-child small{color:#d0e4f4}
.tag{display:inline-flex;gap:var(--space-6,6px);align-items:center;border-radius:var(--radius-panel,20px);color:#273a48;background:#e3eef6;padding:var(--space-4,4px) var(--space-10,10px);font-size:var(--text-caption,12px);font-weight:600;white-space:nowrap}.warn{color:#944c14;background:#fff0da}.gray{background:#eef2f3;color:#607177}.dot{width:7px;height:7px;display:inline-block;background:currentColor;border-radius:50%}
.bar{margin-bottom:var(--space-16,16px);flex-wrap:wrap}.row{min-height:var(--size-row-lg,52px);padding:var(--space-12,12px) 0;border-top:1px solid #edeff1;flex-wrap:wrap}.row:first-child{border:0}.row:last-child{padding-bottom:0}
.flat{border:0;background:transparent;padding:var(--space-4,4px) var(--space-6,6px);min-height:26px;color:#2d4253}
.primary{background:#2b3f4e;color:white;border-color:transparent}.primary:hover{background:#263744}
.graph{display:block;width:100%;height:auto;min-height:168px}.legend{justify-content:start;gap:var(--space-20,20px);font-size:var(--text-caption,12px);color:#606d77;flex-wrap:wrap}
.track{height:7px;background:#edf0f3;border-radius:var(--radius-sm,8px);margin:var(--space-8,8px) 0 var(--space-16,16px);overflow:hidden}.track i{display:block;height:100%;background:#3497cf;border-radius:var(--radius-sm,8px)}
.meter .row{border:0;padding:0;min-height:22px;font-size:var(--text-label,13px)}.meter small{font-size:var(--text-label,13px)}
.scroll{overflow:auto}table{width:100%;border-collapse:collapse;text-align:left;font-size:var(--text-label,13px);white-space:nowrap}td,th{padding:var(--space-14,14px) var(--space-10,10px);border-bottom:1px solid #edeff1}th{background:#f6f8f9;color:#626d75;font-weight:550}
input,select{border:1px solid #d9dfe3;background:white;border-radius:var(--radius-sm,8px);padding:var(--space-10,10px) var(--space-12,12px);min-width:0;max-width:100%}select{padding:var(--space-6,6px) var(--space-10,10px)}
.banner{border-radius:var(--radius-control,12px);background:#fff1da;color:#7d4d1d;padding:var(--space-12,12px) var(--space-16,16px);margin-bottom:var(--space-16,16px);font-size:var(--text-label,13px)}
.login{min-height:calc(100dvh - var(--safe-top,0%));display:grid;place-items:center;background:radial-gradient(ellipse at 20% 26%,#d6e9f7,transparent 60%),#eff4f5;padding:var(--space-20,20px)}
form{display:grid;gap:var(--space-20,20px);max-width:375px;width:100%}form.card{padding:var(--space-32,32px)}.login .brand{color:#1f2d37;padding:0}
.shade{position:fixed;inset:var(--safe-top,0%) 0 0;background:#141e2577;display:grid;place-items:center;z-index:10;padding:var(--space-20,20px)}
.modal{max-height:85dvh;max-width:470px;width:100%;overflow:auto;overflow-wrap:anywhere}.modal p{margin:var(--space-16,16px) 0;white-space:pre-wrap}.modal img,.modal audio{max-width:100%}.code{font:700 var(--text-heading,20px) monospace;color:#2a3d4c;user-select:all}
.spacer{margin-bottom:var(--space-16,16px)}.status{font-size:var(--text-caption,12px);color:#66727c}.dim{color:#596771;font-weight:400}
.netgrid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:var(--space-14,14px);margin-bottom:var(--space-12,12px)}
.netgrid b{display:block;font-size:clamp(var(--text-heading,20px),2vw,var(--text-metric,28px));letter-spacing:-.6px;line-height:1.35;overflow-wrap:anywhere}
.netgrid small{display:block;margin-bottom:var(--space-4,4px)}
.netout,.netout small{color:#2d4253}.netin,.netin small{color:#6153c5}
.netmeta,.netrange,.netaxis{display:flex;justify-content:space-between;align-items:center;gap:var(--space-8,8px);flex-wrap:wrap}
.netmeta,.netaxis{font-size:var(--text-caption,12px);color:#606d77}.netrange{margin:var(--space-16,16px) 0 var(--space-10,10px)}.netrange button{font-size:var(--text-caption,12px);min-height:var(--size-compact,32px);padding:var(--space-6,6px) var(--space-12,12px)}
.netplot{position:relative;margin:var(--space-16,16px) var(--space-6,6px) var(--space-4,4px) var(--space-40,40px);height:145px}
.netplot svg{width:100%;height:100%;overflow:visible}.netplot small{position:absolute;right:calc(100% + 8px);transform:translateY(-50%);font-size:var(--text-nav,11px)}
.netaxis{margin:0 0 var(--space-12,12px) 36px}.peak{font-size:var(--text-label,13px);display:flex;flex-wrap:wrap;gap:var(--space-6,6px) var(--space-20,20px);margin-bottom:var(--space-8,8px)}
.netbar{border-top:1px solid #edeff1;padding-top:var(--space-12,12px);margin-top:var(--space-16,16px)}
.netbar .netgrid{grid-template-columns:1fr 1fr;margin:var(--space-8,8px) 0}.netbar b{font-size:var(--text-heading,20px)}.netbar .track{margin-bottom:var(--space-6,6px)}
@media(max-width:760px){.netgrid{grid-template-columns:1fr 1fr;gap:var(--space-10,10px)}.netplot{height:116px}}
@media(max-width:1080px){.wrap{grid-template-columns:165px minmax(0,1fr)}.metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.split{grid-template-columns:1fr}aside{padding-inline:var(--space-10,10px)}.brand{font-size:var(--text-heading,20px)}}
@media(max-width:760px){button,nav button{min-height:var(--size-touch,48px)}.wrap{display:block}aside{height:auto;padding:var(--space-10,10px) var(--space-12,12px) 0;display:grid;grid-template-columns:1fr auto;gap:var(--space-6,6px)}.brand{font-size:var(--text-section,18px);padding:0 var(--space-4,4px)}.logo{width:var(--size-mini,28px);height:var(--size-mini,28px);font-size:var(--text-title,24px);border-radius:var(--radius-control,12px)}.foot{display:none}nav{margin:0;display:flex;overflow:auto;grid-row:2;grid-column:1/-1;scrollbar-width:none;gap:var(--space-hair,1px)}nav button{font-size:var(--text-label,13px);padding:var(--space-10,10px) var(--space-12,12px);border-radius:var(--radius-sm,8px) var(--radius-sm,8px) 0 0}nav svg{display:none}aside>button{padding:var(--space-6,6px)}main{padding:var(--space-16,16px) var(--space-14,14px) 42px}.card{padding:var(--space-14,14px);border-radius:var(--radius-card,16px)}h1{font-size:var(--text-heading,20px)}header{gap:var(--space-6,6px);flex-wrap:wrap;margin-bottom:var(--space-16,16px)}.grid{grid-template-columns:1fr}.metrics,.grid,.split{gap:var(--space-10,10px);margin-bottom:var(--space-10,10px)}.value{font-size:var(--text-title,24px)}.mini{top:42px;right:10px;width:28%}.graph{min-height:0}.bar{margin-bottom:var(--space-12,12px)}td,th{padding:var(--space-12,12px) var(--space-8,8px)}header .controls{gap:var(--space-6,6px)}.row{gap:var(--space-6,6px)}.row small{overflow-wrap:anywhere}.card h2{font-size:var(--text-list,15px)}}
.d-options{display:flex;flex-wrap:wrap;gap:var(--space-6,6px);background:linear-gradient(120deg,#254b69,#142f49);border-radius:var(--radius-card,16px);padding:var(--space-6,6px);max-width:100%}
.d-options label{position:relative;margin:0;flex:1 0 auto}
.d-options label input{position:absolute;inset:0;width:100%;height:100%;min-width:0;margin:0;opacity:0;cursor:pointer}
.d-options label span{display:grid;place-items:center;color:#e6f3ff;background:#ffffff0d;min-height:var(--size-row,44px);border-radius:var(--radius-control,12px);font-size:var(--text-label,13px);padding:0 var(--space-10,10px)}
.d-options :checked+span{background:#b5e4ff;color:#103954}
.d-options :focus-visible+span{outline:2px solid #fff}
@media(max-width:480px){.d-options{width:100%}.d-options label span{padding:0 var(--space-6,6px)}#filter label{flex-basis:26%}#bizKm label{flex-basis:40%}}
`
const logo='<div class="brand"><span class="logo">n</span>NearTalk</div>'
// Fixed labels only. Both the embedded and standalone consoles share this control.
const choices=(id,title,items,selected)=>'<div role="radiogroup" aria-label="'+title+'" class="d-options" id="'+id+'">'+items.map((label,i)=>{
 const value=id==='filter'?i:label
 return '<label><input type="radio" name="'+id+'" value="'+value+'" '+(value===selected?'checked':'')+'><span>'+label+(id==='filter'?'':' 公里')+'</span></label>'
}).join('')+'</div>'
const btn=(title,act,id='',cls='')=>'<button type="button" class="'+cls+'" data-act="'+act+'" data-key="'+id+'">'+title+'</button>'
const tag=(text,cls='')=>'<span class="tag '+cls+'">'+text+'</span>'
const row=(key,v)=>'<div class="row"><span>'+key+'</span><b>'+v+'</b></div>'
const box=(title,body,right='')=>'<section class="card"><div class="bar"><h2>'+title+'</h2>'+right+'</div><div>'+body+'</div></section>'
const table=(cols,rows)=>'<div class="scroll"><table><thead><tr>'+cols.map(v=>'<th>'+v+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'
const meter=(label,n,desc='')=>'<div class="meter">'+row(label,'<small>'+desc+' '+pct(n)+'</small>')+'<div class="track"><i style="width:'+Math.min(n||0,100)+'%;background:'+(n>=85?'#eb9553':'#3497cf')+'"></i></div></div>'
function line(values,w,h,pad=0,max=Math.max(1,...values.filter(Number.isFinite))){
 return values.map((v,i)=>Number.isFinite(v)?((i&&Number.isFinite(values[i-1]))?'L':'M')+(pad+i*w/(values.length-1)).toFixed(1)+' '+(h+10-v*h/max).toFixed(1):'').join('')
}
function cards(items){
 return '<div class="metrics">'+items.map(([name,n,detail,vals],i)=>'<div class="card kpi"><small>'+name+'</small><div class="value">'+n+'</div><small>'+detail+'</small>'+(vals?'<svg class="mini" viewBox="0 0 90 44"><path fill="none" stroke="'+['#95caf2','#426179','#8985da','#e79f58'][i]+'" stroke-width="3" d="'+line(vals,88,31)+'"/></svg>':'')+'</div>').join('')+'</div>'
}
function chart(series,fields){
 const colors=['#405d74','#8c82dd'],max=Math.ceil(Math.max(4,...series.flatMap(d=>fields.map(([f])=>d[f]||0)))/4)*4
 let svg='<svg class="graph" viewBox="0 0 610 226" role="img" aria-label="变化趋势">'
 for(let i=0;i<=4;i++)svg+='<path stroke="#e4e9ec" stroke-dasharray="4 4" d="M42 '+(10+i*46)+'h548"/><text x="32" y="'+(15+i*46)+'" text-anchor="end" font-size="13" fill="#697680">'+(max-i*max/4)+'</text>'
 series.forEach((s,i)=>{
  if(series.length===7||i%5===0||i===29)svg+='<text x="'+(42+548*i/(series.length-1))+'" y="218" fill="#707b84" text-anchor="middle" font-size="13">'+s.day.slice(5).replace('-','/')+'</text>'
 })
 fields.forEach(([key,name],j)=>{
  svg+='<path fill="none" stroke="'+colors[j]+'" stroke-linejoin="round" stroke-width="3" d="'+line(series.map(s=>s[key]),548,184,42,max)+'"/>'
  series.forEach((s,i)=>{if(s[key]!=null)svg+='<circle cx="'+(42+548*i/(series.length-1))+'" cy="'+(194-s[key]*184/max)+'" r="4" fill="'+colors[j]+'" stroke="white" stroke-width="1.5"><title>'+s.day+' · '+name+' '+s[key]+'</title></circle>'})
 })
 return svg+'</svg><div class="legend">'+fields.map(([,n],i)=>'<span><i class="dot" style="color:'+colors[i]+'"></i> '+n+'</span>').join('')+'</div>'
}
const names={group:'群消息',member:'成员举报',social:'社区内容',exit:'注销申请'}
const verbs={mute:'禁言 10 分钟',unmute:'解除禁言',suspend:'暂停账号',resume:'恢复账号',vip:'开通 30 天会员',free:'取消会员',remove:'撤回/隐藏',resolve:'结案',details:'查阅举报',review:'开始核验',approveExit:'核验通过并交本人确认',rejectExit:'退回注销申请',revoke:'撤销邀请码',pair:'生成登录码',invite:'发出邀请',hide:'群内撤回',dismiss:'举报结案',done:'完成处理'}
function mount(host,bridge,close,demo=false){
 const root=host.shadowRoot||host.attachShadow({mode:'open'})
 let data,tab=0,days=7,auth='',busy=false,timer,disposed=false,query='',filter=0
 const base='<style>'+css+'</style>'
 const get=sel=>root.querySelector(sel)
 const viewer=()=>data.members.filter(m=>m.id!==1)
 const jump=(i,label='查看全部')=>btn(label+' ›','tab',i,'flat')
 const fmtId=id=>'NT'+(100000+id)
 function list(cases){
  return cases.length?cases.map(c=>row('<b>'+(c.kind==='group'?(c.peer===-1?'历史群聊':'附近热聊'):names[c.kind])+'</b>　'+esc(c.reason)+'<br><small>'+fmtId(c.target)+' · '+date(c.ts)+'</small>',c.kind==='exit'?c.reason==='注销申请'?btn('开始核验','review','exit-'+c.id):'<div class="controls">'+btn('核验通过','approveExit','exit-'+c.id)+btn('退回','rejectExit','exit-'+c.id)+'</div>':btn('查看','details',c.kind+'-'+c.id))).join(''):'<small>暂无待办</small>'
 }
 let daily=false,polling=false,netTimer,received=0,failed=false
 const speed=v=>v==null?'—':v>0&&v<.001?'&lt;0.001':fmt(v)
 const clock=ms=>new Date(ms+28800000).toISOString().slice(11,19)
 function plot(n){
  const series=daily?n.daily:n.recent,points=series.filter(Boolean)
  const peaks=[0,1].map(k=>points.length?Math.max(...points.map(p=>p[k])):null)
  const top=Math.max(.01,...peaks)
  const scale=[.01,.05,.1,.25,.5,1,1.5,2,3,4,5,10].find(v=>v>=top)||Math.ceil(top)
  let svg='',labels=''
  for(const f of [0,.5,1]){
   labels+='<small style="top:'+100*f+'%">'+fmt((1-f)*scale)+'</small>'
   svg+='<path d="M0 '+f*100+'H600" stroke="#dfe6eb" vector-effect="non-scaling-stroke"/>'
  }
  for(const k of [1,0]){
   let path=''
   series.forEach((p,j)=>{
    if(!p)return
    const x=(j*600/(series.length-1)).toFixed(2),y=(100-100*p[k]/scale).toFixed(2)
    path+=(series[j-1]?'L':'M')+x+' '+y
    if(!series[j-1]&&!series[j+1])path+='h0.1'
   })
   if(path)svg+='<path d="'+path+'" fill="none" stroke="'+(k?'#7764d6':'#334a5c')+'" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>'
  }
  const ticks=[1,.5,0].map(f=>'<span>'+clock(n.at-f*(daily?86400000:300000)).slice(0,daily?5:8)+'</span>').join('')
  return '<div class="netplot">'+labels+'<svg viewBox="0 0 600 100" preserveAspectRatio="none" role="img" aria-label="网卡出站和入站速率趋势">'+svg+'</svg></div><div class="netaxis">'+ticks+'</div>'+
   '<div class="peak"><b class="netout">↑ 出站峰值 '+speed(peaks[0])+'</b><b class="netin">↓ 入站峰值 '+speed(peaks[1])+'</b></div>'+
   '<small>'+(daily?'每 30 分钟取各方向峰值':'每点为约 5 秒的平均速率')+' · Mbps · 北京时间<br>仅保留本次服务启动后的数据，空白表示无采样。</small>'
 }
 function readings(){
  const n=data.stats.bandwidth
  if(!n)return '<small>等待服务器支持带宽监测</small>'
  const ok=n.state==='ok'&&!failed,compact=tab===0
  const info=failed?'数据已过期，等待重连':n.state==='missing'?'暂时无法读取网卡':!ok?'正在采样…':n.warning?'出站连续 3 次 ≥ 80%':demo?'演示数据':'每 5 秒更新'
  const cell=(k,title,value)=>'<div class="'+k+'"><small>'+title+'</small><b>'+(ok?value:'—')+'</b></div>'
  return '<div data-sample="'+n.at+'"><div class="netgrid">'+cell('netout','↑ 出站 Mbps',speed(n.out))+cell('netin','↓ 入站 Mbps',speed(n.in))+
   (compact?'':cell('','出站参考占用',pct(n.pct))+cell('','参考余量 Mbps',speed(n.remaining)))+'</div>'+
   '<div class="netmeta"><span>出站参考 '+n.limit+' Mbps'+(compact&&ok?' · '+pct(n.pct):'')+'</span><span>'+clock(n.at)+'</span></div>'+
   '<div class="track"><i style="width:'+(ok?Math.min(n.pct,100):0)+'%;background:'+(n.warning?'#ec9650':'#256fa8')+'"></i></div>'+
   '<div class="netmeta">'+tag(info,failed||n.warning?'warn':ok?'':'gray')+'<span>默认网卡 · 含内网流量</span></div></div>'
 }
 function bandwidth(){
  const inside='<div data-net>'+readings()+'</div>'
  if(tab===0)return '<div class="netbar"><div class="netmeta"><h3>实时带宽</h3>'+jump(5,'查看趋势')+'</div>'+inside+'</div>'
  return '<div class="spacer">'+box('实时带宽',inside+
   '<div class="netrange"><b>速率趋势 · Mbps</b><div class="controls">'+btn('近 5 分钟','range',0,daily?'':'primary')+btn('近 24 小时','range',1,daily?'primary':'')+'</div></div>'+
   '<div data-plot>'+(data.stats.bandwidth?plot(data.stats.bandwidth):'')+'</div>'+
   '<div class="netbar sub">默认网卡统计包含其他进程和内网流量。占用和余量按公网出站带宽估算，实际公网用量以阿里云为准。</div>')+'</div>'
 }
 function paintNet(){
  if(disposed||!data||!get('[data-net]'))return
  get('[data-net]').innerHTML=readings()
  if(get('[data-plot]')&&data.stats.bandwidth)get('[data-plot]').innerHTML=plot(data.stats.bandwidth)
 }
 async function poll(){
  if(disposed||!data||demo||document.hidden||!get('[data-net]')||!data.stats.bandwidth)return
  if(Date.now()-received>12000&&!failed){failed=true;paintNet()}
  if(busy||polling||get('.shade'))return
  const target=data
  polling=true
  try{
   const n=await call('bandwidth')
   if(disposed||target!==data)return
   data.stats.bandwidth=n;received=Date.now();failed=false;paintNet()
  }catch(e){
   if(disposed||target!==data)return
   if([401,403,423].includes(e))error(e)
   else{failed=true;paintNet()}
  }finally{polling=false}
 }
 function live(){
  const s=data.stats
  return meter('CPU 使用率',s.cpu)+meter('系统内存',s.mem,size(s.ram)+' 总量 ·')+meter('磁盘空间',s.disk?.pct,s.disk?'可用 '+size(s.disk.free)+' ·':'')+row('进程内存',size(s.rss))+row('平均请求耗时',fmt(s.traffic.ms)+' ms')
 }
 function syncPanel(){
  const q=data.sync
  if(!q)return ''
  return box('成员同步 · 自启动以来',row('完整 / 增量',fmt(q.full)+' / '+fmt(q.delta))+
   row('跳过成员查询',fmt(q.empty))+row('退回完整同步',fmt(q.fallback))+
   row('缓存会话 / 成员记录',fmt(q.active)+' / '+fmt(q.records))+row('容量淘汰',fmt(q.evictions))+
   '<small>仅统计支持增量同步的请求。游标丢失、过期或会话更换时会重新同步。</small>')
 }
 function rooms(){
  return data.groups.slice(0,1).map(g=>row('<b>'+esc('附近热聊')+'</b><br><small>24 小时内 '+g.senders+' 人发言 · '+g.messages+' 条消息</small>',tag(g.online+' 人在线'))).join('')
 }
 function members(){
  const rows=data.members.filter(m=>(fmtId(m.id)+m.name).toLowerCase().includes(query.toLowerCase())&&(!filter||[false,m.online,m.vip,m.suspended,m.used>=3600000][filter]))
  return (rows.length>200?'<p class="sub">显示前 200 位，可按昵称或编号查找其他成员。</p>':'')+table(['成员','当前状态','实时连接','今日免费已用','会员至','版本','管理'],rows.slice(0,200).map(m=>['<b>'+esc(m.name)+'</b><br><small>'+fmtId(m.id)+'</small>',m.suspended?tag('暂停','warn'):m.online?tag('在线'):tag('离线','gray'),m.connected?'已连接':'—',Math.floor(m.used/60000)+' 分钟',m.vip?date(m.expiry):'—',m.build===93?'0.9.61':m.build===92?'0.9.60':m.build===89?'0.9.57':m.build===88?'0.9.56':m.build===87?'0.9.55':m.build===86?'0.9.54':m.build===85?'0.9.53':m.build===84?'0.9.52':m.build===83?'0.9.51':m.build===82?'0.9.50':m.build===77?'0.9.45':m.build===76?'0.9.44':m.build===75?'0.9.43':m.build===74?'0.9.42':m.build===73?'0.9.41':m.build===72?'0.9.40':m.build===70?'双群旧版':'未知',m.id===1?'管理员':btn('管理','user',m.id)]))
 }
 const versionLabel=()=>esc(data.version)
 function content(){
  const {series,stats:s,alerts,groups,meta,cases,storage,passes,retention,events}=data
  const items=viewer(),users=items.length,d=series.at(-1),trend=series.slice(-days),t=s.traffic,c=data.content
  const spark=f=>series.slice(-7).map(x=>x[f])
  const period=btn(days===7?'近 7 天 ⇄':'近 30 天 ⇄','period')
  const graph=box('活跃与新增',chart(trend,[['active','活跃成员'],['joined','新增成员']]),period)
  const scope='<small>北京时间 · 自 '+date(data.start)+' 开始采集，首日为部分数据。空白表示尚未采集。成员趋势、消息量与群访客均排除管理员。</small>'
  if(tab===0)return (alerts.length?'<div class="banner">'+alerts.map(esc).join('　·　')+'</div>':'')+cards([
   ['今日活跃',fmt(d.active),'累计成员 '+users+' 人',spark('active')],['当前在线',items.filter(m=>m.online).length,'实时连接 '+items.filter(m=>m.connected).length+' 人'],['今日消息',fmt(d.messages),'私聊 '+fmt(d.dm)+' · 群聊 '+fmt(d.rose+d.lilac),spark('messages')],['待处理',cases.length,'超过 24 小时 '+cases.filter(c=>data.now-c.ts>86400000).length+' 件']])+
   '<div class="split">'+graph+box('服务器状态',live()+bandwidth(),jump(5,'详情'))+'</div><div class="grid">'+box('群聊概况',rooms(),jump(3))+box('优先处理',list(cases.slice(0,3)),jump(4))+'</div>'+scope
  if(tab===1)return cards([['今日新增',fmt(d.joined),'不含历史迁入',spark('joined')],['有效会员',items.filter(m=>m.vip&&!m.suspended).length,'内测授权 · 非营收'],...retention.map((r,i)=>[i?'7 日留存':'次日留存',pct(r.rate),r.returned+' 返访 / '+r.base+' 已到观察日'])])+
   '<div class="spacer">'+graph+'</div>'+scope+'<p class="sub spacer">活跃按当天登录后前台同步的账号去重。留存分母为近 30 天新加入且完整度过观察日的成员，分子为其中当日活跃人数。</p>'+box('每日明细',table(['日期','新增','活跃','私聊','附近热聊','历史群聊','发布','评论'],[...trend].reverse().map(x=>[x.day,...['joined','active','dm','rose','lilac','posts','comments'].map(k=>fmt(x[k]))])),btn('导出 CSV','export'))
  if(tab===2)return '<div class="spacer">'+box('内测成员 · '+data.members.length+(data.scale?' 人':' / '+(data.memberLimit||200)),'<div class="controls spacer"><input id="search" placeholder="昵称 / NT 号" value="'+esc(query)+'">'+choices('filter','成员状态',['全部','在线','会员','已暂停','时长用完'],filter)+'</div><div id="rows">'+members()+'</div>',btn('生成邀请码','invite','','primary'))+'</div>'+box('邀请记录',table(['编号','生成时间','失效时间','状态'],passes.map(p=>[p.id,date(p.issued),date(p.expires),p.revoked?'已撤销':p.used?'已使用':p.expires<=data.now?'已过期':btn('撤销','revoke',p.id)])))
  if(tab===3)return cards([['今日私聊',fmt(d.dm),'按发送条数统计',spark('dm')],['今日群消息',fmt(d.rose),'附近热聊'],['今日动态',fmt(d.posts),'含后续隐藏',spark('posts')],['今日评论',fmt(d.comments),'含后续隐藏',spark('comments')]])+
  '<div class="spacer">'+box('群消息趋势',chart(trend,[['rose','附近热聊']]),period)+'</div><div class="grid">'+box('群聊活跃度',rooms())+box('互动存量',row('可见动态',c.posts)+row('可见评论',c.comments)+row('点赞 / 关注',c.likes+' / '+c.follows)+row('拉黑关系',c.blocks))+'</div>'+scope
  if(tab===4&&data.images?.length)return imageBox()+reviewList()
  if(tab===4)return reviewList()
  function imageBox(){
   return '<div class="spacer">'+box('待审图片 · 本页 '+data.images.length,data.images.map(j=>row((j.kind==='avatar'?'头像':'动态')+' #'+j.id+'　'+date(j.ts),btn('查看图片','imageView',j.id))).join(''))+'</div>'
  }
  function reviewList(){return '<div class="spacer">'+box('待办 · '+cases.length,list(cases),tag('先处理最早受理的案件','gray'))+'</div>'+box('管理员操作记录',table(['时间','操作','对象','编号'],events.map(e=>[date(e.ts),esc(verbs[e.op]||e.op),e.target?fmtId(e.target):'—',e.ref||'—'])))}
  if(tab===7){
   if(!data.merchantDrafts)return box('商家草稿','当前服务尚未启用草稿管理。商业推广已关闭。')
   return box('商家草稿','<p>推广已关闭，资料仅运营人员可见。保存草稿不会投放。</p>'+btn('新增商家','merchant',0,'primary'))+
    '<div class="grid spacer">'+data.merchantDrafts.items.map(m=>box(esc(m.title),'<p>'+esc(m.place)+' · '+m.km+' 公里</p><p>'+esc(m.promo)+'</p><div class="controls">'+
     btn('预览活动','viewMerchant',m.id)+(m.archived?'已归档':btn('编辑','merchant',m.id))+btn(m.archived?'恢复':'归档','archiveMerchant',m.id)+'</div>')).join('')+'</div>'
  }
  if(tab===5)return bandwidth()+'<div class="grid">'+box('主机资源',live()+row('逻辑核心 / 1 分钟负载',s.cores+' / '+s.load)+row('主机运行时间',up(s.hostUptime)))+
   box('应用服务',row('Node.js',esc(s.node))+row('服务运行时间',up(s.uptime))+row('事件循环占用',pct(s.loop))+(data.scale?row('PostgreSQL 数据库',size(s.db))+row('待发送通知',fmt(data.scale.pending))+row('等待数据库连接',fmt(data.scale.waiting))+row('慢连接断开',fmt(data.scale.overflows)):row('数据库 / WAL',size(s.db)+' / '+size(s.wal)))+row('WebSocket 连接',data.members.filter(m=>m.connected).length)+row('当前前台在线（含管理员）',data.members.filter(m=>m.online).length))+
   box(data.scale?'本节点近 60 分钟 · HTTPS':'近 60 分钟 · HTTPS',row('请求数',fmt(t.requests))+row('服务错误 / 中断',t.failed)+row('4xx 请求',t.client)+row('其中限流',t.limited)+row('平均响应时间',fmt(t.ms)+' ms')+'<small>按分钟累计，自服务启动起计算，不含健康探针。耗时含下载传输。</small>')+
   syncPanel()+box('业务容量',data.scale?row('可见动态',fmt(c.posts))+storage.map(x=>row(({image:'私聊图片',voice:'私聊语音',post:'动态图片'})[x.name]||'附件',size(x.used))).join('')+'<small>仅统计新存储中仍关联的附件，不含历史库、备份及对象版本。</small>':(data.slots==null?'':meter('账号编号',100*data.slots/(data.memberLimit||200),data.slots+' / '+(data.memberLimit||200)+' ·'))+meter('可见动态',c.posts/10,c.posts+' / 1000 ·')+storage.map(x=>meter(x.name,Math.round(100*x.used/x.cap),size(x.used)+' / '+size(x.cap)+' ·')+
    '<small>'+(x.retained?'隐藏保留 '+size(x.retained)+' · ':'')+
    (x.weekGrowth==null?'近 7 天数据积累中':'7 天净变化 '+(x.weekGrowth<0?'−':'+')+size(Math.abs(x.weekGrowth)))+
    (x.daysLeft!=null?' · 预计可用 '+x.daysLeft+' 天':'')+'</small>').join('')+'<br><small>主机数据由服务进程采样，不含云账单、云快照和公网带宽计费。</small>')+'</div>'
  return '<div class="grid">'+box('当前内测通道',row('发布版本',versionLabel()+' · '+meta.code)+row('安装包',size(meta.size))+row('状态',tag(meta.prestage?'准备中':'可检查更新'))+'<p>'+esc(meta.notes)+'</p>')+
  box('更新覆盖',meter('已上报新版',users?Math.round(meta.updated*100/users):null,meta.updated+' / '+users+' ·')+
    (meta.rotation?row('双证书版本',meta.rotation.dual)+row('旧版待升级',meta.rotation.legacy)+row('版本待确认',meta.rotation.unknown)+
    '<small>统计未暂停账号，含管理员。每个账号只计最近上报的一台设备，换证前仍需逐台确认。</small>':'')+
    row('近一小时下载请求成功',t.downloads)+row('传输量',size(t.bytes))+'<small>按最近上报版本统计。下载包含续传，不能视为安装成功。发布仍走现有签名和验证流程。</small>')+'</div>'+box('版本分布',row(versionLabel(),meta.updated)+row('早期双群版本',items.filter(m=>m.build===70).length)+row('未上报 / 未识别',items.filter(m=>!m.build).length))
 }
 async function call(action,extra={}){
  if(bridge)return bridge({action,...extra})
  const r=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json',Authorization:auth},body:JSON.stringify({action,...extra})})
  if(!r.ok)throw r.status
  return r.json()
 }
 function render(){
  if(disposed)return
  const navScroll=get('nav')?.scrollLeft||0
  root.innerHTML=base+'<div class="wrap"><aside>'+logo+'<nav>'+tabs.map((n,i)=>btn(icon(i)+n+(i===4&&data.cases.length?'<span class="notice">'+data.cases.length+'</span>':''),'tab',i,i===tab?'on':'')).join('')+'</nav><div class="foot">独立内测服<br>NearTalk '+versionLabel()+'</div>'+btn(bridge?'返回应用':'安全退出','close')+'</aside><main><header><div><h1>'+tabs[tab]+'</h1><span class="status">'+(demo?'演示数据 · 不连接真实账号':'北京时间 '+date(data.now)+' · 常规数据每 30 秒刷新')+'</span></div><div class="controls">'+(bridge&&!demo?btn('电脑登录码','pair'):'')+tag('<i class="dot"></i> '+(demo?'演示':'已连接'))+btn(icon(7)+' 刷新','refresh')+'</div></header>'+content()+'</main></div>'
  get('nav').scrollLeft=navScroll
 }
 function modal(title,body){
  get('.shade')?.remove()
  get('.wrap').insertAdjacentHTML('afterend','<div class="shade"><section class="card modal" role="dialog" aria-modal="true"><div class="bar"><h2>'+title+'</h2>'+btn('关闭','hide')+'</div>'+body+'</section></div>')
 }
 function login(msg=''){
  data=null;auth=''
  root.innerHTML=base+'<div class="login"><form class="card">'+logo+'<h1>运营中心</h1><p>打开管理员手机「我的 → 运营中心 → 电脑登录码」，输入本次登录码。</p><input id="code" maxlength="24" required placeholder="输入一次性登录码" autocomplete="off"><button class="primary">登录内测后台</button><small>'+(msg||'仅限管理员 · 有效期 2 分钟 · 使用一次后失效')+'</small></form></div>'
  get('form').onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true
   try{auth=(await call('login',{code:get('#code').value.trim().toUpperCase()})).auth;await refresh()}
   catch(e){login(e===429?'尝试过多，请稍后再试':'登录码无效或已过期')}finally{busy=false}
  }
 }
 async function refresh(){
  const next=await call('snapshot')
  if(!disposed){data=next;received=Date.now();failed=false;render()}
 }
 function error(e){
  if(disposed)return
  if(e===401||e===403||e===423){if(bridge)finish();else login('会话已失效，请重新登录');return}
  if(get('.status'))get('.status').textContent='刷新失败 · 当前数据可能已过期'
  modal('操作未完成','<p>'+(e===429?'操作频繁或有效邀请码过多，请稍后再试':e===409?'记录已变化，请刷新后重试':'连接中断，请检查网络并刷新')+'</p>'+btn('重新加载','refresh'))
 }
 async function finish(){
  if(close){clearInterval(timer);clearInterval(netTimer);document.removeEventListener('visibilitychange',poll)}
  if(close){disposed=true;root.innerHTML='';close()}
  else{try{await call('logout')}catch{}login()}
 }
 const input=e=>{
  if(e.target.id==='search'){query=e.target.value;get('#rows').innerHTML=members()}
  if(e.target.name==='filter'){filter=Number(e.target.value);get('#rows').innerHTML=members()}
 }
 async function handle(b){
  const a=b.dataset.act,k=b.dataset.key,id=+k
  if(a==='close')return finish()
  if(a==='hide'){get('.shade')?.remove();return}
  if(a==='refresh')return refresh()
  if(a==='range'){
   daily=!!id
   for(const button of root.querySelectorAll('[data-act=range]'))button.classList.toggle('primary',button===b)
   paintNet();return
  }
  if(a==='tab'||a==='period'){
   if(a==='tab')tab=id;else days=days===7?30:7
   render();get('nav .on')?.scrollIntoView({block:'nearest',inline:'nearest'})
   if(a==='tab'){if(Date.now()-received>=5000)setTimeout(poll,0);host.scrollTop=0;if(!bridge)window.scrollTo(0,0)}
   return
  }
  if(a==='export'){
   if(bridge)return modal('导出报表','<p>请在电脑网页中导出。表格仅包含每日统计。</p>')
   const csv=['日期,新增,活跃,私聊,附近热聊,历史群聊,发布,评论',...data.series.slice(-days).map(x=>[x.day,x.joined,x.active,x.dm,x.rose,x.lilac,x.posts,x.comments].join(','))].join('\r\n')
   const link=document.createElement('a')
   link.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv'}));link.download='NearTalk-'+days+'d.csv';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),10000)
   return
  }
  if(a==='viewMerchant'){
   const m=data.merchantDrafts?.items.find(t=>t.id===id)
   if(!m)return
   return modal('活动预览','<small>广告 · 仅管理员可见</small><h2>'+esc(m.title)+'</h2><p>'+esc(m.promo)+'</p><p>'+esc(m.place)+'</p><small>计划范围 '+m.km+' 公里 · '+(m.archived?'已归档':'草稿')+' · 未投放</small>')
  }
  if(['merchant','archiveMerchant','saveMerchant'].includes(a)){
   const m=data.merchantDrafts.items.find(t=>t.id===id)||{id:0,km:3,revision:0}
   if(a==='merchant'){
    const field=(label,key,value,len)=>'<p><label>'+label+'<br><input style="width:100%;min-width:0" maxlength="'+len+'" id="'+key+'" value="'+esc(value)+'"></label></p>'
    return modal(id?'编辑商家':'新增商家',field('名称','bizName',m.title,30)+field('商圈或公开地址','bizPlace',m.place,60)+field('宣传语','bizPromo',m.promo,80)+
     '<p>计划半径</p>'+choices('bizKm','计划半径',[1,3,5,10],m.km||1)+'<p role="status" id="bizError"></p>'+btn('保存草稿','saveMerchant',id,'primary'))
   }
   const fields={id,revision:m.revision}
   if(a==='saveMerchant'){
    Object.assign(fields,{title:get('#bizName').value.trim(),place:get('#bizPlace').value.trim(),promo:get('#bizPromo').value.trim(),km:Number(get('#bizKm :checked').value)})
    if([fields.title,fields.place,fields.promo].some(t=>!t||/[<>]/.test(t))){get('#bizError').textContent='请填写所有内容，避免使用尖括号。';return}
   }
   await call(a,fields);return refresh()
  }
  if(a==='user'){
   const m=data.members.find(m=>m.id===id)
   return modal(esc(m.name)+' · '+fmtId(id),'<p>账号管理</p><div class="controls">'+[m.suspended?'resume':'suspend',m.vip?'free':'vip'].map(op=>btn(verbs[op],op,id)).join('')+'</div>'+['附近热聊'].map((n,i)=>'<p>'+n+'</p><div class="controls">'+btn(verbs.mute,'mute',id+'-'+(i+1))+btn(verbs.unmute,'unmute',id+'-'+(i+1))+'</div>').join(''))
  }
  if(!bridge&&['invite','revoke','approveExit','rejectExit','review','mute','unmute','suspend','resume','vip','free','saveMerchant','archiveMerchant'].includes(a))return modal('仅限管理员手机','<p>请在手机运营中心完成此操作。</p>')
  if(a==='imageView'){
   const d=await call(a,{id})
   if(!/^[a-zA-Z0-9+/=]+$/.test(d.media))throw 409
   return modal('待审图片 #'+id,'<p>'+esc(d.body)+'</p><img alt="待审图片" src="data:image/jpeg;base64,'+d.media+'"><div class="controls">'+btn('拒绝','imageReject',id)+btn('通过并展示','imageAllow',id,'primary')+'</div>')
  }
  if(a==='imageAllow'||a==='imageReject'){
   const result=await call(a,{id})
   await refresh()
   if(result.status==='cancelled')modal('已取消','<p>内容已失效，未展示。</p>')
   return
  }
  if(a==='details'){
   const [kind,num]=k.split('-')
   const d=await call('details',{kind,id:+num})
   const media=d.media&&/^[a-zA-Z0-9+/=]+$/.test(d.media)?(d.kind==='voice'?'<audio controls src="data:audio/mp4;base64,'+d.media+'"></audio>':'<img alt="被举报的图片" src="data:image/jpeg;base64,'+d.media+'">'):''
   return modal('举报 #'+num+' · '+fmtId(d.target),'<p>'+esc(d.note)+'</p><p>'+esc(d.body||'无附加文字')+'</p>'+media+'<div class="controls">'+btn('结案','resolve',k)+(kind!=='member'?btn('撤回或隐藏','remove',k):'')+btn('管理成员','user',d.target)+'</div>')
  }
  if(demo)return modal('演示模式','<p>演示页不会修改真实数据。</p>')
  if(a==='pair'||a==='invite'){
   const r=await call(a)
   await refresh()
   return modal(a==='pair'?'电脑一次性登录码':'一次性邀请码','<p class="code">'+esc(r.code)+'</p><p>'+(a==='pair'?'2 分钟内有效。仅在自己电脑的本地运营后台输入，切勿转发。':'10 分钟内有效。请先核实受邀者已成年。其他有效码不受影响。')+'</p>')
  }
  if(a==='confirm'){
   const [op,key]=k.split(':')
   const [left,right]=key.split('-')
   const kind=names[left]?left:undefined
   const opened=kind==='exit'?data.cases.find(c=>c.kind==='exit'&&c.id===+right)?.ts:undefined
   await call(op,{opened,id:kind?+right:+left,kind,room:kind?undefined:+right||1})
   await refresh();return
  }
  if(verbs[a]){
   const [left,right]=k.split('-')
   const target=left==='exit'?fmtId(+right):names[left]?'案件 #'+right:a==='revoke'?'邀请 #'+left:fmtId(+left)+(right?(right==='1'?' · 附近热聊':' · 历史群聊'):'')
   modal('确认'+verbs[a]+'？','<p>'+esc(target)+'</p>'+btn('确认操作','confirm',a+':'+k,'primary'))
  }
 }
 const click=async e=>{
  if(e.target.classList.contains('shade')){e.target.remove();return}
  const b=e.target.closest('[data-act]')
  if(!b||busy)return
  busy=true
  try{await handle(b)}catch(e){error(e)}finally{busy=false}
 }
 root.addEventListener("click",click);root.addEventListener("input",input)
 netTimer=setInterval(poll,5000)
 document.addEventListener('visibilitychange',poll)
 timer=setInterval(async()=>{
  if(!data||busy||get('.shade')||document.hidden||root.activeElement?.matches('input,select')||demo)return
  busy=true;try{await refresh()}catch(e){error(e)}finally{busy=false}
 },30000)
 if(bridge){busy=true;root.innerHTML=base+'<div class="login">正在连接运营中心…</div>';refresh().catch(error).finally(()=>busy=false)}
 else login()
 return ()=>{disposed=true;clearInterval(timer);clearInterval(netTimer);document.removeEventListener('visibilitychange',poll);root.innerHTML='';root.removeEventListener('click',click);root.removeEventListener('input',input)}
}
if(document.getElementById('console'))mount(document.getElementById('console'))
else window.mountNearOps=mount
})()

;(()=>{
const host=$('ntOps')
let dispose
function leave(){
 if(host.hidden)return false
 dispose?.();dispose=null;host.hidden=true
 $('shell').inert=false;document.body.style.overflow=''
 return true
}
const originalClose=window.closeFull,originalOpen=window.fullOpen
window.closeFull=()=>{
 const shade=!host.hidden&&host.shadowRoot?.querySelector('.shade')
 if(shade){shade.remove();return true}
 return leave()||originalClose()
}
window.fullOpen=()=>!host.hidden||originalOpen()
$('opsLaunch').onclick=()=>{
 if(!data?.me?.admin||!host.hidden)return
 host.hidden=false
 $('shell').inert=true;document.body.style.overflow='hidden'
 dispose=mountNearOps(host,async args=>{
  await waitIdle()
  if(host.hidden||!data?.me?.admin)throw 403
  return rpc('operations',{...args,target:null,read:null,readThrough:0})
 },leave)
}
const oldRoom=window.openRoom
window.openRoom=(...args)=>{leave();oldRoom(...args)}
const update=window.updateFull
window.updateFull=d=>{
 update(d)
 $('opsLaunch').hidden=!d.me.admin
 if(!d.me.admin)leave()
 $('exitSection').hidden=!!d.me.admin
 $('exitRequest').hidden=!!d.me.admin
 const receipt=$('exitReceipt')
 const state={pending:'等待核验',review:'核验中',approved:'待本人确认',rejected:'申请已退回',cancelled:'已撤销'}[d.exit]
 receipt.hidden=!!d.me.admin||!state||!d.exitOpened
 receipt.replaceChildren()
 if(!receipt.hidden)receipt.append('注销申请 · '+state,document.createElement('br'),'本地时间 '+new Date(d.exitUpdated||d.exitOpened).toLocaleString('zh-CN'))
 const labels={pending:'撤销注销申请',review:'注销核验中',approved:'核验通过 · 确认注销',rejected:'申请已退回 · 重新申请'}
 show('exitRequest',labels[d.exit]||'申请注销账号')
 $('exitRequest').disabled=d.exit==='review'
 $('exitCancel').hidden=d.me.admin||!['review','approved'].includes(d.exit)
}
async function requestExit(cancel){
 const approved=!cancel&&data.exit==='approved',opened=data.exitOpened
 const number=data.me.number
 if(approved){
  if(!confirm('最终确认后账号将无法登录，公开资料将匿名化，动态和评论会隐藏。历史通信、举报和必要审计记录按规则保留。确认注销 '+number+'？'))return
  if(prompt('输入本人完整 NT 号以确认注销')!==number)return toast('号码未确认，账号未注销')
 }else if(!confirm(cancel?'撤销本次注销申请？':'提交后由组织者核验。最终确认前可撤销，提交申请不会注销账号。'))return
 try{
  await waitIdle()
  if(approved){
   const r=await rpc('confirmExit',{opened,number})
   if(r.closed){
    if(r.receipt?.closed)alert('注销已完成 · '+new Date(r.receipt.closed).toLocaleString('zh-CN')+'（本地时间）\n公开资料已匿名化，动态和评论已隐藏。历史通信和必要的审核记录仍会保留。')
    localStorage.removeItem(pref());location.reload()
   }
   return
  }
  const r=await rpc('exitRequest',{cancel})
  data.exit=r.exit;data.exitOpened=r.exitOpened;data.exitUpdated=r.exitUpdated;window.updateFull(data)
  toast(r.exit==='cancelled'?'已撤销':'已提交管理员核验')
 }catch{toast('提交未确认，请刷新后核对状态')}
}
$('exitRequest').onclick=()=>requestExit(data.exit==='pending')
$('exitCancel').onclick=()=>requestExit(true)
})()
