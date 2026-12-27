const $=id=>document.getElementById(id)
const dValue=id=>$(id).querySelector('input:checked').value
function dSelect(id,value){
 const inputs=$(id).querySelectorAll('input')
 const match=[...inputs].find(input=>input.value===value)
 ;(match||inputs[0]).checked=true
}
const themeColor=name=>getComputedStyle(document.documentElement).getPropertyValue(name).trim()
const threads=new Map(),chatImages=new Map();let imageDraft=null,attachmentBusy=false,voiceMode=false,hold=null,voiceAudio=null,voicePlaying=null;const voiceButtons=new Map();
let data=null,signing=false,seq=0,pending=null,view=null,locating=false,requesting=false,selected=null,lastIncoming=null,threadKey='',pauseQueued=false,reportTarget=null
const hints={451:'内容未通过安全审核，请修改后重试',400:'检查填写内容',402:'今日免费额度已用完',423:'该账号已被管理员暂停',426:'客户端和服务器版本不匹配，请升级 0.9.15',401:'登录失效或账号密码有误',403:'当前内测版本未授权或操作受限',408:'连接超时，请检查网络及服务器',409:'账号名或消息编号冲突',404:'图片不可用或无查看权限',413:'图片文件过大',422:'今日已发送20张图片',507:'内测图片存储额度已满',410:'邀请码无效、过期或已使用，请获取新码',429:'请求较频繁，稍后重试',495:'证书不匹配或过期，请核对服务器与时间',521:'内测服务未启动',503:'无法连接，请检查网络及服务器',504:'等待超时，请核对网络'}
function rpc(op,args={},code=''){
 return new Promise((ok,no)=>{
  if(pending)return no(429)
  const id=++seq
  const timer=setTimeout(()=>{pending=null;no(504)},14000)
  pending={id,ok,no,timer}
  try{NearLink.connectPair(id,code,JSON.stringify({version:12,reviewAware:true,nicknameAware:true,op,target:selected,read:foreground&&!document.hidden&&$('messages').classList.contains('active')?selected:null,readThrough:foreground&&!document.hidden&&$('messages').classList.contains('active')?threads.get(selected)?.readThrough||0:0,...args,areas:true,known:[...photos].map(([k,x])=>k+':'+x.rev)}))}catch{clearTimeout(timer);pending=null;no(503)}
 })
}
let serverOffset=0
window.ntReply=(id,v,serverTime)=>{
 if(!pending||pending.id!==id)return
 // Date headers are rounded to whole seconds. Ignore sub-second jitter.
 if(serverTime>0&&Math.abs(serverTime-Date.now()-serverOffset)>1500)serverOffset=serverTime-Date.now()
 const {ok,no,timer}=pending;pending=null;clearTimeout(timer)
 try{const r=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(v),a=>a.charCodeAt(0))));typeof r==='number'?no(r):ok(r)}catch{no(503)}
}
function show(id,v){
 const node=$(id)
 if(node.textContent!==String(v))node.textContent=v
}
let activeTab='near',feedScroll=0
function go(id){
 if(activeTab==='discover'&&id!=='discover')feedScroll=window.scrollY||0
 const sameTab=activeTab===id
 activeTab=id
 $('shell').classList.toggle('profile-screen',id==='me')
 if(id!=='discover')window.pausePosts?.()
 if(id!=='messages'){cancelHold();stopVoicePlayback()}
 document.querySelectorAll('.page').forEach(x=>x.classList.toggle('active',x.id===id))
 for(const button of document.querySelectorAll('.nav button')){
  const current=button.dataset.id===id
  button.classList.toggle('active',current)
  if(current)button.setAttribute('aria-current','page')
  else button.removeAttribute('aria-current')
 }
 $('shell').classList.toggle('chat-screen',id==='messages'&&!!activePeer())
 if(id!=='discover'||!sameTab)window.scrollTo(0,id==='discover'?feedScroll:0)
 if(id==='messages'){updateQuotaUI();renderChat();markRead()}
 if(id==='near'){
  if(view)setTimeout(()=>view?.invalidateSize(),50)
  else if(data)renderMap()
 }
 if(id==='messages'&&!pending&&!requesting&&data)sync()
 if(id==='me'){
  updateQuotaUI()
  window.refreshMyStats?.()
 }
 if(id==='discover')window.enterFeed?.()
}
function demoBack(){
 const menu=document.querySelector('.post-menu[open]')
 if(menu){menu.open=false;return true}
 const layer=['nicknameSheet','messageMenu','conversationMenu','panel','chatImageSheet','reportSheet','contentReport','commentSheet','profileSheet','profileSettings','membershipSheet','accountSettings','composer'].map(id=>$(id)).find(e=>e?.classList.contains('show'))||document.querySelector('.overlay.show')
 if(layer?.id==='accountSettings'&&foldSettings(layer))return true
 if(layer){if(layer.id==='nicknameSheet'&&nicknameSaving)return true;if(layer.id==='profileSettings'){closeProfileEditor();return true}if(layer.id==='accountSettings'){closeAccountSettings();return true}if(layer.id==='membershipSheet'){closeMembership();return true}hide(layer.id);if(layer.id==='chatImageSheet')$('largeChatImage').removeAttribute('src');return true}
 if(activeTab==='me'&&foldSettings($('me')))return true
 if(selected&&!$('chatActions').hidden){$('chatActions').hidden=true;return true}
 if($('messages').classList.contains('active')&&selected){if(!$('emojiList').hidden)hideEmoji();else closeChat();return true}
 if(!$('near').classList.contains('active')){go('near');return true}
 return false
}
function ask(title,text,action,label){
 $('panelFace').hidden=true;show('panelTitle',title);show('panelText',text);show('yes',label)
 $('yes').onclick=()=>{hide('panel');action()};$('panel').classList.add('show');syncAccountSurfaceAccess()
}
function passwordHint(input,hint){
 const value=input.value,missing=[]
 if(value.length<8||value.length>80)missing.push('8–80 位')
 if(!/[a-z]/i.test(value))missing.push('英文字母')
 if(!/[0-9]/.test(value))missing.push('数字')
 hint.classList.toggle('valid',!missing.length)
 hint.textContent=!value?'8–80 位，须含英文字母和数字':!missing.length?'✓ 密码格式符合要求':'8–80 位，含英文字母和数字 · '+(value.length<8?'还差 '+(8-value.length)+' 位':'缺少'+missing.join('和'))
 return !missing.length
}
$('pass').addEventListener('input',()=>{if(signing)passwordHint($('pass'),$('passRule'))})
function mode(){
 signing=!signing;$('extra').hidden=!signing;$('pass').autocomplete=signing?'new-password':'current-password';$('pass').placeholder=signing?'设置登录密码':'输入账号密码'
 if(signing){$('pass').setAttribute('aria-describedby','passRule');passwordHint($('pass'),$('passRule'))}
 else $('pass').removeAttribute('aria-describedby')
 show('mode',signing?'已有账号 · 登录':'首次使用 · 注册账号')
 show('title',signing?'创建你的账号':'欢迎回来');show('submit',signing?'注册并登录':'登录');show('error','')
}
$('mode').onclick=mode

function invite(){
 const raw=$('invite').value.normalize('NFKC').replace(/[^0-9]/g,'')
 return /^\d{10}$/.test(raw)?raw:null
}
$('invite').oninput=()=>show('hint',invite()?'邀请码格式正确':'请输入完整的 10 位数字')
$('access').onsubmit=async e=>{
 e.preventDefault()
 if(signing&&!$('agree').checked)return show('error','请确认已成年并阅读内测说明')
 const code=signing?invite():null,name=$('account').value.trim(),pass=$('pass').value,age=Number($('age').value)
 if(signing&&!code)return show('error','请输入 10 位一次性邀请码')
 if(signing&&!passwordHint($('pass'),$('passRule'))){
  $('pass').focus();return show('error','密码须为 8–80 位，同时包含英文字母和数字')
 }
 if(name.length<2||pass.length<8)return show('error','请检查用户名及密码')
 if(signing&&(!Number.isInteger(age)||age<18||age>110))return show('error','仅限成年人，请核对年龄')
 $('submit').disabled=true;show('error','正在连接…')
 try{
 await rpc(signing?'register':'login',{name,pass,age,face:$('face').value,gender:dValue('gender'),visible:$('showage').checked,invite:code,agree:true})
 $('pass').value=$('invite').value='';if(signing)mode()
 await sync()
 }catch(e){show('error',signing&&e===400&&pass.length<10?'注册未完成，请检查用户名或尝试 10 位以上密码':hints[e]||'连接失败')}finally{$('submit').disabled=false}
}
const mapOverview=[22,110]
let tiles=null,ownCircle=null,mapTimer=0,mapGeneration=0,mapFrame=null,mapInitFailed=false
function mapStatus(message,retry=false){
 show('tileState',message)
 $('mapStatus').hidden=!message
 $('tileRetry').hidden=!retry
 $('jumpToNearby').hidden=!message
}
// Keep adjacent visited tiles in Leaflet. WebView handles HTTP cache lifetimes.
const failedTiles=new Set()
function startTiles(){
 if(!view)return
 clearTimeout(mapTimer)
 const generation=++mapGeneration
 if(tiles)tiles.remove()
 failedTiles.clear()
 let loaded=0
 function loading(){
  if(generation!==mapGeneration)return
  clearTimeout(mapTimer)
  loaded=0
  mapStatus('地图加载中…')
  mapTimer=setTimeout(()=>{
   if(generation===mapGeneration)mapStatus('网络较慢，可先查看附近列表',true)
  },3500)
 }
 tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
  attribution:'© OpenStreetMap contributors',keepBuffer:3,
  updateWhenIdle:true,updateWhenZooming:false,maxNativeZoom:17
 })
 tiles.on('loading',loading)
 tiles.on('tileerror',event=>{
  if(generation===mapGeneration)failedTiles.add(event.tile)
 })
 tiles.on('tileunload',event=>failedTiles.delete(event.tile))
 tiles.on('tileload',event=>{
  if(generation!==mapGeneration)return
  failedTiles.delete(event.tile)
  loaded++
 })
 tiles.on('load',()=>{
  if(generation!==mapGeneration)return
  clearTimeout(mapTimer)
  const retry=failedTiles.size>0
  mapStatus(retry?(loaded?'部分地图加载失败':'地图加载失败，附近列表仍可用'):'',retry)
 })
 loading()
 tiles.addTo(view)
}
$('tileRetry').onclick=()=>{
 if(!view){mapInitFailed=false;renderMap();return}
 view.invalidateSize()
 if(!failedTiles.size){startTiles();return}
 // Retry only missing images. Leaflet's load/error listeners still own these tiles.
 for(const tile of failedTiles)tile.src=tile.src
}
$('jumpToNearby').onclick=()=>{
 const heading=$('nearbyList')
 heading.scrollIntoView({block:'start'})
 heading.focus({preventScroll:true})
}
function renderMap(){
 const cell=geoSharing()?data.cell:null
 $('roads').hidden=!cell;$('mapKey').hidden=!cell
 if(view){
  updateMapRegion(cell)
  return
 }
 if(mapFrame!==null||mapInitFailed||!$('near').classList.contains('active'))return
 mapStatus('正在准备地图…')
 // Let the page paint before Leaflet performs its initial layout.
 mapFrame=requestAnimationFrame(()=>{
  mapFrame=requestAnimationFrame(()=>{
   mapFrame=null
   if(data&&$('near').classList.contains('active'))initializeMap(geoSharing()?data.cell:null)
  })
 })
}
function updateMapRegion(cell){
 const center=cell?.join(',')||''
 if(center===mapCenter)return
 mapCenter=center
 if(!cell){
  removePin()
  ownCircle?.remove();ownCircle=null
  view.setView(mapOverview,3,{animate:false})
  return
 }
 if(ownCircle){ownCircle.setLatLng(cell);return}
 view.setView(cell,14,{animate:false})
 ownCircle=L.circle(cell,{radius:690,color:themeColor('--action'),fillOpacity:.13}).addTo(view)
   .bindTooltip('我的大致区域',{permanent:true,direction:'bottom',offset:[0,16]})
}
function initializeMap(cell){
 try{
  view=L.map('map',{maxZoom:17}).setView(cell||mapOverview,cell?14:3)
  mapCenter=''
  updateMapRegion(cell)
  $('empty').hidden=true
  mapPerson(data)
  startTiles()
 }catch{
  clearTimeout(mapTimer)
  mapGeneration++
  removePin()
  view?.remove()
  view=null
  tiles=null
  ownCircle=null
  mapInitFailed=true
  $('empty').hidden=true
  mapStatus('地图暂不可用，仍可使用附近列表',true)
 }
}
function nearbyPeople(d){
 if(!geoSharing())return []
 const gender=dValue('nearGender'),online=$('nearOnline').checked
 return d.peers.filter(p=>p.range&&(!online||p.online)&&(gender==='all'||p.gender===gender))
   .sort((a,b)=>Number(b.online)-Number(a.online)||a.range-b.range||a.id-b.id)
}
function renderNearby(d){
 $('nearFilters').hidden=!ntDemo&&(!geoSharing()||!d.cell)
}
for(const id of ['nearOnline','nearGender'])$(id).onchange=()=>{if(data){renderNearby(data);mapPerson(data)}}
function entry(p){return p.name+' '+p.gender+(p.age?' · '+p.age+'岁':'')}
function personRow(p,near=false){
 const row=document.createElement('div');row.className=near?'row':'row conversation-row'
 const face=document.createElement('button');face.type='button';face.className='avatar person-profile presence-avatar';face.setAttribute('aria-label','查看 '+p.name+' 的资料');paintFace(face,p);face.classList.toggle('presence-online',!!p.online)
 face.onclick=()=>showPeer(p.id)
 const info=document.createElement('button');info.type='button';info.className='info chat-entry';info.setAttribute('aria-label','与 '+p.name+' 聊天');const name=document.createElement('b');name.textContent=entry(p)
 const meta=document.createElement('div');meta.className='meta';meta.textContent=(near?ntDistance(p)+' · ':'')+(p.online?'在线':'暂未在线')
 if(!near&&threads.get(p.id)?.outbox.size){
  const hint=document.createElement('div');hint.className='preview';hint.textContent=[...threads.get(p.id).outbox.values()].some(m=>m.state!=='removed')?'有待确认消息':'已移除 · 可撤销';info.append(hint)
 }else if(!near&&p.recent){
  face.setAttribute('aria-label','查看 '+p.name+' 的资料，'+meta.textContent)
  face.classList.add('conversation-avatar')
  const preview=document.createElement('div');preview.className='preview';if(['image','voice'].includes(p.recent.kind)){
   const voice=p.recent.kind==='voice'
   preview.classList.add('media-preview')
   preview.innerHTML=voice?'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10v4m4-8v12m4-15v18m4-14v10m4-7v4"/></svg>':'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6q0-3 3-3h12q3 0 3 3v12q0 3-3 3H6q-3 0-3-3ZM4 18l6-6 3 3 3-3 5 5M15 7h.1"/></svg>'
   preview.append(voice?p.recent.body.replace(/^\[语音\]/,'语音'):'图片')
  }else preview.textContent=p.recent.body
  info.append(name,preview)
 }else info.append(name,meta)
 info.onclick=()=>openChat(p.id)
 if(near){const b=document.createElement('button');b.className='btn';b.textContent='聊天';b.onclick=()=>openChat(p.id);row.append(face,info,b);return row}
 const right=document.createElement('div');right.className='conversation-right'
 if(p.recent){const t=document.createElement('small');t.textContent=shortTime(p.recent.ts);right.append(t)}
 if(p.unread){const badge=document.createElement('span');badge.className='unread-count';badge.textContent=p.unread>99?'99+':p.unread;right.append(badge)}
 else if(!p.recent){const b=document.createElement('button');b.className='btn';b.textContent='聊天';right.append(b)}
 if(!p.recent&&!p.unread)right.onclick=()=>openChat(p.id);row.append(face,info,right)
 if(data?.conversationMenuSupport&&p.recent&&!contactsMode){
  row.classList.toggle('pinned-row',!!p.pinnedAt);if(p.pinnedAt){const mark=document.createElement('small');mark.className='pin-label';mark.textContent='置顶';name.append(mark)}
  const more=document.createElement('button')
  more.type='button';more.className='btn conversation-more';more.textContent='会话操作'
  more.setAttribute('aria-label',p.name+' 的会话操作')
  more.onclick=()=>openConversationMenu(p.id)
  row.append(more)
  bindConversationMenu(row,p.id)
 }
 if(data?.deleteSupport&&p.recent&&!contactsMode&&manageChats&&!data.conversationMenuSupport){const b=document.createElement('button');b.type='button';b.className='delete-conversation';b.textContent='删除';b.onclick=()=>confirmClear(p.id,true);row.append(b)}
 return row
}
function shortTime(ts){
 const date=new Date(ts),now=new Date()
 return date.toDateString()===now.toDateString()?date.toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}):date.toLocaleDateString('zh-CN',{month:'numeric',day:'numeric'})
}
function activePeer(){return data?.peers.find(p=>p.id===selected)}
// Persist only text. An ambiguous write keeps its nonce and needs explicit retry.
function persistPending(id,st){
 const entries=[...st.outbox.values()].filter(m=>m.kind==='text'&&m.state!=='removed').map(({text,ts,clientId})=>({text,ts,clientId}))
 try{
  if(!entries.length){window.Lab?.saveDraft?.('q'+id,'');return !window.Lab?.loadDraft?.('q'+id)}
  const value=JSON.stringify(entries)
  if(window.Lab?.savePending)return Lab.savePending(id,value)
  window.Lab?.saveDraft?.('q'+id,value)
  return window.Lab?.loadDraft?.('q'+id)===value
 }catch{return false}
}
function restorePending(id,st){
 try{
  const entries=JSON.parse(window.Lab?.loadDraft?.('q'+id)||'[]')
  for(const m of entries.slice(0,5)){
   if(!/^[a-f0-9]{32}$/.test(m.clientId)||typeof m.text!=='string'||m.text.length>500||
      !Number.isSafeInteger(m.ts)||Date.now()-m.ts>604800000||m.ts>Date.now())continue
   st.outbox.set(m.clientId,{kind:'text',text:m.text,clientId:m.clientId,ts:m.ts,state:'failed',restored:true})
  }
  if(entries.length!==st.outbox.size)persistPending(id,st)
 }catch{}
}
function chatState(id){
 if(!threads.has(id)){
  threads.set(id,{items:new Map(),outbox:new Map(),hasMore:false,loaded:false,peerRead:0,readThrough:0,failedMedia:new Set(),draft:'',visibilityRevision:0})
  restorePending(id,threads.get(id))
 }
 return threads.get(id)
}
function rememberedPhoto(id,peer,src){
 chatImages.delete(id);chatImages.set(id,{peer,src})
 while(chatImages.size>16)chatImages.delete(chatImages.keys().next().value)
}
function invalidateThread(peer,rev){
 const st=threads.get(peer)
 if(!st||!Number.isSafeInteger(rev)||rev===st.visibilityRevision)return
 st.visibilityRevision=rev;st.items.clear();st.loaded=false;st.hasMore=false;st.failedMedia.clear()
 for(const [id,value] of chatImages)if(value.peer===peer)chatImages.delete(id)
 if(selected===peer){threadKey='';stopVoicePlayback();hide('chatImageSheet');$('largeChatImage').removeAttribute('src')}
}
function mergeBatch(d){
 if(!d.selected)return
 const st=chatState(d.selected),list=d.messages||[]
 const priorSize=st.outbox.size
 invalidateThread(d.selected,d.chatRevision)
 // If many messages arrived while inactive, reset a disjoint recent window; history remains available.
 if(!st.loaded||(st.items.size&&list.length&&d.hasMore&&!list.some(m=>st.items.has(m.id)))){
  st.items.clear();st.hasMore=!!d.hasMore
 }
 st.loaded=true;st.peerRead=Math.max(st.peerRead,d.peerRead||0)
 for(const m of list){
  const draft=m.clientId&&st.outbox.get(m.clientId)
  if(draft?.kind==='image'||draft?.kind==='voice')rememberedPhoto(m.id,d.selected,draft.src)
  if(draft)st.outbox.delete(m.clientId)
  if(m.recalled){chatImages.delete(m.id);if(voicePlaying===m.id)stopVoicePlayback()}st.items.set(m.id,m)
 }
 if(d.ack){
  const draft=st.outbox.get(d.ack.clientId);if(draft?.kind==='image'||draft?.kind==='voice')rememberedPhoto(d.ack.id,d.selected,draft.src)
  st.outbox.delete(d.ack.clientId)
 }
 if(priorSize!==st.outbox.size)persistPending(d.selected,st)
}
function atBottom(){
 const box=$('thread')
 return box.scrollHeight-box.clientHeight-box.scrollTop<68
}
function markRead(){
 if(!selected||!foreground||document.hidden||!$('messages').classList.contains('active')||!atBottom())return
 const st=chatState(selected)
 for(const m of st.items.values())if(!m.mine)st.readThrough=Math.max(st.readThrough,m.id)
}
function showPhoto(src){
 if(!src)return
 $('largeChatImage').src=src;$('chatImageSheet').classList.add('show')
}
$('closeImage').onclick=()=>{hide('chatImageSheet');$('largeChatImage').removeAttribute('src')}
function voiceSeconds(src){
 // MP4 movie header contains duration; no network or media playback required.
 try{
  const raw=atob(src.split(',')[1]),u32=i=>raw.charCodeAt(i)*16777216+raw.charCodeAt(i+1)*65536+raw.charCodeAt(i+2)*256+raw.charCodeAt(i+3);
  const box=(a,z,t)=>{for(let i=a;i+8<=z;){const n=u32(i);if(n<8||n>z-i)break;if(raw.slice(i+4,i+8)===t)return [i+8,i+n];i+=n}return null}
  const moov=box(0,raw.length,'moov'),h=moov&&box(moov[0],moov[1],'mvhd');if(!h)return null
  const i=h[0],v=raw.charCodeAt(i),offset=v===1?20:v===0?12:-1;if(offset<0||i+offset+(v===1?12:8)>h[1])return null
  const scale=u32(i+offset),duration=v===1?u32(i+offset+4)*4294967296+u32(i+offset+8):u32(i+offset+4)
  const sec=duration/scale;return Number.isFinite(sec)&&sec>0&&sec<=16?Math.max(1,Math.ceil(sec)):null
 }catch{return null}
}
function updateVoiceButtons(){for(const [key,b] of voiceButtons)b.classList.toggle('playing',voicePlaying===key)}
function stopVoicePlayback(){
 const a=voiceAudio;voiceAudio=null;voicePlaying=null
 if(a){a.onended=a.onerror=null;try{a.pause();a.removeAttribute('src');a.load()}catch{}}
 updateVoiceButtons()
}
function playVoice(key,src){
 if(voicePlaying===key){stopVoicePlayback();return}
 stopVoicePlayback()
 const a=document.createElement('audio');voiceAudio=a;voicePlaying=key
 a.src=src;a.onended=()=>{if(voiceAudio===a)stopVoicePlayback()};a.onerror=()=>{if(voiceAudio===a){stopVoicePlayback();toast('语音播放失败')}}
 updateVoiceButtons()
 try{Promise.resolve(a.play()).catch(()=>{if(voiceAudio===a){stopVoicePlayback();toast('语音播放失败，请重试')}})}catch{stopVoicePlayback();toast('语音播放失败')}
}
function canRecallMessage(m){
 return data?.recallSupport&&m.mine&&!m.recalled&&Date.now()-m.ts<=120000
}
// WebView can retarget the release click to the newly opened sheet, even to
// an action under the finger. Only accept a fresh tap or keyboard activation.
for(const id of ['messageMenu','conversationMenu']){
 const sheet=$(id)
 let pressed=false
 sheet.addEventListener?.('pointerdown',()=>{pressed=true},true)
 sheet.addEventListener?.('pointercancel',()=>{pressed=false},true)
 sheet.addEventListener?.('click',e=>{
  if(e.detail>0&&!pressed){e.preventDefault();e.stopImmediatePropagation()}
  pressed=false
 },true)
}
function openMessageMenu(peer,m){
 if(!foreground||document.hidden||activeTab!=='messages'||selected!==peer||!chatState(peer).items.has(m.id))return
 const recall=$('menuRecall'),remove=$('menuDeleteMessage')
 recall.hidden=!canRecallMessage(m);remove.hidden=!data?.deleteSupport
 if(recall.hidden&&remove.hidden)return
 recall.onclick=()=>{
  hide('messageMenu')
  if(!canRecallMessage(m))return toast('已超过可撤回时间')
  ask('撤回消息','对方可能已经看过这条消息，确定撤回？',()=>sync('recall',{target:peer,messageId:m.id}),'撤回')
 }
 remove.onclick=()=>{hide('messageMenu');confirmDelete(peer,m.id)}
 $('messageMenu').classList.add('show')
 const firstAction=recall.hidden?remove:recall
 firstAction.focus()
}
function threadFace(person,action){
 const face=document.createElement('button')
 face.type='button';face.className='thread-face avatar'
 face.setAttribute('aria-label','打开资料 · '+person.name)
 face.onclick=action;paintFace(face,person)
 return face
}
function messageNode(m,st,peer,showTime=true){
 const line=document.createElement('div');line.className='chat-message'+(m.mine||m.state?' outgoing':' incoming')
 if(m.state==='removed'){
  const bar=document.createElement('div'),undo=document.createElement('button')
  bar.className='message-meta failed';bar.setAttribute('role','status');bar.append('已移除')
  undo.type='button';undo.textContent='撤销'
  undo.onclick=()=>{
   if(st.outbox.get(m.clientId)!==m||m.state!=='removed')return
   m.state='failed'
   if(!persistPending(peer,st)){m.state='removed';toast('保存失败，请重试');return}
   clearTimeout(m.undoTimer);renderChat();renderConversations()
  }
  bar.append(undo);line.append(bar);return line
 }
 const bubble=document.createElement('div');bubble.className='bubble'+(m.mine||m.state?' mine':'')+(m.kind==='image'?' image-bubble':m.kind==='voice'?' voice-bubble':'')
 if(m.kind==='voice'){
  const src=m.src||chatImages.get(m.id)?.src,key=m.id||m.clientId
  const sec=src?voiceSeconds(src):null
  const b=document.createElement('button');b.type='button';b.className='voice-play';b.setAttribute('aria-label',sec?'播放 '+sec+' 秒语音':'播放语音');b.style.minWidth=sec?Math.min(210,92+sec*7)+'px':'108px'
  const glyph=document.createElement('span');glyph.className='voice-glyph';glyph.textContent='◖)))';glyph.setAttribute('aria-hidden','true')
  const time=document.createElement('span');time.className='voice-length';time.textContent=sec?sec+'″':'语音'
  if(!src&&st.failedMedia.has(m.id)){
   time.textContent='点击重试'
   b.setAttribute('aria-label','语音加载失败，点击重试')
  }
  b.append(glyph,time);b.classList.toggle('playing',voicePlaying===key);voiceButtons.set(key,b)
  b.onclick=async()=>{if(src)return playVoice(key,src)
   b.disabled=true;time.textContent='加载中…'
   let url
   try{url=await fetchVoice(peer,m.id)}finally{b.disabled=false;time.textContent=st.failedMedia.has(m.id)?'点击重试':'语音'}
   if(url&&selected===peer&&foreground&&!document.hidden&&$('messages').classList.contains('active')&&chatState(peer).items.get(m.id)?.kind==='voice')playVoice(key,url)}
  bubble.append(b)
 }else if(m.kind==='image'){
  const src=m.src||chatImages.get(m.id)?.src
  if(src){
   const img=document.createElement('img');img.className='chat-photo';img.alt='聊天图片';img.src=src;img.onclick=()=>showPhoto(src);bubble.append(img)
  }else{
   const load=document.createElement('button');load.type='button';load.className='image-placeholder';load.textContent=st.failedMedia.has(m.id)?'图片加载失败 · 点击重试':'▧  查看图片'
   load.onclick=()=>fetchImage(peer,m.id,true);bubble.append(load)
  }
 }else bubble.textContent=m.text??m.body??''
 const sender=m.mine||m.state?data.me:data.peers.find(x=>x.id===peer)
 if(sender)line.append(threadFace(sender,()=>window.openSocialProfile(sender.id)))
 line.append(bubble)
 const meta=document.createElement('div');meta.className='message-meta'
 if(showTime){const time=document.createElement('span');time.textContent=shortTime(m.ts);meta.append(time)}
 if(m.state){
  const status=document.createElement('span');status.textContent=m.state==='queued'?'等待发送…':m.state==='sending'?'发送中…':m.restored?'待确认':'发送失败';meta.append(status)
  if(m.state==='failed'){
   meta.classList.add('failed')
   const retry=document.createElement('button');retry.type='button';retry.textContent='重试';retry.onclick=async()=>{
    if(requesting||pending)return toast('正在同步，请稍后重试')
    if(m.restored){
     if(!await sync()||selected!==peer||!st.outbox.has(m.clientId))return
     m.restored=false
    }
    await sendItem(peer,m)
   }
   const remove=document.createElement('button');remove.type='button';remove.textContent='移除';remove.onclick=()=>{ask('移除待发消息？','移除后可在当前会话内撤销，保留 10 秒。',()=>{
    if(st.outbox.get(m.clientId)!==m||m.state!=='failed')return
    m.state='removed'
    if(!persistPending(peer,st)){m.state='failed';toast('无法移除，请重试');return}
    m.undoTimer=setTimeout(()=>{
     if(threads.get(peer)!==st||st.outbox.get(m.clientId)!==m||m.state!=='removed')return
     st.outbox.delete(m.clientId);renderChat();renderConversations()
    },10000)
    renderChat();renderConversations()
   },'移除')}
   meta.append(retry,remove)
  }
 }else if(m.mine){
  const status=document.createElement('span');status.textContent=m.id<=st.peerRead?'已读':'已发送';status.className=m.id<=st.peerRead?'read-status':'';meta.append(status)
 }
 if(!m.state&&(data?.deleteSupport||canRecallMessage(m))){
  const more=document.createElement('button')
  more.type='button';more.className='message-more';more.textContent='消息操作'
  more.setAttribute('aria-label','这条消息的操作')
  more.onclick=()=>openMessageMenu(peer,m)
  line.append(more)
  // Long press on the message, not the metadata; cancel when the finger moves to scroll.
  let timer=null,x=0,y=0,pointer=null,suppressUntil=0
  const stop=()=>{if(timer!==null)clearTimeout(timer);timer=null;pointer=null}
  bubble.onpointerdown=e=>{if(e.button>0||e.isPrimary===false)return;stop();suppressUntil=0;pointer=e.pointerId;x=e.clientX;y=e.clientY;timer=setTimeout(()=>{timer=null;suppressUntil=Date.now()+1000;openMessageMenu(peer,m)},550)}
  bubble.onpointermove=e=>{if(e.pointerId===pointer&&(Math.abs(e.clientX-x)>12||Math.abs(e.clientY-y)>12))stop()}
  bubble.onpointerup=stop;bubble.onpointercancel=stop;bubble.onpointerleave=stop
  bubble.oncontextmenu=e=>{e.preventDefault();stop();if(Date.now()>suppressUntil){suppressUntil=Date.now()+1000;openMessageMenu(peer,m)}}
  bubble.addEventListener?.('click',e=>{if(Date.now()<suppressUntil){e.preventDefault();e.stopImmediatePropagation()}},true)
 }
 line.append(meta);return line
}
let forceBottom=false
function renderChat(preserve=false){
 const p=activePeer()
 $('inbox').hidden=!!p;$('conversation').hidden=!p;$('shell').classList.toggle('chat-screen',!!p&&$('messages').classList.contains('active'))
 if(!p)return
 show('peerName',entry(p));show('peerState',p.online?'在线':'暂未在线');$('peerState').classList.toggle('online',!!p.online);paintFace($('peerFace'),p)
 $('peerFace').setAttribute('aria-label','查看 '+p.name+' 的资料')
 $('peerFace').classList.toggle('presence-online',!!p.online)
 const st=chatState(p.id),list=[...st.items.values()].sort((a,b)=>a.id-b.id),out=[...st.outbox.values()]
 const key=JSON.stringify([p.id,p.rev,p.name,data.me.rev,data.me.name,st.loaded,st.peerRead,list.map(m=>[m.id,m.recalled,m.body,chatImages.has(m.id),st.failedMedia.has(m.id)]),out.map(m=>[m.clientId,m.state])])
 $('loadEarlier').hidden=!st.hasMore||!st.loaded;$('loadEarlier').disabled=requesting
 if(threadKey!==key){
  const box=$('thread'),oldTop=box.scrollTop,oldHeight=box.scrollHeight,wasBottom=atBottom()
  box.replaceChildren();voiceButtons.clear()
  if(!list.length&&!out.length){const empty=document.createElement('div');empty.className='empty-chat';empty.textContent=st.loaded?'发出第一声问候吧':'同步消息中…';box.append(empty)}
  let previous
  for(const m of list){
   box.append(messageNode(m,st,p.id,!previous||m.mine!==previous.mine||m.ts-previous.ts>=120000))
   previous=m
  }
  for(const m of out)box.append(messageNode(m,st,p.id))
  if(preserve)box.scrollTop=Math.max(0,oldTop+box.scrollHeight-oldHeight)
  else if(forceBottom||wasBottom)box.scrollTop=box.scrollHeight
  else box.scrollTop=oldTop
  forceBottom=false;threadKey=key
 }
 markRead()
}
$('thread').onscroll=markRead
function paintComposer(){
 $('voiceModeHint').hidden=!voiceMode||!!hold
 const canSend=!voiceMode&&(!!imageDraft||!!$('msg').value.trim())
 $('msg').hidden=voiceMode||!!imageDraft;$('holdVoice').hidden=!voiceMode;$('send-chat').hidden=!canSend
 $('attachImage').hidden=canSend
 $('voiceBtn').classList.toggle('voice-active',voiceMode);$('voiceBtn').setAttribute('aria-label',voiceMode?'切换文字输入':'切换语音输入')
}
$('msg').oninput=paintComposer
function clearDraft(){
 hideEmoji()
 cancelHold();voiceMode=false
 imageDraft=null;$('imageDraft').hidden=true;$('draftPreview').removeAttribute('src');paintComposer()
}
let chatOrigin=null
function openChat(id,source=0){
 if(!data?.peers.some(p=>p.id===id))return toast('该用户暂不可见')
 if(activeTab!=='messages')chatOrigin={tab:activeTab,scroll:window.scrollY}
 const hint=$('chatTopic')
 hint.hidden=!source
 hint.onclick=()=>{
  if($('msg').value.trim())return toast('已保留当前草稿')
  $('msg').value='你好，看到你刚发的动态，想问一下'
  $('msg').dispatchEvent(new Event('input'));$('msg').focus();hint.hidden=true
 }
 if(selected!==id){if(selected)chatState(selected).draft=$('msg').value;stopVoicePlayback();selected=id;threadKey='';$('msg').value=chatState(id).draft;clearDraft();forceBottom=true;$('chatActions').hidden=true}
 go('messages')
}
function closeChat(){const origin=chatOrigin;chatOrigin=null;$('chatTopic').hidden=true;if(selected)chatState(selected).draft=$('msg').value;stopVoicePlayback();selected=null;threadKey='';$('msg').value='';clearDraft();$('chatActions').hidden=true;renderChat()
 if(origin){
  window.restoringFeed=origin.tab==='discover'
  go(origin.tab);window.restoringFeed=false
  window.scrollTo(0,origin.scroll)
 }
 if(!pending&&!requesting)sync()
}
$('backChats').onclick=()=>demoBack()
$('chatMore').onclick=()=>$('chatActions').hidden=!$('chatActions').hidden
async function waitIdle(){
 const until=Date.now()+15000
 while(pending&&Date.now()<until)await new Promise(r=>setTimeout(r,80))
 if(pending)throw 504
}
async function loadEarlier(){
 const peer=selected
 if(!peer||requesting)return
 const st=chatState(peer),before=Math.min(...st.items.keys())
 if(!st.hasMore||!Number.isSafeInteger(before))return
 requesting=true;$('loadEarlier').disabled=true
 try{
  await waitIdle();const r=await rpc('history',{target:peer,before})
  if(r.target!==peer||!r.history)throw 503
  if(Number.isSafeInteger(r.chatRevision)&&r.chatRevision!==st.visibilityRevision){invalidateThread(peer,r.chatRevision);const fresh=await rpc('sync',{target:peer});render(fresh);return}
  for(const m of r.messages){if(m.recalled){chatImages.delete(m.id);if(voicePlaying===m.id)stopVoicePlayback()}st.items.set(m.id,m)}
  st.hasMore=r.hasMore;st.peerRead=Math.max(st.peerRead,r.peerRead||0)
  if(selected===peer)renderChat(true)
 }catch(e){toast(hints[e]||'历史消息加载失败')}finally{requesting=false;$('loadEarlier').disabled=false}
}
$('loadEarlier').onclick=loadEarlier
async function fetchImage(peer,id,open=false){
 if(!data?.peers.some(p=>p.id===peer))return
 const cached=chatImages.get(id)
 if(cached?.peer===peer){if(open)showPhoto(cached.src);return}
 if(requesting){if(open)toast('请稍等，正在同步');return}
 requesting=true
 const st=chatState(peer)
 try{
  await waitIdle();const r=await rpc('image',{target:peer,messageId:id})
  if(r.messageId!==id||typeof r.jpeg!=='string'||r.jpeg.length>175000||!/^[/]9j[/][a-zA-Z0-9+/]+=*$/.test(r.jpeg))throw 503
  st.failedMedia.delete(id);const src='data:image/jpeg;base64,'+r.jpeg;rememberedPhoto(id,peer,src)
  if(open&&selected===peer)showPhoto(src)
 }catch(e){st.failedMedia.add(id);if(open)toast(hints[e]||'图片加载失败')}finally{requesting=false;if(selected===peer)renderChat()}
}
async function fetchVoice(peer,id,quiet=false){
 if(requesting||pending){if(!quiet)toast('正在同步，请稍候');return null}
 requesting=true
 try{await waitIdle();const r=await rpc('voice',{target:peer,messageId:id});if(r.messageId!==id||typeof r.audio!=='string'||r.audio.length>135000||! /^[A-Za-z0-9+/]+=*$/.test(r.audio))throw 503;const src='data:audio/mp4;base64,'+r.audio;if(chatState(peer).items.get(id)?.kind!=='voice')return null;chatState(peer).failedMedia.delete(id);rememberedPhoto(id,peer,src);return src}
 catch(e){chatState(peer).failedMedia.add(id);if(!quiet)toast(e===404?'语音已不可用':'语音加载失败，点击重试');return null}finally{requesting=false;if(selected===peer)renderChat()}
}
setInterval(()=>{
 if(!selected||pending||requesting||!foreground||document.hidden||!$('messages').classList.contains('active')||!atBottom())return
 const st=chatState(selected),m=[...st.items.values()].sort((a,b)=>a.id-b.id).slice(-3).find(m=>['image','voice'].includes(m.kind)&&!chatImages.has(m.id)&&!st.failedMedia.has(m.id))
 if(m){if(m.kind==='voice')fetchVoice(selected,m.id,true);else fetchImage(selected,m.id)}
},1400)
// Interpolate only the display between server samples. The server owns usage and expiry.
let quotaWarned=false,quotaSample=null,quotaStart=0,quotaPausedAt=null
let expiryRequestedFor=0
function clockDigits(value){return String(value).padStart(2,'0')}
function memberTimeLabel(seconds){
 if(seconds<=0)return '待同步'
 if(seconds>86400)return Math.ceil(seconds/86400)+' 天'
 return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(clockDigits).join(':')
}
function quotaNow(){return window.performance?.now()??Date.now()}
function sampleQuota(q){
 const now=quotaNow()
 const paused=!foreground||document.hidden
 // Keep the fractional second across 2.5 s polls to avoid a repeated or skipped tick.
 const predictedEnd=quotaStart+(quotaSample?.left||0)*1000
 const observedEnd=now+q.left*1000
 const continuous=quotaSample&&!q.vip&&!quotaSample.vip&&quotaPausedAt===null&&!paused&&
   quotaSample.day===q.day&&Math.abs(observedEnd-predictedEnd)<1000
 quotaStart=continuous?predictedEnd-q.left*1000:now
 quotaPausedAt=paused?now:null
 quotaSample=q
}
function elapsedQuotaSeconds(){
 return Math.max(0,Math.floor(((quotaPausedAt??quotaNow())-quotaStart)/1000))
}
function freeSeconds(q){
 // The server only accounts for gaps of at most ten seconds between samples.
 return Math.max(0,q.left-Math.min(10,elapsedQuotaSeconds()))
}
function quotaAvailable(){
 const q=data.quota
 return q.vip?q.until>Date.now()+serverOffset:freeSeconds(q)>0
}
function updateQuotaUI(){
 const q=data?.quota
 if(!q)return
 if(q!==quotaSample)sampleQuota(q)
 const seconds=q.vip?Math.max(0,Math.ceil((q.until-Date.now()-serverOffset)/1000)):0
 const expired=q.vip&&!seconds
 const left=freeSeconds(q)
 const active=foreground&&!document.hidden
 const allowed=q.vip?!expired:left>0
 const waiting=expired||(!q.vip&&!left&&q.left>0)
 show('myTier',expired?'待同步':q.vip?'内测会员':'免费用户')
 $('freeQuota').hidden=!!q.vip
 $('activeMembership').hidden=!q.vip
 show('vipStatus',expired?'会员到期，待确认':q.vip?'会员生效中':'月度会员')
 show('membershipOffer',expired?'正在核对剩余时长':q.vip?'有效期内不限时畅聊':'¥5.9 / 30 天 · 方案预览')
 if(q.vip){
  show('memberRemaining',memberTimeLabel(seconds))
  const end=new Date(q.until).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false})
  show('vipExpiry',end+' 到期（北京时间）')
 }else{
  const pct=Math.min(100,Math.ceil(left/36))
  $('myBenefits').style.setProperty('--quota-percent',pct+'%')
  $('quotaProgress').setAttribute('aria-valuenow',String(pct))
  show('freeRemaining',clockDigits(Math.floor(left/60))+':'+clockDigits(left%60))
  const stale=left>0&&elapsedQuotaSeconds()>=10
  show('quotaState',waiting||stale?'待同步':!left?'已用完':active?'':'已暂停')
 }
 $('msg').disabled=$('send-chat').disabled=$('attachImage').disabled=$('holdVoice').disabled=!allowed
 $('quotaExhausted').hidden=allowed
 show('quotaReason',waiting?'正在确认可用时长。':'今日免费时长已用完，明日恢复。')
 if(q.vip||left>300)quotaWarned=false
 else if(left>0&&!quotaWarned&&active&&$('messages').classList.contains('active')){
  quotaWarned=true
  toast('今日免费时长不足5分钟，详情见我的')
 }
 if(!allowed&&hold)cancelHold()
 if(!expired)expiryRequestedFor=0
 if(expired&&active&&!pending&&!requesting&&expiryRequestedFor!==q.until){
  expiryRequestedFor=q.until
  void sync()
 }
}
setInterval(()=>{
 if(!data?.quota||!foreground||document.hidden)return
 const q=data.quota
 if(q.vip){
  const remaining=q.until-Date.now()-serverOffset
  // Day labels refresh on regular sync. Only tick locally on the last day.
  if(remaining>86400000||remaining>0&&activeTab!=='me')return
 }
 if(activeTab==='me'||activeTab==='messages'||q.vip)updateQuotaUI()
},1000)
function renderBlocks(){
 const box=$('blockList');box.replaceChildren()
 for(const p of data.ownedBlocks){
  const r=document.createElement('div');r.className='settings';const label=document.createElement('span');label.textContent=p.name
  const b=document.createElement('button');b.className='btn';b.textContent='解除';b.onclick=()=>sync('unblock',{target:p.id});r.append(label,b);box.append(r)
 }
 if(!data.ownedBlocks.length)box.textContent='暂无拉黑用户'
}
$('openBlocks').onclick=()=>{
 const list=$('blockList')
 list.hidden=!list.hidden
 $('openBlocks').setAttribute('aria-expanded',String(!list.hidden))
 if(data&&!list.hidden)renderBlocks()
}
// Native notification bridge exposes only status, a validated conversation ID and a monotonic displayed watermark.
window.ntNotifyStatus=()=>{
 let enabled=false,running=false,permitted=false
 try{enabled=NativeNotice.enabled();running=NativeNotice.running();permitted=NativeNotice.permitted()}catch{}
 const supported=data?.notificationSupport===true&&!!window.NativeNotice
 $('noticeToggle').disabled=!supported
 const linked=window.NativeNotice?.connected?.()??window.ntStreamReady?.()
 const label=!supported?'待升级':!permitted?'待授权':!enabled?'未开启':!running?'已暂停':linked===false?'重连中':'已开启'
 show('noticeToggle',!supported?'待升级':!permitted?'去设置':enabled&&running?'关闭':enabled?'恢复提醒':'开启')
 show('noticeStatus',!supported?'请先更新 0.9.15 服务端':!permitted?'请允许系统消息通知':enabled&&running&&linked===false?'网络连接恢复中':enabled&&running?'后台提醒运行中 · 锁屏时尝试接收消息':enabled?'已暂停 · 点击恢复提醒':'未开启 · 点击开启后可进行锁屏测试')
 show('noticeShortcut','提醒'+label)
 show('myNoticeStatus',label)
}
$('noticeToggle').onclick=()=>{
 if(!data?.notificationSupport||!window.NativeNotice)return toast('请先更新服务端')
 try{if(!NativeNotice.permitted())return NativeNotice.settings();NativeNotice.change(!(NativeNotice.enabled()&&NativeNotice.running()))}catch{toast('通知设置不可用')}
}
$('noticeSettings').onclick=()=>{try{NativeNotice.settings()}catch{}}
$('noticeShortcut').onclick=()=>{
 if(!$('me').classList.contains('active'))go('me')
 $('notificationCard').open=true
 $('notificationCard').scrollIntoView?.({block:'center'})
 $('notificationCard').querySelector('summary')?.focus({preventScroll:true})
 ntNotifyStatus()
}
window.ntOpenNotification=()=>{
 if(!data||!foreground||document.hidden)return
 let peer=0
 try{peer=NativeNotice.takePeer()}catch{}
 if(!Number.isSafeInteger(peer)||peer<=0)return
 for(const id of ['nicknameSheet','messageMenu','conversationMenu','profileSheet','commentSheet','contentReport','composer','panel','reportSheet','chatImageSheet','profileSettings','membershipSheet','accountSettings'])hide(id)
 if(data.peers.some(p=>p.id===peer))openChat(peer)
 else{closeChat();go('messages')}
}
$('updateCheck').onclick=()=>{try{NativeUpdate.check(true)}catch{toast('当前环境不支持安装更新')}}
$('publishRelease').onclick=()=>{
 const code=$('publishCode').value.trim()
 if(!/^\d{10}$/.test(code))return toast('请输入10位发布授权码')
 try{NativeUpdate.publish(code);$('publishCode').value=''}catch{toast('发布失败')}
}
let contactsMode=false,manageChats=false,menuPeer=null,listPress=null
function openConversationMenu(peer){
 const p=data?.peers.find(p=>p.id===peer&&p.recent)
 if(!p||!data.conversationMenuSupport)return
 menuPeer=peer;show('conversationMenuName',p.name);show('pinConversation',p.pinnedAt?'取消置顶':'置顶会话')
 $('conversationMenu').classList.add('show')
}
function bindConversationMenu(row,peer){
 let timer=null,x=0,y=0,pointer=null,suppressUntil=0
 const stop=()=>{if(timer!==null)clearTimeout(timer);timer=null;if(listPress===row)listPress=null;pointer=null}
 const open=()=>{stop();suppressUntil=Date.now()+1200;openConversationMenu(peer)}
 row.onpointerdown=e=>{if(e.button>0||e.isPrimary===false||e.target?.closest?.('.conversation-more'))return;stop();suppressUntil=0;x=e.clientX;y=e.clientY;pointer=e.pointerId;listPress=row;timer=setTimeout(open,520)}
 row.onpointermove=e=>{if(pointer===e.pointerId&&(Math.abs(e.clientX-x)>12||Math.abs(e.clientY-y)>12))stop()}
 row.onpointerup=stop;row.onpointercancel=stop;row.onpointerleave=stop
 row.oncontextmenu=e=>{e.preventDefault();if(Date.now()>suppressUntil)open()}
 row.addEventListener?.('click',e=>{if(Date.now()<suppressUntil){e.preventDefault();e.stopImmediatePropagation()}},true)
}
$('conversationCancel').onclick=()=>hide('conversationMenu')
$('conversationDelete').onclick=()=>{const peer=menuPeer;hide('conversationMenu');if(peer)confirmClear(peer,true)}
$('pinConversation').onclick=async()=>{
 const peer=menuPeer,p=data?.peers.find(x=>x.id===peer)
 if(!p||requesting)return toast('正在同步，请稍后再试')
 hide('conversationMenu');requesting=true
 try{await waitIdle();const d=await rpc('pinChat',{target:peer,pinned:!p.pinnedAt,read:null,readThrough:0});const updated=d.peers?.find(x=>x.id===peer);if(!d.conversationMenuSupport||!updated||!!updated.pinnedAt===!!p.pinnedAt)throw 503;render(d);toast(p.pinnedAt?'已取消置顶':'已置顶')}
 catch(e){toast(hints[e]||'操作失败，请重试')}finally{requesting=false}
}
function renderConversations(){
 if(!data||listPress)return
 const list=$('conversations');list.replaceChildren();show('inboxHint',contactsMode?'选择联系人开始聊天':data.conversationMenuSupport?'长按会话可置顶或删除':'内测成员与会话');$('manageChats').hidden=!data.deleteSupport||contactsMode||!!data.conversationMenuSupport;show('manageChats',manageChats?'完成':'管理')
 const query=$('chatSearch').value.trim().toLocaleLowerCase()
 const peers=data.peers.filter(p=>(contactsMode||p.recent)&&p.name.toLocaleLowerCase().includes(query))
 for(const p of [...peers].sort((a,b)=>(!contactsMode?(b.pinnedAt||0)-(a.pinnedAt||0):0)||(b.recent?.id||0)-(a.recent?.id||0)))list.append(personRow(p))
 if(!peers.length){
  const note=document.createElement('div');note.className='empty-chat';note.textContent=query?'没有匹配的结果':contactsMode?'暂无其他测试成员':'暂无会话'
  list.append(note)
  if(!contactsMode&&!query){const start=document.createElement('button');start.className='btn';start.textContent='查看联系人';start.onclick=()=>{contactsMode=true;renderConversations()};list.append(start)}
 }
 $('chatAll').classList.toggle('selected',!contactsMode);$('chatContacts').classList.toggle('selected',contactsMode)
}
$('chatSearch').oninput=renderConversations
$('chatAll').onclick=()=>{contactsMode=false;manageChats=false;renderConversations()}
$('manageChats').onclick=()=>{manageChats=!manageChats;renderConversations()}
$('chatContacts').onclick=()=>{contactsMode=true;manageChats=false;renderConversations()}
function render(d){
 if(d.version!==12)throw 426
 const first=!data;data=d
 if(first){
  try{for(const id of JSON.parse(window.Lab?.pendingPeers?.()||'[]')){
   if(d.peers.some(p=>p.id===id))chatState(id)
   else window.Lab?.saveDraft?.('q'+id,'')
  }}catch{}
 }
 if(d.quota)sampleQuota(d.quota)
 $('clearChat').hidden=!d.deleteSupport
 for(const p of d.peers)invalidateThread(p.id,p.chatRevision)
 mergeBatch(d)
 const me=d.me
 remember(me);for(const p of d.peers)remember(p)
 const allowed=new Set([me.id,...d.peers.map(p=>p.id)])
 photos.forEach((_,k)=>{if(!allowed.has(k))photos.delete(k)})
 for(const k of threads.keys())if(!allowed.has(k)){threads.delete(k);window.Lab?.saveDraft?.('q'+k,'')}
 for(const [k,v] of chatImages)if(!allowed.has(v.peer))chatImages.delete(k)
 if(first){
  $('welcome').hidden=true;$('shell').hidden=false;show('error','')
  $('bio').value=me.bio;$('visible').checked=me.visible
  go('near');setTimeout(geoTick,1200)
  try{$('publishTools').hidden=!NativeUpdate.canPublish();NativeUpdate.check(false)}catch{}
 }
 if(selected&&!activePeer()){stopVoicePlayback();selected=null;threadKey='';$('msg').value='';clearDraft();hide('chatImageSheet');$('largeChatImage').removeAttribute('src')}
 const unread=d.peers.reduce((v,p)=>v+p.unread,0)
 $('unreadBadge').hidden=!unread;show('unreadBadge',unread>99?'99+':unread)
 $('status').classList.remove('disconnected')
 show('status','已连接 · '+d.peers.filter(p=>p.online).length+' 人在线')
 show('reviewMode',d.reviewSupport?(d.imageReview==='manual'?'文字规则检测已开启 · 图片须人工审核':'文字规则检测已开启 · 图片审核暂未启用'):'请先升级文字审核服务端');
 show('avatarReviewNote',d.imageReview==='manual'?'头像上传后进入人工审核，通过后才展示。':'保存后头像将上传并展示给受邀测试者。')
 show('postReviewNote',d.imageReview==='manual'?'文字必填，可选一张图片。含图动态需先经过人工审核。':'文字必填，可选一张图片（自动压缩）。请勿分享敏感信息。')
 renderTags($('myTags'),me.tags)
 show('myName',me.name+(me.gender?' '+me.gender:''));show('profileBio',me.bio||'');$('profileBio').hidden=!me.bio;$('editNickname').hidden=!d.nicknameSupport;show('currentNickname',me.name);paintFace($('myFace'),me)
 renderConversations()
 renderNearby(d)
 let nativeAnnounced=false
 if(foreground&&!document.hidden){
  try{nativeAnnounced=NativeNotice.displayed(d.latestIncoming||0)}catch{}
  if((lastIncoming!==null&&d.latestIncoming>lastIncoming)||(first&&unread>0)){
    const notice=document.getElementById('nearNotice')
    if(notice&&document.querySelector('#shell.nt-wide #near.active')&&innerHeight>500){
      notice.hidden=false
      notice.textContent=first?Math.min(unread,99)+(unread>99?'+':'')+' 条未读':'收到新消息'
      clearTimeout(notice.dismissTimer)
      notice.dismissTimer=setTimeout(()=>{notice.hidden=true;notice.textContent=''},2200)
    }else toast(first?'有 '+unread+' 条未读消息':'收到新消息')
    if(!nativeAnnounced)playMessageSound()
  }
 }
 lastIncoming=Math.max(lastIncoming||0,d.latestIncoming)
 renderChat();renderBlocks();updateQuotaUI();geoLabel();renderMap();mapPerson(d);ntNotifyStatus();ntOpenNotification();window.socialVisibilityChanged?.()
 if(activeTab==='me')window.refreshMyStats?.()
}
async function sync(op='sync',args={}){
 // When service returns, prioritize a pending opt-out over extending presence.
 if(op==='sync'&&data?.cell&&!geoSharing()&&data.radius===20)op='hide'
 try{const d=await rpc(op,args);render(d);return true}
 catch(e){
 if((e===401||e===423)&&data){location.reload();return false}
 const msg=hints[e]||'连接异常，请重试'
 if(!data){
  const status=window.Lab?.takeSessionExit?.()
  show('error',status===423?hints[423]:status===401?'登录已失效，请重新登录。若未在其他设备登录，请检查账号安全。':e===401?'':msg)
 }
 else if(![429,402,451,426].includes(e)){
  $('status').classList.add('disconnected')
  show('status','连接异常')
 }
 if(op!=='sync')toast(msg)
 return false
 }
}
function showPeer(id=selected){
 if(data?.socialSupport&&window.openSocialProfile){mapFocus=id;return openSocialProfile(id)}
 const p=data?.peers.find(x=>x.id===id);if(!p)return
 mapFocus=p.id
 ask(entry(p),(p.online?'在线':'暂未在线')+(p.range?' · '+ntDistance(p):'')+'\n'+(p.bio||'暂未填写简介'),()=>openChat(p.id),'发消息')
 $('panelFace').hidden=false;paintFace($('panelFace'),p)
}
$('peerFace').onclick=$('details').onclick=()=>{
 if(!activePeer())return
 $('chatActions').hidden=true
 hideEmoji()
 return showPeer(selected)
}
async function changeChat(peer,op,messageId,throughId,removeConversation=false){
 if(!data?.deleteSupport)return toast('需要更新服务端')
 if(requesting)return toast('正在处理其他操作，请稍后再试')
 requesting=true
 try{
  await waitIdle()
  const d=await rpc(op,{target:peer,messageId,throughId,removeConversation,read:null,readThrough:0})
  if(d.version!==12||!d.deleteSupport)throw 503
  if(op==='clearChat'){
   const st=threads.get(peer);if(st){st.outbox.clear();st.draft=''}
   if(selected===peer){$('msg').value='';clearDraft()}
  }
  render(d);toast(op==='clearChat'?(removeConversation?'会话已删除':'聊天记录已清空'):'消息已删除')
 }catch(e){toast(hints[e]||'操作失败，请重试')}finally{requesting=false;if(foreground&&!document.hidden)void pumpOutbox()}
}
function confirmDelete(peer,id){ask('删除消息','仅删除自己一方的这条消息，对方仍可查看。',()=>changeChat(peer,'deleteMessage',id),'删除')}
function confirmClear(peer,remove){const throughId=data?.peers.find(p=>p.id===peer)?.recent?.id||0;ask(remove?'删除会话':'清空聊天记录','仅删除自己已同步的聊天记录及未发送内容，联系人和对方记录不受影响。新消息仍会重新显示。',()=>changeChat(peer,'clearChat',undefined,throughId,remove),'确认删除')}
$('clearChat').onclick=()=>{if(selected){$('chatActions').hidden=true;confirmClear(selected,false)}}
function nonce(){
 return Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('')
}
async function sendItem(peer,item){
 if(requesting||pending){item.state='queued';renderChat();return}
 if(!data?.peers.some(p=>p.id===peer))return toast('该会话不可用')
 requesting=true;item.state='sending';forceBottom=selected===peer;renderChat()
 try{
  await waitIdle()
  const args={target:peer,kind:item.kind,clientId:item.clientId}
  if(item.kind==='image')args.jpeg=item.src.split(',')[1];else if(item.kind==='voice')args.audio=item.src.split(',')[1];else args.text=item.text
  const d=await rpc('send',args)
  if(d.review){
   chatState(peer).outbox.delete(item.clientId)
   toast(reviewResult(d.review));return
  }
  if(d.ack?.clientId!==item.clientId)throw 503
  render(d)
 }catch(e){
  item.state='failed'
  if(e===401||e===423){location.reload();return}
  toast(hints[e]||'发送失败，点击重试')
 }finally{requesting=false;if(selected===peer)renderChat();if(foreground&&!document.hidden)void pumpOutbox()}
}
async function pumpOutbox(){
 if(!data||requesting||pending||!foreground||document.hidden||pauseQueued)return false
 for(const [peer,st] of threads){const item=[...st.outbox.values()].find(x=>x.state==='queued');if(item){if(!data.peers.some(p=>p.id===peer)){st.outbox.delete(item.clientId);persistPending(peer,st);continue}await sendItem(peer,item);return true}}
 return false
}
$('compose').onsubmit=async e=>{
 e.preventDefault();const text=$('msg').value.trim(),peer=selected
 if(voiceMode||hold||(!text&&!imageDraft)||!peer)return
 if(!quotaAvailable())return toast($('quotaReason').textContent)
 const st=chatState(peer)
 if(st.outbox.size>=5)return toast('请先处理未发送成功的消息')
 const item={clientId:nonce(),kind:imageDraft?'image':'text',src:imageDraft||undefined,text:imageDraft?undefined:text,ts:Date.now(),state:'queued'}
 st.outbox.set(item.clientId,item)
 if(item.kind==='text'&&!persistPending(peer,st)){
  st.outbox.delete(item.clientId)
  return toast('待发文字保存失败，内容已留在输入框，请重试')
 }
 if(imageDraft)clearDraft();else{$('msg').value='';st.draft='';paintComposer()}
 forceBottom=true;renderChat();await pumpOutbox()
}
function hideHold(){ $('voiceOverlay').hidden=true;$('holdVoice').classList.remove('pressed') }
function cancelHold(){
 const h=hold;hold=null;hideHold()
 if(h){try{NativeVoice.cancel(h.id)}catch{}}
}
function updateHold(){
 if(!hold)return
 const h=hold,seconds=Math.min(15,Math.floor((Date.now()-(h.started||h.down))/1000))
 $('voiceOverlay').classList.toggle('cancel',h.cancel)
 show('voiceElapsed','0:'+String(seconds).padStart(2,'0'))
 show('voiceStatus',h.cancel?'取消发送':h.payload?'录音已结束':h.started?'正在录音':'准备录音')
 show('voiceHint',h.cancel?'松开手指即可取消':h.payload?'松开发送 · 上滑取消':'松开发送 · 上滑取消 · 最长15秒')
}
function startHold(event){
 if(hold||!voiceMode||!selected||!foreground||document.hidden||event.button>0)return
 if(!data?.voiceSupport||!window.NativeVoice)return toast('语音需要 0.9.15 服务端')
 if(!quotaAvailable())return toast($('quotaReason').textContent)
 if(chatState(selected).outbox.size>=5)return toast('请先处理未发送成功的消息')
 event.preventDefault?.();stopVoicePlayback()
 hold={id:nonce(),peer:selected,pointer:event.pointerId,y:event.clientY,down:Date.now(),started:0,cancel:false,released:false,payload:null}
 $('holdVoice').setPointerCapture?.(event.pointerId);$('holdVoice').classList.add('pressed');$('voiceOverlay').hidden=false;updateHold()
 try{NativeVoice.start(hold.id)}catch{cancelHold();toast('录音不可用')}
}
function moveHold(e){if(!hold||hold.released||hold.pointer!==e.pointerId)return;hold.cancel=hold.y-e.clientY>=65;updateHold()}
async function finishVoiceSend(h){
 if(hold!==h)return
 hold=null;hideHold()
 if(!foreground||document.hidden||selected!==h.peer||!data?.peers.some(p=>p.id===h.peer)||!$('messages').classList.contains('active')||!quotaAvailable())return
 const st=chatState(h.peer)
 if(st.outbox.size>=5)return toast('请先处理未发送成功的消息')
 const item={clientId:nonce(),kind:'voice',src:'data:audio/mp4;base64,'+h.payload,ts:Date.now(),state:'queued'}
 st.outbox.set(item.clientId,item);forceBottom=true;renderChat()
 await pumpOutbox()
}
function releaseHold(e){
 const h=hold;if(!h||h.pointer!==e.pointerId)return
 moveHold(e)
 if(h.cancel||Date.now()-h.down<400){cancelHold();if(!h.cancel)toast('说话时间太短');return}
 h.released=true;hideHold()
 if(h.payload){finishVoiceSend(h);return}
 try{NativeVoice.stop(h.id)}catch{cancelHold();toast('录音未完成')}
 // A missing native callback must not leave the microphone gesture locked.
 setTimeout(()=>{if(hold===h){cancelHold();toast('录音未完成，请重试')}},4000)
}
$('voiceBtn').onclick=()=>{
 if(voiceMode){cancelHold();voiceMode=false;paintComposer();return}
 if(!selected||!data?.voiceSupport||!window.NativeVoice)return toast('语音需要先升级服务端')
 if(imageDraft||attachmentBusy)return toast('请先处理图片')
 $('msg').blur?.();hideEmoji();voiceMode=true;paintComposer()
}
const holdButton=$('holdVoice')
holdButton.onpointerdown=startHold;holdButton.onpointermove=moveHold;holdButton.onpointerup=releaseHold
holdButton.onpointercancel=e=>{if(hold&&e.pointerId===hold.pointer)cancelHold()}
holdButton.onlostpointercapture=e=>{if(hold&&!hold.released&&e.pointerId===hold.pointer)cancelHold()}
holdButton.oncontextmenu=e=>e.preventDefault()
setInterval(()=>{if(hold&&!hold.released)updateHold()},200)
window.ntVoiceState=(id,state)=>{
 if(state==='ready'){toast('麦克风已授权，请再次按住说话');return}
 if(state==='denied'){toast('未允许麦克风权限');return}
 const h=hold;if(!h||h.id!==id)return
 if(state==='recording'){h.started=Date.now();updateHold();return}
 if(state==='error')toast('录音未完成，请检查麦克风权限')
 cancelHold()
}
window.ntVoiceData=(id,b64)=>{
 const h=hold;if(!h||id!==h.id)return
 if(!foreground||selected!==h.peer||typeof b64!=='string'||b64.length>135000||! /^[A-Za-z0-9+/]+=*$/.test(b64)){cancelHold();return}
 h.payload=b64
 if(h.released)finishVoiceSend(h);else updateHold()
}
const emojiGroups={
 表情:'😀 😃 😄 😁 😆 😅 😂 🤣 😊 😇 🙂 🙃 😉 😌 😍 🥰 😘 😗 😙 😚 😋 😛 😝 😜 🤪 🤨 🧐 🤓 😎 🤩 🥳 😏 😒 😞 😔 😟 😕 🙁 😣 😖 😫 😩 🥺 😢 😭 😤 😠 😡 🤬 🤯 😳 🥵 🥶 😱 😨 😰 😥 😓 🤗 🤔 🤭 🤫 🤥 😶 😐 😑 😬 🙄 😯 😦 😧 😮 😲 🥱 😴 🤤 😪 😵 🤐 🤢 🤮 🤧 😷 🤒 🤕 🤑 🤠 🥹 🫠 🫡'.split(' '),
 手势:'👋 🤚 🖐️ ✋ 🖖 👌 🤏 ✌️ 🤞 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ 👍 👎 ✊ 👊 🤛 🤜 👏 🙌 👐 🤲 🤝 🙏 ✍️ 💅 🤳 💪 🫶 👀 👁️ 👂 👃 👄 🧠'.split(' '),
 情感:'❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 ❣️ 💕 💞 💓 💗 💖 💘 💝 💟 💌 💋 💯 💢 💥 💫 💦 💨 💬 💭 💤 💍 🌹 💐 🎁 🎈 🎉 🎊 ✨ 🔥 🌟'.split(' '),
 动物:'🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🙈 🙉 🙊 🐔 🐧 🐦 🐤 🦆 🦉 🦇 🐺 🐴 🦄 🐝 🦋 🐌 🐞 🐢 🐍 🦖 🐙 🦀 🐠 🐬 🐳 🐋 🦈 🐘 🦒 🦌 🐾 😺 😹 😻 😿'.split(' '),
 美食:'🍏 🍎 🍐 🍊 🍋 🍌 🍉 🍇 🍓 🍈 🍒 🍑 🥭 🍍 🥝 🍅 🥑 🌽 🍞 🥐 🥯 🧀 🍳 🥞 🍗 🍖 🍔 🍟 🍕 🌭 🥪 🌮 🍜 🍲 🍛 🍣 🍱 🥟 🍚 🍙 🍧 🍦 🍰 🎂 🍭 🍫 🍿 🍩 🍪 ☕ 🍵 🥛 🧃 🧋 🥤'.split(' '),
 娱乐:'⚽ 🏀 🏈 ⚾ 🎾 🏐 🎱 🏓 🏸 🥅 🏒 ⛳ 🏹 🛹 ⛸️ 🎿 🏂 🏄 🏊 🚴 🏆 🥇 🥈 🥉 🏅 🎯 🎮 🎲 🧩 🎨 🎬 🎤 🎧 🎼 🎹 🥁 🎷 🎸 🎻 🎺 🎭 🎵 🎶 📷 🎡'.split(' '),
 生活:'🌞 🌝 🌛 🌙 ⭐ ☀️ ⛅ ☁️ 🌧️ ⛈️ 🌈 ❄️ ☃️ ⚡ 💧 🌊 🌸 🌺 🌻 🌷 🌱 🌲 🌴 🌵 🍀 🍁 🍂 🍃 🌏 🪐 🌌 🌅 🌃 🏠 🏫 🏕️ 🚲 🚗 🚌 🚄 ✈️ 🚀 🛸 ⏰ 💡 📚 📖 ✏️ 📱 💻'.split(' '),
 符号:'✅ ❌ ⭕ ❗ ❓ ⚠️ 🚫 🔔 🔕 🔒 🔑 🔍 📌 📍 🔗 📢 📣 🔴 🟠 🟡 🟢 🔵 🟣 ⚫ ⚪ 🔺 🔻 🔷 🔶 ♦️'.split(' '),
}
const allEmoji=new Set(Object.values(emojiGroups).flat())
function readEmoji(name){
 try{
  const list=JSON.parse(localStorage.getItem('emoji.'+data.me.id+'.'+name))
  return [...new Set(list.filter(e=>allEmoji.has(e)))]
 }catch{return []}
}
function saveEmoji(name,list){
 try{localStorage.setItem('emoji.'+data.me.id+'.'+name,JSON.stringify(list))}catch{toast('无法保存表情偏好')}
}
function hideEmoji(){
 $('emojiList').hidden=true
 $('emojiBtn').setAttribute('aria-expanded','false')
}
function editEmoji(em){
 const input=$('msg')
 if(input.disabled||input.hidden)return
 let start=input.selectionStart,end=input.selectionEnd
 if(!em&&start===end){
  if(!start)return
  const before=input.value.slice(0,start)
  if(typeof Intl.Segmenter==='function'){
   start=new Intl.Segmenter().segment(before).containing(start-1).index
  }else{
   start-=Array.from(before.replace(/\uFE0F$/,'')).pop()?.length||1
   if(before.endsWith('\uFE0F'))start=Math.max(0,start-1)
  }
 }
 if(input.value.length-end+start+em.length>input.maxLength)return toast('消息过长，请先删除部分内容')
 input.setRangeText(em,start,end,'end')
 paintComposer()
 if(em)saveEmoji('最近',[em,...readEmoji('最近').filter(e=>e!==em)].slice(0,32))
}
function emojiTab(name){
 for(const tab of $('emojiTabs').children)tab.setAttribute('aria-pressed',String(tab.textContent===name))
 const grid=$('emojiGrid'),list=emojiGroups[name]||readEmoji(name)
 grid.replaceChildren()
 grid.scrollTop=0
 if(!list.length)grid.textContent=name==='收藏'?'长按表情即可收藏':'暂未使用表情'
 for(const em of list){
  const b=document.createElement('button')
  b.type='button';b.textContent=em
  let held=false,timer
  const stop=()=>clearTimeout(timer)
  b.onpointerdown=()=>{
   held=false
   timer=setTimeout(()=>{
    held=true
    const saved=readEmoji('收藏'),remove=saved.includes(em)
    saveEmoji('收藏',remove?saved.filter(e=>e!==em):[em,...saved])
    toast(remove?'已取消收藏':'已收藏')
   },550)
  }
  b.oncontextmenu=e=>e.preventDefault()
  b.onpointerup=b.onpointercancel=b.onpointerleave=stop
  b.onclick=()=>{if(!held)editEmoji(em);else if(name==='收藏')emojiTab(name);held=false}
  grid.append(b)
 }
}
for(const name of ['表情','最近','收藏',...Object.keys(emojiGroups).slice(1)]){
 const tab=document.createElement('button')
 tab.type='button';tab.textContent=name
 tab.onclick=()=>emojiTab(name)
 $('emojiTabs').append(tab)
}
$('emojiBtn').onclick=()=>{
 if(!$('emojiList').hidden){hideEmoji();$('msg').focus();return}
 if(imageDraft||$('msg').disabled)return
 if(voiceMode){cancelHold();voiceMode=false;paintComposer()}
 const stick=atBottom()
 $('msg').blur()
 $('emojiList').hidden=false
 $('emojiBtn').setAttribute('aria-expanded','true')
 $('emojiTabs').scrollLeft=0
 emojiTab('表情')
 if(stick)$('thread').scrollTop=$('thread').scrollHeight
}
$('msg').onfocus=()=>{hideEmoji();$('chatActions').hidden=true}
$('emojiErase').onclick=()=>editEmoji('')
$('attachImage').onclick=()=>{hideEmoji();if(voiceMode||hold)clearDraft();if(!attachmentBusy)$('chatFile').click()}
$('cancelImage').onclick=clearDraft
$('chatFile').onchange=async e=>{
 const f=e.target.files[0],peer=selected;e.target.value=''
 if(!f||!peer)return
 if(!/^image\/(jpeg|png|webp)$/.test(f.type)||f.size>10485760)return toast('请选择 10 MB 内的 JPG、PNG 或 WebP')
 if(attachmentBusy)return
 attachmentBusy=true
 const url=URL.createObjectURL(f)
 try{
  const img=new Image();img.src=url;await img.decode()
  const w=img.naturalWidth,h=img.naturalHeight
  if(!w||!h||w*h>40000000)throw Error()
  let scale=Math.min(1,1024/Math.max(w,h)),src=''
  const canvas=document.createElement('canvas'),g=canvas.getContext('2d')
  for(let i=0;i<6;i++){
   canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale))
   g.fillStyle='#fff';g.fillRect(0,0,canvas.width,canvas.height);g.drawImage(img,0,0,canvas.width,canvas.height)
   src=canvas.toDataURL('image/jpeg',i<2?.76:.62)
   if(src.startsWith('data:image/jpeg;base64,')&&src.length<=170000)break
   scale*=.78;src=''
  }
  if(!src)throw Error()
  if(selected!==peer)return
  imageDraft=src;$('draftPreview').src=src;$('imageDraft').hidden=false;paintComposer()
 }catch{toast('图片处理失败，请选择较小的照片')}finally{attachmentBusy=false;URL.revokeObjectURL(url)}
}
let nicknameSaving=false
function nicknameText(){return $('nicknameInput').value.normalize('NFC').trim()}
function refreshNicknameInput(){
 const value=nicknameText(),n=Array.from(value).length
 show('nicknameCount',n+'/16')
 $('nicknameClear').hidden=!$('nicknameInput').value
 $('nicknameSave').disabled=nicknameSaving||!value
}
window.openNickname=()=>{
 if(!data?.nicknameSupport)return toast('需要升级服务端')
 if(nicknameSaving)return
 show('nicknameOld',data.me.name);$('nicknameInput').value='';show('nicknameError','')
 refreshNicknameInput();$('nicknameSheet').classList.add('show');syncAccountSurfaceAccess();$('nicknameInput').focus()
}
$('editNickname').onclick=openNickname
$('nicknameInput').oninput=()=>{show('nicknameError','');refreshNicknameInput()}
$('nicknameClear').onclick=()=>{$('nicknameInput').value='';show('nicknameError','');refreshNicknameInput();$('nicknameInput').focus()}
$('nicknameCancel').onclick=()=>{if(!nicknameSaving)hide('nicknameSheet')}
$('nicknameForm').onsubmit=async e=>{
 e.preventDefault();if(nicknameSaving)return
 if(requesting)return show('nicknameError','正在同步，请稍后重试')
 const nickname=nicknameText(),n=Array.from(nickname).length
 if(n<2||n>16||/[\p{C}\p{Zl}\p{Zp}]/u.test(nickname)||!/[\p{L}\p{N}\p{S}]/u.test(nickname))return show('nicknameError','请输入 2–16 个有效字符')
 if(nickname===data.me.name)return show('nicknameError','新昵称与当前昵称相同')
 requesting=true;nicknameSaving=true;$('nicknameInput').disabled=true;$('nicknameCancel').disabled=true;$('nicknameClear').disabled=true;refreshNicknameInput();show('nicknameError','正在保存…')
 try{await waitIdle();const result=await rpc('nickname',{nickname});if(!result.nicknameSupport||result.me?.name!==nickname)throw 503;render(result);hide('nicknameSheet');toast('昵称已修改')}
 catch(e){show('nicknameError',e===451?'该昵称未通过文字审核，请修改后重试':hints[e]||'保存失败，请重试')}
 finally{requesting=false;nicknameSaving=false;$('nicknameInput').disabled=false;$('nicknameCancel').disabled=false;$('nicknameClear').disabled=false;refreshNicknameInput()}
}
function syncAccountSurfaceAccess(){
 const editor=$('profileSettings'),settings=$('accountSettings')
 const editing=editor.classList.contains('show'),viewing=settings.classList.contains('show')
 const confirming=$('panel').classList.contains('show')
 $('shell').inert=editing||viewing||$('membershipSheet').classList.contains('show')
 editor.inert=editing&&(confirming||$('nicknameSheet').classList.contains('show'))
 settings.inert=viewing&&confirming
}
let accountReturnFocus
function openAccountSettings(showLogin=false){
 if(!data)return
 $('loginAccount').open=showLogin
 accountReturnFocus=document.activeElement
 const settings=$('accountSettings')
 settings.classList.add('show')
 const page=settings.querySelector('.account-page')
 if(page)page.scrollTop=0
 syncAccountSurfaceAccess()
 $('closeAccountSettings').focus()
}
function closeAccountSettings(){
 hide('accountSettings')
 if(accountReturnFocus?.getClientRects().length)accountReturnFocus.focus()
 else if($('me').classList.contains('active'))$('openAccountSettings').focus()
}
$('openAccountSettings').onclick=()=>openAccountSettings()
$('accountSecurity').onclick=()=>openAccountSettings(true)
$('closeAccountSettings').onclick=closeAccountSettings
function closeMembership(){
 hide('membershipSheet')
 $('openMembership').focus()
}
$('openMembership').onclick=()=>{
 const sheet=$('membershipSheet')
 sheet.classList.add('show')
 sheet.querySelector('.account-page').scrollTop=0
 syncAccountSurfaceAccess()
 $('closeMembership').focus()
}
$('closeMembership').onclick=closeMembership
$('reviewCard').ontoggle=()=>{if($('reviewCard').open)refreshReview()}

let avatarReviewKey='',avatarReviewNonce='',profileSaving=false,photoLoading=false,photoSelection=0
function paintProfileDraft(){
 paintFace($('draftProfileFace'),data.me,photoEdit)
 $('removePhoto').hidden=photoEdit===undefined?!photos.has(data.me.id):!photoEdit
}
function updateProfileEditor(){
 $('profileFields').disabled=profileSaving
 $('save').disabled=profileSaving||photoLoading
 $('closeMyProfile').disabled=profileSaving
 show('save',profileSaving?'保存中…':'保存')
}
function setProfileStatus(message){
 show('profileSaveStatus',message)
 $('profileSaveStatus').hidden=!message
}
const interestOptions=['听歌','追剧','游戏','摄影','看展','动漫','羽毛球','健身','旅行','美食','自习搭子','Citywalk']
let draftTags=[]
function renderTags(box,tags){
 box.hidden=!tags?.length
 box.replaceChildren()
 for(const tag of tags||[]){
  const chip=document.createElement('span')
  chip.textContent=tag
  box.append(chip)
 }
}
function drawTags(){
 const box=$('tagChoices')
 box.replaceChildren()
 show('tagCount',draftTags.length+' / 5')
 show('tagHint','标签将展示在个人主页，点击已选标签可移除。')
 for(const tag of new Set([...interestOptions,...draftTags])){
  const b=document.createElement('button')
  b.type='button';b.textContent=tag
  b.setAttribute('aria-pressed',String(draftTags.includes(tag)))
  b.onclick=()=>{
   if(draftTags.includes(tag))draftTags=draftTags.filter(t=>t!==tag)
   else if(draftTags.length>=5)return show('tagHint','最多选择 5 个标签')
   else draftTags.push(tag)
   drawTags()
  }
  box.append(b)
 }
}
function addCustomTag(){
 const input=$('customTag'),tag=input.value.normalize('NFKC').trim()
 if(!/^[\p{L}\p{N}][\p{L}\p{N} +_-]*$/u.test(tag)||Array.from(tag).length>8){
  show('tagHint','请输入 1 至 8 个字，以文字或数字开头，支持空格、+、-、_')
  return false
 }
 const same=t=>t.toLowerCase()===tag.toLowerCase()
 if(draftTags.some(same)){show('tagHint','标签已选，请勿重复添加');return false}
 if(draftTags.length>=5){show('tagHint','最多选择 5 个标签');return false}
 draftTags.push(interestOptions.find(same)||tag)
 input.value=''
 drawTags()
 return true
}
$('addTag').onclick=addCustomTag
$('customTag').onkeydown=e=>{
 if(e.key==='Enter'&&!e.isComposing){e.preventDefault();addCustomTag()}
}
$('editMyProfile').onclick=()=>{
 if(!data)return
 const editor=$('profileSettings'),me=data.me
 photoEdit=undefined
 photoLoading=false
 photoSelection++
 $('bio').value=me.bio||''
 $('visible').checked=!!me.visible
 $('tagEditor').hidden=!Array.isArray(me.tags)
 draftTags=[...(me.tags||[])]
 $('customTag').value=''
 if(!$('tagEditor').hidden)drawTags()
 setProfileStatus('')
 updateProfileEditor()
 paintProfileDraft()
 editor.classList.add('show')
 const page=editor.querySelector('.account-page')
 if(page)page.scrollTop=0
 syncAccountSurfaceAccess()
 $('closeMyProfile').focus()
}
function dismissProfileEditor(){
 photoEdit=undefined
 photoLoading=false
 photoSelection++
 hide('profileSettings')
 $('editMyProfile').focus()
}
function closeProfileEditor(){
 if(profileSaving||!data)return
 const me=data.me
 const dirty=photoEdit!==undefined||$('bio').value.trim()!==(me.bio||'')||
  $('customTag').value.trim()||JSON.stringify(draftTags)!==JSON.stringify(me.tags||[])||$('visible').checked!==!!me.visible
 if(dirty)ask('放弃未保存的修改？','已单独保存的昵称会保留。',dismissProfileEditor,'放弃修改')
 else dismissProfileEditor()
}
$('closeMyProfile').onclick=closeProfileEditor
$('save').onclick=async()=>{
 if(!data||profileSaving||photoLoading)return
 if(requesting)return setProfileStatus('正在同步，请稍后重试。')
 if($('customTag').value.trim()&&!addCustomTag()){$('customTag').focus();return}
 const photo=photoEdit?.split(',').pop()
 if(photo!==avatarReviewKey){avatarReviewKey=photo;avatarReviewNonce=nonce()}
 requesting=true;profileSaving=true
 updateProfileEditor()
 setProfileStatus('')
 try{
  await waitIdle()
  const d=await rpc('profile',{bio:$('bio').value.trim(),visible:$('visible').checked,face:data.me.face,tags:$('tagEditor').hidden?undefined:draftTags,photo,reviewNonce:avatarReviewNonce})
  if(d.review){
   avatarReviewKey=''
   toast(reviewResult(d.review))
  }else{
   render(d)
   toast('资料已保存')
  }
  dismissProfileEditor()
 }catch(e){setProfileStatus(hints[e]||'保存失败，请重试。')}
 finally{requesting=false;profileSaving=false;updateProfileEditor()}
}
const reviewNames={avatar:'头像',post:'动态图片',chat:'聊天图片'},reviewLabels={pending:'等待人工审核',approved:'已通过',rejected:'未通过',cancelled:'已撤回或失效',expired:'审核超时'}
function reviewResult(r){return (reviewNames[r.kind]||'图片')+' · '+(reviewLabels[r.status]||'审核中')+(r.status==='pending'?'，可在「我的 → 内容审核」查看进度':'')}
async function refreshReview(){
 const list=$('reviewList')
 if(!data?.reviewSupport){list.textContent='内容审核服务端尚未升级';return}
 if(requesting||pending)return
 requesting=true
 try{
  const r=await rpc('reviewList')
  list.replaceChildren()
  if(!r.reviews?.length){list.textContent='';$('reviewRefresh').hidden=r.imageReview==='off';return}
  $('reviewRefresh').hidden=false
  for(const job of r.reviews){
   const row=document.createElement('div');row.className='settings'
   const label=document.createElement('span');label.textContent=reviewNames[job.kind]+' · '+reviewLabels[job.status]+' · '+shortTime(job.ts);row.append(label)
   if(job.status==='pending'){
    const b=document.createElement('button');b.className='btn';b.textContent='撤回'
    b.onclick=async()=>{if(requesting||pending)return;requesting=true;try{await rpc('reviewCancel',{reviewId:job.id});toast('已撤回')}catch(e){toast(hints[e]||'撤回失败')}finally{requesting=false}refreshReview()};row.append(b)
   }
   list.append(row)
  }
 }catch(e){list.textContent='审核记录暂时无法获取'}
 finally{requesting=false}
}
$('reviewRefresh').onclick=refreshReview
$('report').onclick=()=>{
 const p=activePeer();if(!p)return
 reportTarget=p.id;show('reportName',p.name);restoreReport('reportSheet','user:'+p.id);$('reportSheet').classList.add('show')
}
$('submitReport').onclick=async()=>{
 if($('submitReport').disabled)return
 $('submitReport').disabled=true
 try{if(await sync('report',{target:reportTarget,reason:dValue('reason'),note:$('reportNote').value.trim()})){forgetReport('reportSheet');hide('reportSheet');toast('举报已提交')}}finally{$('submitReport').disabled=false}
}
$('block').onclick=()=>{const p=activePeer();if(p)ask('拉黑 '+p.name,'拉黑后双方无法聊天或查看彼此的资料。',()=>sync('block',{target:p.id}),'确定')}
$('exit').onclick=()=>ask('退出登录？','退出后会停止本次会话及附近展示。',async()=>{
 if(pending)return toast('同步中，请稍后再试')
 try{await rpc('logout');location.reload()}catch(e){
  if(e===401||e===423)return location.reload()
  toast('尚未确认退出，请检查网络后重试')
 }
},'退出登录')
window.ntForeground=on=>{
 $('shell').classList.toggle('nt-paused',!on||document.hidden)
 if(!data)return
 const now=quotaNow()
 if(!on){
  quotaPausedAt??=now
  cancelHold()
  stopVoicePlayback()
  if(!window.NativeNotice){pauseQueued=true;flushPause()}
 }else{
  if(quotaPausedAt!==null)quotaStart+=now-quotaPausedAt
  quotaPausedAt=null
  pauseQueued=false
  if(!pending&&!requesting)sync()
  try{NativeUpdate.check(false)}catch{}
 }
 updateQuotaUI()
}
window.ntVisibility=()=>window.ntForeground(foreground&&!document.hidden)
async function flushPause(){if(!pauseQueued||pending||!data)return;pauseQueued=false;try{await rpc('pause')}catch{}updateQuotaUI()}
let lowAccuracy=false,fixFailed=false,manualFix=false
let mapCenter='',nextFix=0,deadline=0,queued=null,retryHide=0
const pref=()=> 'nt9geo-consent.'+data.me.id+'.'+(data.me.account||data.me.name)
const geoSharing=()=>!!data&&localStorage.getItem(pref())==='on'
function showFixControls(){
 const enabled=geoSharing()&&!ntDemo
 $('refreshFix').hidden=!enabled
 $('refreshFix').disabled=locating||!!queued
 $('refreshFix').textContent=locating||queued?'定位中…':'刷新位置'
 $('improveFix').hidden=!enabled||!Geo.precise||Geo.precise()
 $('improveFix').disabled=locating
 if(!ntDemo)show('ntGuide',!enabled?'上北下南 · 头像自动避让 · 方位看资料卡':
  fixFailed?'更新失败 · 仍有显示时为上次位置':lowAccuracy?'定位精度较低 · 距离和方向可能有偏差':'上北下南 · 头像自动避让 · 方位看资料卡')
}
$('refreshFix').onclick=()=>{
 if(geoSharing()&&!locating&&!queued)locateForSharing(true)
}
$('improveFix').onclick=()=>ask('提高定位精度？','只在前台获取位置。精确坐标仅在本机使用，发送到服务器的仍是约 1 公里网格。保留大致位置也能使用。',()=>Geo.improve(),'继续')
window.ntPrecisionResult=allowed=>{
 if(!geoSharing())return
 if(!allowed)toast('仍在使用大致位置，可在系统设置中调整')
 if(!locating)locateForSharing(true)
}
function geoLabel(){
 showFixControls()
 const enabled=geoSharing()
 show('geoState',data.radius!==20?'服务端暂不支持附近展示':!enabled?(data.cell?'正在停止展示…':'附近展示已关闭')
  :locating?'正在定位…':data.cell?'大致区域 · 展示中':'等待大致位置')
 show('locate',enabled?'停止展示':'开启附近展示')
 $('privacy').setAttribute('aria-label',enabled?'关闭附近展示':'开启附近展示')
 show('myGeoStatus',enabled?(data.cell?'展示中':'等待定位'):(data.cell?'正在关闭':'已关闭'))
 $('locate').setAttribute('aria-pressed',String(enabled))
 $('privacy').setAttribute('aria-pressed',String(enabled))
}
let fixFailures=0
function deferFix(){
 nextFix=Date.now()+Math.min(60000*2**Math.min(fixFailures++,4),600000)
}
function stopGeo(){
 fixFailures=0
 lowAccuracy=false;fixFailed=false;manualFix=false
 localStorage.removeItem(pref()+'.sky');localStorage.removeItem(pref());locating=false;queued=null;Geo.cancel()
 retryHide=0;renderMap();renderNearby(data);geoLabel();geoTick()
}
function locateForSharing(manual=false){
 manualFix=manual;locating=true;deadline=Date.now()+30000;geoLabel()
 if(manual&&Geo.refresh)Geo.refresh()
 else Geo.once()
}
function geoTick(){
 if(!data||document.hidden||!foreground||pending||requesting||data.radius!==20)return
 const now=Date.now()
 if(!geoSharing()){
  if(data.cell&&now>=retryHide){retryHide=now+5000;void sync('hide')}
  return
 }
 if(locating&&now>deadline){locating=false;deferFix();geoLabel()}
 if(!Geo.allowed()&&!locating){stopGeo();return}
 if(queued){
  const {cell,coarse,manual}=queued;queued=null
  sync('loc',{cell,coarse,shareArea:true}).then(ok=>{
   if(!geoSharing())return
   fixFailed=!ok
   if(!ok)deferFix()
   else fixFailures=0
   if(ok&&manual)toast(coarse?'已刷新 · 定位精度较低':'位置已刷新')
   geoLabel()
  })
  return
 }
 if(!locating&&now>=nextFix&&!window.Lab?.offline?.())locateForSharing()
}
window.nearResume=()=>{
 // Android cancels the provider listener in onPause. Do not wait for its old timeout.
 if(locating||queued)nextFix=0
 locating=false;queued=null
 retryHide=0
 setTimeout(()=>{geoTick();window.refreshSocial?.()},500)
}
window.addEventListener('online',()=>{
 if(data?.cell&&!geoSharing()){retryHide=0;geoTick()}
})
function toggleGeo(){
 if(geoSharing())return stopGeo()
 if(data.radius!==20)return toast('服务端暂不支持附近展示')
 ask('开启附近展示？','默认 20 公里内同样开启展示、且与你没有拉黑关系的内测成员，可以看到你的头像和约 1 公里网格的大致片区。可在「附近」或「我的」随时关闭。',()=>{
  localStorage.removeItem(pref()+'.sky');localStorage.setItem(pref(),'on');nextFix=0;locateForSharing();geoLabel();renderNearby(data)
 },'开启展示')
}
$('privacy').onclick=toggleGeo
$('locate').onclick=toggleGeo
window.gotCell=(cell,coarse=false)=>{
 if(!locating||!geoSharing())return
 locating=false
 if(!Geo.allowed()){stopGeo();toast('未授予定位权限，聊天仍可使用');return}
 if(cell)nextFix=Date.now()+180000
 if(!cell){deferFix();fixFailed=true;geoLabel();toast('定位暂不可用，请检查系统定位设置');return}
 lowAccuracy=coarse;queued={cell,coarse,manual:manualFix};geoTick()
}
setInterval(geoTick,1000)
const photos=new Map()
let photoEdit,mapFocus=null,hideTimer,geoEpoch=0
const pins=new Map()
function remember(p){
 if(!p)return
 if(!p.rev||!p.jpeg&&photos.get(p.id)?.rev!==p.rev)photos.delete(p.id)
 else if(p.jpeg)photos.set(p.id,{rev:p.rev,src:'data:image/jpeg;base64,'+p.jpeg})
}
function paintFace(el,p,override){
 const src=override===undefined?photos.get(p.id)?.src:override
 const key=src||Array.from(p.name||'N')[0]
 if(el._pic===key)return
 el._pic=key;el.textContent=''
 if(src){const img=document.createElement('img');img.alt='';img.src=src;el.append(img)}
 else el.textContent=key
}
function removePin(){
 clearTimeout(hideTimer)
 for(const v of pins.values())v.marker.remove()
 pins.clear();$('aroundPeer').hidden=true;show('street','');geoEpoch++
}
function mapPerson(d){
 if(!view||!d.cell||!geoSharing()){removePin();return}
 const people=nearbyPeople(d).filter(p=>p.area)
 const ids=new Set(people.map(p=>p.id))
 for(const [id,v] of pins)if(!ids.has(id)){v.marker.remove();pins.delete(id)}
 const first=!pins.size
 for(const p of people){
  const key=JSON.stringify([p.area,p.name,p.face,p.rev,p.gender,p.range,p.online])
  if(pins.get(p.id)?.key===key)continue
  pins.get(p.id)?.marker.remove()
  const box=document.createElement('button');box.className='nearFace';box.type='button';box.setAttribute('aria-label',p.name+'，约'+p.range+'公里内，查看资料')
  const ring=document.createElement('span');ring.className='pin'+(p.online?'':' off')
  const pic=document.createElement('span');pic.className='portrait';paintFace(pic,p);ring.append(pic)
  if(p.gender){const sign=document.createElement('span');sign.className='gender-mark'+(p.gender==='♂'?' male':'');sign.textContent=p.gender;ring.append(sign)}
  ring.append(document.createElement('i'))
  const tag=document.createElement('span');tag.className='mapLabel';const name=document.createElement('b');name.textContent=p.name
  const dist=document.createElement('small');dist.textContent='约 '+p.range+' 公里内';tag.append(name,dist);box.append(ring,tag)
  const icon=L.divIcon({html:box,className:'peopleIcon',iconSize:[114,100],iconAnchor:[57,76]})
  const marker=L.marker(p.area,{icon,keyboard:false,bubblingMouseEvents:false}).addTo(view)
  box.onclick=e=>{e.stopPropagation();showPeer(p.id)}
  pins.set(p.id,{key,marker})
 }
 if(!ids.has(mapFocus))mapFocus=people[0]?.id||null
 $('aroundPeer').hidden=!people.length
 if(first&&people.length){view.fitBounds([d.cell,...people.map(p=>p.area)],{padding:[55,55],maxZoom:15,animate:false});show('street','点击头像查看资料，选择片区查看参考道路')}
 clearTimeout(hideTimer);hideTimer=setTimeout(()=>removePin(),15000)
}
$('aroundMe').onclick=()=>{if(view&&data.cell&&geoSharing())view.setView(data.cell,15)}
$('aroundPeer').onclick=()=>{
 const p=data?.peers.find(p=>p.id===mapFocus)
 if(!view||!p?.area||!pins.has(p.id))return
 const [a,b]=p.area;view.setView([a,b],16);show('street','正在查找片区中心附近的道路…')
 const id=++geoEpoch;Geo.road(id,a,b);setTimeout(()=>{if(geoEpoch===id)window.roadResult(id,'')},7500)
}
window.roadResult=(id,label)=>{
 if(id!==geoEpoch||!pins.size)return
 geoEpoch++;show('street',label?'片区参考 · '+label+'附近':'未查到街道名，可拖动地图查看路网')
}
function setupPhoto(){
 $('choosePhoto').onclick=()=>{
  if(!data?.photoSupport)return setProfileStatus('当前服务端暂不支持头像照片。')
  $('photoFile').click()
 }
 $('removePhoto').onclick=()=>{
  photoSelection++;photoLoading=false;photoEdit=''
  setProfileStatus('保存后将显示昵称首字。')
  updateProfileEditor()
  paintProfileDraft()
 }
 $('photoFile').onchange=async e=>{
  const f=e.target.files[0];e.target.value=''
  if(!f||!$('profileSettings').classList.contains('show'))return
  if(!/^image\/(jpeg|png|webp)$/.test(f.type)||f.size>10485760)return setProfileStatus('请选择 10 MB 内的 JPG、PNG 或 WebP。')
  const selection=++photoSelection,url=URL.createObjectURL(f)
  photoLoading=true;updateProfileEditor();setProfileStatus('正在处理照片…')
  try{
   const img=new Image();img.src=url;await img.decode()
   if(selection!==photoSelection)return
   const c=document.createElement('canvas');c.width=c.height=144
   const g=c.getContext('2d'),s=Math.min(img.width,img.height)
   g.fillStyle='#fff';g.fillRect(0,0,144,144)
   g.drawImage(img,(img.width-s)/2,(img.height-s)/2,s,s,0,0,144,144)
   const result=c.toDataURL('image/jpeg',.78)
   if(result.length>32000)throw Error()
   photoEdit=result;paintProfileDraft();setProfileStatus('保存后将使用这张照片。')
  }catch(e){if(selection===photoSelection)setProfileStatus('读取失败，请换一张较小的照片。')}
  finally{
   URL.revokeObjectURL(url)
   if(selection===photoSelection){photoLoading=false;updateProfileEditor()}
  }
 }
}

setupPhoto()

setInterval(()=>{if(pauseQueued&&!pending){flushPause();return}if(data&&!pending&&!requesting&&!document.hidden&&foreground&&!window.Lab?.offline?.()){pumpOutbox().then(sent=>{if(!sent&&!pending&&!requesting)sync()})}},2500)
$('submit').disabled=true
sync().finally(()=>{$('submit').disabled=false})

// Report drafts are isolated by subject and disappear on reload/logout.
const reportDrafts=new Map()
function restoreReport(id,key){
 const layer=$(id),draft=reportDrafts.get(key)
 layer.dataset.subject=key
 layer.querySelector('textarea').value=draft?.note||''
 dSelect(layer.querySelector('.d-choice').id,draft?.reason)
}
function forgetReport(id){reportDrafts.delete($(id).dataset.subject)}
for(const id of ['contentReport','reportSheet']){
 const el=$(id)
 el.addEventListener('input',()=>reportDrafts.set(el.dataset.subject,{
  note:el.querySelector('textarea').value,reason:dValue(el.querySelector('.d-choice').id)
 }))
}

function foldSettings(root,except){
 let changed=false
 for(const group of root.querySelectorAll('.settings-group[open]')){
  if(group!==except){group.open=false;changed=true}
 }
 if(root===$('me')&&except!==$('openBlocks')&&!$('blockList').hidden){
  $('blockList').hidden=true;$('openBlocks').setAttribute('aria-expanded','false');changed=true
 }
 return changed
}
function lightDismiss(layer){
 if(layer.id==='chatImageSheet')$('closeImage').click()
 else hide(layer.id)
}
document.addEventListener('click',e=>{
 const t=e.target
 // Long-press menus handle the release click before their own outside listener.
 if(t.closest('#conversationMenu,#messageMenu'))return
 const sheet=t.closest('.overlay.show:not(.account-overlay) > .sheet')
 if(t.matches('.overlay.show:not(.account-overlay)')||t.id==='largeChatImage'){
  e.preventDefault();e.stopImmediatePropagation()
  lightDismiss(t.closest('.overlay'))
  return
 }
 if(sheet)return
 for(const root of [$('me'),$('accountSettings')]){
  if(!root.contains(t))continue
  const keep=t.closest('#openBlocks,#blockList')?$('openBlocks'):t.closest('.settings-group')
  foldSettings(root,keep)
 }
 if(!t.closest('#chatMore,#backChats'))$('chatActions').hidden=true
 if(!t.closest('#emojiBtn,#emojiList,#backChats')&&!$('emojiList').hidden)hideEmoji()
},true)

// A downward drag from the top edge dismisses a sheet, never a scrolled list.
let sheetDrag=null
document.addEventListener('touchstart',e=>{
 sheetDrag=null
 const sheet=e.target.closest('.overlay.show > .sheet')
 if(!sheet||e.touches.length!==1||sheet.scrollTop>0||e.target.closest('button,a,input,textarea,select,img,summary'))return
 const {clientX:x,clientY:y}=e.touches[0]
 if(y-sheet.getBoundingClientRect().top<=64)sheetDrag={sheet,x,y}
},{passive:true})
document.addEventListener('touchcancel',()=>{sheetDrag=null})
document.addEventListener('touchend',e=>{
 const drag=sheetDrag;sheetDrag=null
 if(!drag||e.touches.length||!drag.sheet.closest('.overlay.show')||drag.sheet.scrollTop>0)return
 const t=e.changedTouches[0],dy=t.clientY-drag.y
 if(dy>=80&&dy>2*Math.abs(t.clientX-drag.x))lightDismiss(drag.sheet.parentElement)
},{passive:true})
