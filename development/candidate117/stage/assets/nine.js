const $=id=>document.getElementById(id)
const dValue=id=>$(id).querySelector('input:checked').value
function dSelect(id,value){
 const inputs=$(id).querySelectorAll('input')
 const match=[...inputs].find(input=>input.value===value)
 ;(match||inputs[0]).checked=true
}
const themeColor=name=>getComputedStyle(document.documentElement).getPropertyValue(name).trim()
const threads=new Map(),chatImages=new Map();let imageDraft=null,attachmentBusy=false,voiceMode=false,hold=null,voiceAudio=null,voicePlaying=null;const voiceButtons=new Map();
let data=null,signing=false,seq=0,pending=null,locating=false,requesting=false,selected=null,lastIncoming=null,threadKey='',pauseQueued=false,reportTarget=null
const hints={415:'对方回复后可发图片和语音',428:'已发满三条文字，请等待对方回复',412:'请先核对安全码，内容未发送',451:'内容未通过安全审核，请修改后重试',400:'检查填写内容',402:'今日发送时长已用完，仍可收消息',423:'该账号已被管理员暂停',426:'客户端和服务器版本不匹配，请检查更新',401:'登录失效或账号密码有误',403:'当前内测版本未授权或操作受限',408:'连接超时，请检查网络及服务器',409:'账号名或消息编号冲突',404:'图片不可用或无查看权限',413:'图片文件过大',422:'今日已发送20张图片',507:'存储空间或动态容量已满，请联系管理员',410:'邀请码无效、过期或已使用，请获取新码',429:'请求较频繁，稍后重试',495:'证书不匹配或过期，请核对服务器与时间',521:'内测服务未启动',598:'连接中断，请重试',503:'无法连接，请检查网络及服务器',504:'等待超时，请核对网络'}
// Keep a private, photo-free baseline. A missing or stale cursor always
// requests a complete view. Only the server decides who is visible.
let ntNextRead=0,ntNextPulse=0
let ntBaseline=null,ntPulseDue=false,ntSyncRevision=0
// The server shares a 400 ms send limit across rooms and DMs. Hold only
// unsent items. A rejected or ambiguous write is never automatically retried.
let ntSendAfter=0,ntOutboxTimer=0
function ntDeferQueuedSend(){
 const wait=ntSendAfter-performance.now()
 if(wait<=0)return false
 if(!ntOutboxTimer)ntOutboxTimer=setTimeout(()=>{
  ntOutboxTimer=0
  void pumpOutbox()
 },Math.ceil(wait))
 return true
}
function ntSyncChanged(){
 ntSyncRevision++
 ntPulseDue=false
}
function rpc(...args){return NTPrivate.rpc(...args)}
async function transport(op,args={},code=''){
 const delta=op==='sync'||op==='loc'||op==='send'
 const base=ntBaseline,startRevision=ntSyncRevision,startPeer=selected,startUser=data?.me?.id
 const send=()=>rawRpc(op,delta?{...args,delta:1,reuse:1,cursor:base?.cursor}:args,code)
 let r
 try{r=await send()}catch(e){
  // One bounded retry on a broken read. Never replay a mutation or a TLS rejection.
  if(![598,408,503,504].includes(e)||!['sync','pulse','image','voice','history','postImage'].includes(op))throw e
  if(op==='pulse'&&e!==598)throw e
  const safe=()=>foreground&&!document.hidden&&!pending&&startPeer===selected&&startUser===data?.me?.id&&ntBaseline===base
  if(!safe())throw e
  const prior=seq
  await new Promise(done=>setTimeout(done,(e===503||e===504?460:100)+Math.floor(Math.random()*200)))
  if(!safe()||seq!==prior||ntSyncRevision!==startRevision)throw e
  r=await send()
 }
 if(op==='send'&&r.ack)
  ntSendAfter=performance.now()+410
 if(op==='logout'||op==='login'||op==='register'){
  ntBaseline=null;ntSendAfter=0;clearTimeout(ntOutboxTimer);ntOutboxTimer=0
 }
 if(!r.me||!Array.isArray(r.peers))return r
 ntBaseline=null
 if(r.base){
  if(!base||base.cursor!==r.base||base.uid!==r.me.id||!Array.isArray(r.removed))throw 503
  if(r.sameThread){
   if(!r.selected||base.selected!==r.selected||!base.messages)throw 503
   r.messages=base.messages
  }
  else if(Array.isArray(r.messages)&&r.messages.some(Number.isSafeInteger)){
   if(!r.selected||base.selected!==r.selected||!Array.isArray(base.messages))throw 503
   const old=new Map(base.messages.map(m=>[m.id,m])),seen=new Set()
   r.messages=r.messages.map(value=>{
    const row=Number.isSafeInteger(value)?old.get(value):value
    if(!row||!Number.isSafeInteger(row.id)||row.id<=0||seen.has(row.id))throw 503
    seen.add(row.id);return row
   })
  }
  const merged=new Map(base.rows)
  for(const id of r.removed)merged.delete(id)
  for(const p of r.peers)merged.set(p.id,p)
  r.peers=[...merged.values()].sort((a,b)=>a.id-b.id)
 }
 if(delta&&r.cursor){
  const rows=new Map(r.peers.map(({jpeg,...p})=>[p.id,p]))
  ntBaseline={cursor:r.cursor,uid:r.me.id,rows,selected:r.selected,messages:r.messages}
 }
 // An event arriving during an older RPC still needs a follow-up read.
 if(r.scale||r.capabilities?.idlePulse){
  // Idle checks run on a 2.5 s timer. Leave room below the server's
  // 10 s quota window and the radar's 15 s freshness limit.
  ntNextRead=performance.now()+(r.scale&&!startPeer&&!r.cell?20000:6000)+Math.random()*800
  ntNextPulse=performance.now()+6000
 }
 ntPulseDue=!!ntBaseline&&ntSyncRevision===startRevision
 return r
}
async function ntTick(){
 if(!foreground||document.hidden||pending||requesting)return
 if(!ntPulseDue||!ntBaseline||!window.ntStreamReady?.()||window.fullOpen?.())return sync()
 if(selected&&(!data?.capabilities?.idlePulse||ntBaseline.selected!==selected))return sync()
 if(data?.scale||data?.capabilities?.idlePulse){
  if(performance.now()>=ntNextRead)return sync()
  if(performance.now()<ntNextPulse)return
  ntNextPulse=performance.now()+6000
 }else ntPulseDue=false
 try{
  const r=await rpc('pulse',{target:null,read:null,readThrough:0})
  if(data&&r.pulse&&r.quota){data.quota=r.quota;sampleQuota(r.quota);updateQuotaUI()}
 }catch(e){
  // A failed heartbeat did not advance the server's read cursor.
  // Reconcile via a read; only a session change invalidates local state.
  ntPulseDue=false
  if(e===401||e===423){ntBaseline=null;location.reload();return}
  if(e===400&&foreground&&!document.hidden&&!pending&&!requesting)await sync()
 }
}
function ntSaveData(){
 return !!navigator.connection?.saveData
}
function ntCompressPhoto(img,w,h){
 const saver=ntSaveData(),limit=saver?65000:105000
 let scale=Math.min(1,(saver?800:1024)/Math.max(w,h))
 const canvas=document.createElement('canvas'),g=canvas.getContext('2d')
 let fitting=saver
 for(let i=0;i<8;i++){
  canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale))
  g.fillStyle='#fff';g.fillRect(0,0,canvas.width,canvas.height);g.drawImage(img,0,0,canvas.width,canvas.height)
  const src=canvas.toDataURL('image/jpeg',fitting?.65:i<2?.76:.62)
  if(!src.startsWith('data:image/jpeg;base64,'))return ''
  if(src.length<=limit)return src
  // Preserve the previous encoding for images already under budget.
  if(!fitting&&src.length>170000){scale*=.78;continue}
  fitting=true
  scale*=Math.max(.55,Math.min(.94,Math.sqrt(limit/src.length)))
 }
 return ''
}
function ntCachedMedia(id){
 const entry=chatImages.get(id)
 if(entry)rememberedPhoto(id,entry.peer,entry.src)
 return entry
}

function rawRpc(op,args={},code=''){
 return new Promise((ok,no)=>{
  if(pending)return no(429)
  const id=++seq
  const timer=setTimeout(()=>{pending=null;no(504)},14000)
  pending={id,ok,no,timer}
  try{NearLink.connectPair(id,code,JSON.stringify({version:12,reviewAware:true,nicknameAware:true,op,target:selected,read:!window.fullOpen?.()&&foreground&&!document.hidden&&$('messages').classList.contains('active')?selected:null,readThrough:foreground&&!document.hidden&&$('messages').classList.contains('active')?threads.get(selected)?.readThrough||0:0,...args,build:105,features:'delta1',knownPeer:NTPrivate.known(args.target||selected),...ntDirectory(op),known:op==='pulse'?[]:[...photos].map(([k,x])=>k+':'+x.rev)}))}catch{clearTimeout(timer);pending=null;no(503)}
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
 if(ntDemo&&id!=='near')ntPreviewSize(0)
 activeTab=id
 ntScreen()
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
  if(data)ntRadarDraw()
 }
 if(id==='messages'&&!pending&&!requesting&&data)sync()
 if(id==='me'){
  updateQuotaUI()
  window.refreshMyStats?.()
 }
 if(id==='discover')window.enterFeed?.()
}
// Keep the reading position when closing a chapter with Android Back.
for(const root of document.querySelectorAll('.policy-box')){
 root.addEventListener('toggle',()=>{if(!root.open)for(const d of root.querySelectorAll('.policy-part[open]'))d.open=false})
}
function closePrivacyChapter(){
 const active=document.querySelector('#accountSettings.show .policy-box[open],#welcome:not([hidden]) #extra:not([hidden]) .policy-box[open]')
 if(!active||!active.getClientRects().length)return false
 const topic=Array.from(active.querySelectorAll('.policy-part[open]')).reverse().find(d=>d.getBoundingClientRect().top<innerHeight)
 if(!topic)return false
 topic.open=false
 topic.querySelector('summary').focus({preventScroll:true})
 topic.scrollIntoView({block:'nearest'})
 return true
}
function demoBack(){if(NTPrivate.back()||closePrivacyChapter())return true;if(window.closeFull?.())return true;
 const menu=document.querySelector('.post-menu[open]')
 if(menu){menu.open=false;return true}
 const layer=['nicknameSheet','messageMenu','conversationMenu','panel','chatImageSheet','reportSheet','contentReport','commentSheet','profileSheet','profileSettings','membershipSheet','accountSettings','composer'].map(id=>$(id)).find(e=>e?.classList.contains('show'))||document.querySelector('.overlay.show')
 if(layer?.id==='accountSettings'&&foldSettings(layer))return true
 if(layer){if(layer.id==='nicknameSheet'&&nicknameSaving)return true;if(layer.id==='profileSettings'){closeProfileEditor();return true}if(layer.id==='accountSettings'){closeAccountSettings();return true}if(layer.id==='membershipSheet'){closeMembership();return true}hide(layer.id);if(layer.id==='chatImageSheet')$('largeChatImage').removeAttribute('src');return true}
 if(activeTab==='me'&&foldSettings($('me')))return true
 if(selected&&!$('chatActions').hidden){$('chatActions').hidden=true;return true}
 if(ntCollapse())return true
 if(ntDemo){ntPreviewSize(0);return true}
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
 return /^\d{8}$/.test(raw)?raw:null
}
$('invite').oninput=()=>show('hint',invite()?'邀请码格式正确':'请输入完整的 8 位数字')
$('access').onsubmit=async e=>{
 e.preventDefault()
 if(signing&&!$('agree').checked)return show('error','请确认已成年并阅读内测说明')
 const code=signing?invite():null,name=$('account').value.trim(),pass=$('pass').value,age=Number($('age').value)
 if(signing&&!code)return show('error','请输入 8 位一次性邀请码')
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
// Decorative procedural clouds. No remote images, map tiles or user data.
function ntSky(){
 const canvas=document.createElement('canvas')
 canvas.width=360;canvas.height=680
 canvas.setAttribute('aria-hidden','true')
 canvas.id='skyArt'
 $('shell').prepend(canvas)

const ctx=canvas.getContext('2d'),w=360,h=680,m=ctx.createImageData(w,h)
let seed=93476;const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296),arr=Float32Array.from({length:65536},rand)
function noise(x,y){let i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j;u=u*u*(3-2*u);v=v*v*(3-2*v);let k=i+256*j;return ((1-u)*arr[k&65535]+u*arr[(k+1)&65535])*(1-v)+((1-u)*arr[(k+256)&65535]+u*arr[(k+257)&65535])*v}
function fb(x,y){let z=0,m=.6;for(let i=0;i<5;i++){z+=m*(noise(x,y)-.5);m*=.48;let t=x;x=1.73*t-1.06*y;y=1.06*t+1.73*y}return z}
let colors=[[0,218,237,251],[.14,190,216,236],[.31,117,157,191],[.48,81,128,163],[.64,96,140,174],[.8,142,171,196],[1,191,214,231]]
for(let j=0,k=0;j<h;j++){let y=j/h,p=colors.findIndex(a=>a[0]>y),a=colors[p-1],b=colors[p],u=(y-a[0])/(b[0]-a[0])
for(let i=0;i<w;i++,k+=4){let x=i/w,cloud=fb(x*2.8,10*y+x*.67),high=fb(4*x+cloud,16*y+cloud*.8)
let f=Math.exp(-Math.pow((y-.184+.06*x+.044*cloud)/.105,2)),light=Math.max(0,.43+cloud+high*.67-x*.21)*f
let haze=Math.exp(-Math.pow((y-.635-.06*x+.045*cloud)/.09,2))*Math.max(.06,.65+cloud+high*.28)
let base=(rand()-.5)*3+cloud*11+high*8+7*Math.sin(x*5+y*10)
for(let q=0;q<3;q++)m.data[k+q]=a[q+1]*(1-u)+b[q+1]*u+base+light*[64,44,26][q]+haze*[40,27,20][q]
m.data[k+3]=255}}
ctx.putImageData(m,0,0)
}
// Draw the clouds only once. Copy the image at startup without delaying the skip gesture.
if($('mintStart')&&!$('mintStart').hidden)requestAnimationFrame(()=>{
 const intro=$('mintStart')
 if(!intro||intro.hidden)return
 if(!$('skyArt'))ntSky()
 const art=$('skyArt'),copy=document.createElement('canvas')
 copy.width=art.width;copy.height=art.height;copy.getContext('2d').drawImage(art,0,0)
 intro.prepend(copy)
})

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
 if(n&&!ntDemo)ntPriorView=[ntFilter,ntZoom,ntX,ntY,ntPhase,ntStart,ntPicked,$('nearOnline').checked,dValue('nearGender')]
 ntDismiss();ntSheet(false);ntTouches.clear();ntLayoutKey=''
 if(n){
  const names='南星 梨子 阿川 可乐 星屿 小满 阿泽 夏禾 远山 月白 木木 叶子 方糖 小雨 北辰 梧桐 晨光 云朵 阿宁 桃子'.split(' ')
  ntDemo=Array.from({length:n},(_,i)=>({
   id:-2000+i,online:i%5!==2,sector:(i*3)%8,range:[1,5,10,20,5,2,10,50,10][i%9],gender:i%2?'♀':'♂',
   name:names[i%20]+(i>=20?' '+(Math.floor(i/20)+1):''),portrait:ntPortrait(i),
   bio:['周末骑行，喜欢看日落','在找一起看展的搭子','一起散步，顺便拍照','咖啡和独立书店','想约一场羽毛球'][i%5]
  }))
  ntPhase=22;ntStart=0;ntPicked=null
  $('nearOnline').checked=false;dSelect('nearGender','all')
  ntFilter=50;ntZoomTo(1)
 }else if(ntDemo){
  ntDemo=null
  const [radius,z,x,y,phase,start,picked,online,gender]=ntPriorView
  $('nearOnline').checked=online;dSelect('nearGender',gender)
  ntFilter=radius;ntChange(z,x,y);ntPhase=phase;ntStart=start;ntPicked=picked;ntPriorView=null
 }
 $('ntDemoToggle').textContent=n?'退出模拟':'模拟预览'
 $('ntDemoToggle').setAttribute('aria-pressed',String(!!n))
 $('ntSizes').hidden=!n
 for(const b of $('ntSizes').children)b.setAttribute('aria-pressed',String(Number(b.value)===n))
 $('ntGuide').textContent=n?'仅模拟头像和距离 · 不发消息 · 附近展示设置不变':'上北下南 · 头像自动避让 · 方位看资料卡'
 renderNearby(data);ntRadarDraw()
}
$('ntDemoToggle').onclick=()=>ntPreviewSize(ntDemo?0:30)
for(const btn of $('ntSizes').children)btn.onclick=()=>ntPreviewSize(+btn.value)

// Presentation only. Only coarse bands and optional 8-way sectors.
let ntPicked=null, ntStart=0, ntPhase=0, ntLayoutKey=''
const ntOldPref=()=>pref().replace('nt97geo-consent.','nt36geo-consent.')
const ntRing=gender=>gender==='♂'?'blue':gender==='♀'?'pink':'neutral'
function ntAllows50(){return !!data&&data.skyRadius===50&&localStorage.getItem(pref()+'.sky')==='on'}
const ntLimit=()=>ntDemo||ntAllows50()?50:20
const ntRadius=()=>Math.min(ntFilter,ntLimit())
let ntExpiry,ntExpired=false
function ntRefreshRadar(){
 clearTimeout(ntExpiry)
 ntExpired=false
 ntRadarDraw()
 ntExpiry=setTimeout(()=>{
  ntExpired=true;ntRadarDraw()

 },15000)
}
const ntChoices=$('ntRangeBox').querySelectorAll('button')
for(const choice of ntChoices)choice.onclick=()=>ntRange(+choice.dataset.km)
function ntPeers(){
 return ntDemo||geoSharing()&&data.cell&&!ntExpired?nearbyPeople(data):[]
}
const ntTrial=$('ntTrial'),ntDraft=$('ntTrialText'),ntBubble=$('ntTrialBubble')
function ntClearTrial(){
 ntTrial.hidden=true;ntDraft.value='';ntBubble.hidden=true;ntBubble.textContent=''
 ntTrial.querySelector('button').disabled=true
 $('ntHello').hidden=false
}
$('ntHello').onclick=()=>{
 if(!ntDemo)return
 if(!ntDemo.some(q=>q.id===ntPicked))return
 $('ntHello').hidden=true;ntTrial.hidden=false;ntDraft.focus()
}
ntDraft.oninput=()=>{ntTrial.querySelector('button').disabled=!ntDraft.value.trim()}
ntTrial.onsubmit=e=>{
 e.preventDefault()
 if(!ntDemo||ntTrial.hidden||!ntDraft.value.trim())return
 ntBubble.textContent=ntDraft.value.trim();ntBubble.hidden=false
 ntDraft.value='';ntDraft.oninput();ntDraft.focus()
}
const ntDirections=['北','东北','东','东南','南','西南','西','西北']
function ntDistance(p){
 if(!ntDemo&&(p.fix?.uncertain||lowAccuracy||fixFailed))return '定位不准 · 仅供参考'
 const direction=ntDirections[p.sector]
 return (direction?direction+' · ':'')+'约 '+p.range+' 公里内'
}
// Fit individual avatars in the available rectangle. Score seats by coarse
// direction and band, displacing only for collisions. No geographic projection.
function ntPositions(peers){
 const w=ntField.clientWidth,h=ntField.clientHeight,n=peers.length
 if(!n||!w||!h)return []
 let size=n<=5?54:n<=15?48:n<=30?42:n<=50?36:n<=100?30:24
 let seats=[]
 for(;size>=5;size--){
  seats=[]
  const pitch=size+(size<19?5:size<32?8:14),margin=pitch/2
  const nx=Math.floor(w/pitch),ny=Math.floor((h-pitch)/(.91*pitch))+1
  for(let j=0;j<ny;j++){
   const cols=nx-(j%2)
   for(let i=0;i<cols;i++){
    const x=(i-(cols-1)/2)*pitch,y=(j-(ny-1)/2)*.91*pitch
    if(Math.hypot(x,y)<margin+22||Math.abs(x)<margin+30&&y>0&&y<margin+38)continue
    seats.push({x,y})
   }
  }
  if(seats.length>=n)break
 }
 const bands=[1,2,5,10,20,50].filter(d=>d<=ntRadius())
 const slots=[]
 for(const p of peers){
  const a=Number.isInteger(p.sector)&&!p.fix?.uncertain&&!lowAccuracy&&!fixFailed?p.sector*Math.PI/4:p.id*2.399963
  const level=bands.findIndex(d=>d>=p.range)
  const fraction=bands.length===1?.66:.32+.66*level/(bands.length-1)
  const X=Math.sin(a)*(w-size)*fraction/2,Y=-Math.cos(a)*(h-size)*fraction/2
  let best=Infinity,index=0
  for(const [i,q] of seats.entries()){
   const score=(q.x-X)**2+(q.y-Y)**2+(q.penalty||0)
   if(score<best){best=score;index=i}
  }
  const seat=seats.splice(index,1)[0]
  if(!seat)break
  for(const q of seats){
   const sep=(q.x-seat.x)**2+(q.y-seat.y)**2
   q.penalty=Math.max(q.penalty||0,Math.max(0,(w*h/n)*.64-sep))
  }
  slots.push({p,x:50+100*seat.x/w,y:50+100*seat.y/h,size})
 }
 return slots
}
function ntDismiss(){
 ntClearTrial()
 ntPicked=null;ntWindow.inert=$('skyFooter').inert=false
 $('ntContact').scrollTop=0
 $('ntContact').hidden=$('skyBack').hidden=true
 for(const b of $('ntDots').children)b.setAttribute('aria-pressed','false')
}
function ntOpen(id){
 if(!ntPeers().some(q=>q.id===id))return
 if(!ntDemo)return showPeer(id)
 ntPicked=id;ntRadarDraw()
}
function ntRadarDraw(){
 if(!data)return
 const peers=ntPeers(),sharing=!!ntDemo||geoSharing(),waiting=!ntDemo&&sharing&&!data.cell
 const limit=ntLimit(),radius=ntRadius()
 const key=JSON.stringify([radius,lowAccuracy,fixFailed,ntField.clientWidth,ntField.clientHeight,peers.map(p=>[p.id,p.name,p.range,p.sector,p.fix?.uncertain,p.rev,p.face,photos.has(p.id),p.online,p.gender])])
 if(!peers.some(q=>q.id===ntPicked)&&!(ntDemo&&ntPicked===-1))ntPicked=null
 if(ntLayoutKey!==key){
  ntLayoutKey=key
  const slots=ntPositions(peers)
  $('ntDots').replaceChildren(...slots.map(({p,x,y,size})=>{
   const btn=document.createElement('button')
   btn.type='button';btn.className='nt-dot';btn.dataset.id=p.id;btn.dataset.ring=ntRing(p.gender)
   btn.setAttribute('aria-label',p.name+'，'+ntDistance(p)+'，'+(p.online?'在线':'离线'))
   btn.dataset.count=1
   btn.style.width=size+'px';btn.style.fontSize=Math.round(size*.44)+'px';btn.style.left=x+'%';btn.style.top=y+'%'
   btn.classList.toggle('tiny',size<24)
   btn.style.setProperty('--hue',[166,203,38,18,87][Math.abs(p.id)%5])
   btn.classList.toggle('live',!!p.online)
   paintFace(btn,p,p.portrait)
   btn.onclick=()=>ntOpen(p.id)
   return btn
  }))
 }
 for(const btn of $('ntDots').children){
  const pressed=String(ntPicked)===btn.dataset.id
  if(btn.getAttribute('aria-pressed')!==String(pressed))btn.setAttribute('aria-pressed',String(pressed))
 }
 showFixControls()

 show('ntListCount',sharing&&!waiting&&(ntDemo||!ntExpired)?(ntDemo?'模拟 · ':'')+peers.length+' 人 · 在线 '+peers.filter(p=>p.online).length+' 人':'')
 const p=peers.find(p=>p.id===ntPicked)
 const offer=!!ntDemo&&ntPicked===-1
 $('skyShop').hidden=!ntDemo||!peers.length
 $('skyOffer').hidden=!offer
 $('ntContact').setAttribute('aria-label',offer?'商家活动详情':'个人主页')
 $('ntBio').hidden=$('skyPosts').hidden=offer
 $('ntHello').hidden=offer||!ntTrial.hidden
 $('ntContact').hidden=$('skyBack').hidden=!p&&!offer
 $('ntQuiet').hidden=peers.length>0
 $('ntWindow').inert=$('skyFooter').inert=!!p||offer
 $('skyScope').hidden=!peers.length
 $('skyExpand').hidden=!!ntDemo||!sharing||data.skyRadius!==50||ntAllows50()
 $('ntList').classList.toggle('demo',!!ntDemo)
 for(const b of ntChoices){
  b.hidden=+b.dataset.km>limit
  b.setAttribute('aria-pressed',String(+b.dataset.km===radius))
 }
 $('ntScale').hidden=!sharing
 $('ntGuide').hidden=!!ntDemo||!sharing||!(lowAccuracy||fixFailed)
 $('locate').hidden=!!ntDemo
 $('ntBio').disabled=!!ntDemo
 show('dTitle',sharing?'附近筛选':'附近展示')
 show('dKm',radius+' km')
 show('dState',$('nearOnline').checked?'已过滤暂时离线的人':'当前显示全部状态')
 const count=peers.filter(q=>q.online).length
 show('skyOptions',ntDemo?'模拟 · '+peers.length+' 人':!sharing?(data.cell?'停止待确认':'展示已关'):ntExpired?'连接中断':waiting?'定位中':count+' 人在线')
 show('skyScope',(ntX||ntY?'回到我':ntZoom>1?'查看全景':radius+' km 全景')+' · '+peers.length+' 人')
 $('ntField').classList.toggle('quiet',!sharing||waiting||!ntDemo&&ntExpired)
 show('ntTotal',ntDemo?'模拟 · '+peers.length+'人':!sharing?(data.cell?'停展待确认':'展示已关闭'):ntExpired?'连接中断':waiting?'等待定位':'附近 '+peers.filter(q=>q.online).length+' 人在线')
 if(p){
  $('skyPosts').querySelector('p').textContent=['骑车到河边，刚好赶上橘色的晚霞。','周六想去看插画展，有一起的吗？','绕湖散步，发现了一家旧书店。','今天试了新豆子，有淡淡的柑橘味。','还差一位球友，一起来打双打吧！'][(p.id+2000)%5]
  $('ntMini').dataset.ring=ntRing(p.gender)
  paintFace($('ntMini'),p,p.portrait)
  show('ntName',p.name);show('ntDist',ntDistance(p))
  show('ntAbout','模拟用户 · '+p.bio)
  $('ntBio').setAttribute('aria-label','模拟用户 '+p.name)
  return
 }
 if(peers.length)return
 const filtered=!!ntDemo||data.peers.some(q=>q.range)
 const [title,hint,cta,action]=!sharing?
  (localStorage.getItem(ntOldPref())==='on'?
    ['请重新确认附近展示','新增大致方位，离线后最多展示 1 小时','查看说明',toggleGeo]:
    ['看看谁在附近','开启后，附近成员也能看到你的距离档位','开启展示',toggleGeo]):
  !ntDemo&&ntExpired?['正在恢复连接','暂时收不到附近成员的信息','重试',()=>{if(!pending&&!requesting)void sync()}]:
  waiting?['等待大致位置','请检查定位开关和应用权限','重新定位',()=>{if(!locating)locateForSharing()}]:
  filtered?['这个范围还没有人','试试扩大范围或清除筛选','查看全部',()=>{
   $('nearOnline').checked=false;dSelect('nearGender','all');ntRange(ntLimit());renderNearby(data);ntRadarDraw()
  }]:['附近暂时很安静','也可以逛逛大家的动态','去发现',()=>go('discover')]
 show('ntQuietTitle',title);show('ntHint',hint);show('ntTry',cta);$('ntTry').onclick=action
}

// Gestures transform a local display plane. The displayed bands are the server's
// coarse distance buckets; panning never changes the user's search location.
const ntWindow=$('ntWindow'),ntField=$('ntField')
let ntZoom=1,ntX=0,ntY=0,ntFrameView=0,ntFilter=50
function ntRenderView(){
 ntFrameView=0
 if(!ntField.clientWidth)return
 const clamp=(n,len)=>Math.max(-len*ntZoom*.45,Math.min(len*ntZoom*.45,n))
 ntX=clamp(ntX,ntField.clientWidth);ntY=clamp(ntY,ntField.clientHeight)
 ntField.style.transform='translate3d('+ntX+'px,'+ntY+'px,0) scale('+ntZoom+')'
 ntField.style.setProperty('--reverse',1/ntZoom)
 ntField.style.setProperty('--faceScale',Math.min(1,1.55/ntZoom))
 if(data&&activeTab==='near')ntRadarDraw()
}
function ntChange(z,x,y){
 ntZoom=Math.max(1,Math.min(5,z));ntX=x;ntY=y
 if(!ntFrameView)ntFrameView=requestAnimationFrame(ntRenderView)
}
function ntZoomTo(z){ntChange(z,0,0)}
function ntRange(n){
 ntFilter=n;ntZoomTo(1)
 if(data){renderNearby(data);ntRadarDraw()}
}
$('skyScope').onclick=()=>ntZoomTo(ntZoom>1||ntX||ntY?1:2)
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
 const z=Math.max(1,Math.min(5,a.zoom*b.gap/a.gap))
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
 if(!open){
  $('ntList').scrollTop=0
  if(wide&&$('ntDraw').contains(document.activeElement))$('skyOptions').focus({preventScroll:true})
 }
 $('skyOptions').setAttribute('aria-expanded',String(open))
 if(wide&&open){ntDismiss();$('ntPull').focus({preventScroll:true})}
}
function ntCollapse(){
 if(ntPicked!==null){ntDismiss();return true}
 if($('ntShade').hidden)return false
 ntSheet(false);return true
}
function ntScreen(){
 const wide=activeTab==='near'
 $('shell').classList.toggle('nt-wide',wide)
 ntTouches.clear();ntDismiss();ntSheet(false)
 if(wide&&!$('skyArt'))ntSky()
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

const ntOptions=document.createElement('button')
ntOptions.id='skyOptions'
ntOptions.setAttribute('aria-controls','ntDraw')
ntOptions.setAttribute('aria-label','附近人数与快捷操作')
$('status').after(ntOptions)
ntOptions.onclick=()=>ntSheet(!$('ntDraw').classList.contains('opened'))
const ntExpand=document.createElement('button')
ntExpand.id='skyExpand';ntExpand.className='btn';ntExpand.hidden=true
ntExpand.textContent='扩大到 50 公里'
ntExpand.onclick=()=>{
 ntSheet(false)
 ask('扩大附近展示范围？','双方都同意后，50 公里内的成员可以看到你的距离档位和大致方位。停止展示后将恢复 20 公里默认范围。',()=>{
  if(!geoSharing()||data.skyRadius!==50)return
  localStorage.setItem(pref()+'.sky','on')
  ntRange(50);locateForSharing(true)
 },'同意并刷新')
}
const tools=document.querySelector('.nt-tools')
tools.append($('locate'),$('refreshFix'),$('ntDemoToggle'))
$('ntList').prepend($('ntScale'),$('nearFilters'),$('ntGuide'),$('improveFix'),ntExpand,$('ntSizes'),tools)
$('skyShop').onclick=()=>{if(ntDemo){ntPicked=-1;ntRadarDraw()}}
$('skyBack').onclick=$('skyGrip').onclick=ntDismiss
let ntDragStart
$('skyGrip').onpointerdown=e=>{ntDragStart=e.clientY;$('skyGrip').setPointerCapture(e.pointerId)}
$('skyGrip').onpointerup=e=>{if(e.clientY-ntDragStart>36)ntDismiss()}
for(const k of ['locate','improveFix','refreshFix'])$(k).addEventListener('click',()=>ntSheet(false),true)

function nearbyPeople(d){
 if(!ntDemo&&(!geoSharing()||ntExpired))return []
 const gender=dValue('nearGender'),online=$('nearOnline').checked
 return (ntDemo||d.peers).filter(p=>p.range&&p.range<=ntRadius()&&(!online||p.online)&&(gender==='all'||p.gender===gender))
   .sort((a,b)=>Number(b.online)-Number(a.online)||a.range-b.range||a.id-b.id)
}
function renderNearby(d){
 $('nearFilters').hidden=!ntDemo&&(!geoSharing()||!d.cell)
}
for(const id of ['nearOnline','nearGender'])$(id).onchange=()=>{if(data){renderNearby(data);ntRadarDraw()}}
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
 const entries=[...st.outbox.values()].filter(m=>m.kind==='text'&&m.state!=='removed').map(({text,ts,clientId,salt})=>({text,ts,clientId,salt}))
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
   st.outbox.set(m.clientId,{kind:'text',text:m.text,clientId:m.clientId,salt:m.salt,ts:m.ts,state:'failed',restored:true})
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
 if(window.fullOpen?.()||!selected||!foreground||document.hidden||!$('messages').classList.contains('active')||!atBottom())return
 const st=chatState(selected)
 for(const m of [...st.items.values()].sort((a,b)=>a.id-b.id)){if(m.locked)break;if(!m.mine)st.readThrough=Math.max(st.readThrough,m.id)}if(st.readThrough)window.Lab?.viewed(selected,st.readThrough)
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
  const sec=duration/scale;return Number.isFinite(sec)&&sec>0&&sec<=31?Math.min(30,Math.max(1,Math.ceil(sec))):null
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
 const report=$('menuReport')
 report.hidden=!!m.locked||!!m.mine||!!m.recalled||!m.id
 report.onclick=()=>{
  hide('messageMenu')
  if(!confirm('确认举报后，将向审核员提供这一条消息的解密内容，不会提交其他私聊。继续吗？'))return
  $('report').click()
  $('reportSheet').dataset.mid=String(m.id);restoreReport('reportSheet','message:'+peer+':'+m.id)
  show('reportName',activePeer().name+' · 单条消息')
 }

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
  const src=m.src||ntCachedMedia(m.id)?.src,key=m.id||m.clientId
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
  const src=m.src||ntCachedMedia(m.id)?.src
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
 if(showTime||m.legacy){const time=document.createElement('span');time.textContent=(m.legacy?'历史 · ':'')+shortTime(m.ts);meta.append(time)}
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
function introLimit(peer){
 if(!peer||data?.selected!==peer||!Number.isInteger(data.introLeft))return null
 const pendingText=[...chatState(peer).outbox.values()].filter(m=>m.kind==='text'&&m.state!=='failed').length
 return Math.max(0,data.introLeft-pendingText)
}
function introGuard(peer,kind){
 const left=introLimit(peer)
 if(left===null)return true
 if(left&&kind==='text')return true
 if(left)toast(hints[415])
 return false
}
function renderChat(preserve=false){
 const p=activePeer()
 $('inbox').hidden=!!p;$('conversation').hidden=!p;$('shell').classList.toggle('chat-screen',!!p&&$('messages').classList.contains('active'))
 if(!p)return
 NTPrivate.status(p.id)
 const remaining=introLimit(p.id),hint=$('introHint')
 hint.hidden=remaining===null
 show('introHint',remaining===null?'':remaining?'对方回复前，还可发 '+remaining+' 条文字':'已发满 3 条文字，等待对方回复')
 $('send-chat').classList.toggle('await-reply',remaining===0)
 for(const id of ['attachImage','voiceBtn'])$(id).classList.toggle('await-reply',remaining!==null)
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
function cachePrivateDraft(peer,value){
  if(!peer)return
  chatState(peer).draft=value
  window.Lab?.saveDraft?.('d'+peer,value)
 }
 let pendingDraft
 function flushComposer(){
  clearTimeout(pendingDraft)
  if(selected)cachePrivateDraft(selected,$('msg').value)
 }
 $('msg').addEventListener('input',()=>{
  clearTimeout(pendingDraft)
  pendingDraft=setTimeout(flushComposer,240)
 })
 document.addEventListener('visibilitychange',()=>{if(document.hidden)flushComposer()})
 window.addEventListener('pagehide',flushComposer)
 function openChat(id,source=0,checked=false){
 if(!checked&&data?.scale&&!data.peers.some(p=>p.id===id)){
  const account=data.me.id
  return waitIdle().then(()=>sync('sync',{lookup:id})).catch(()=>false).then(ok=>{
   if(ok&&data?.me.id===account)openChat(id,source,true)
  })
 }
 if(!data?.peers.some(p=>p.id===id))return toast('该用户暂不可见')
 if(activeTab!=='messages')chatOrigin={tab:activeTab,scroll:window.scrollY}
 const hint=$('chatTopic')
 hint.hidden=!source
 hint.onclick=()=>{
  if($('msg').value.trim())return toast('已保留当前草稿')
  $('msg').value='你好，看到你刚发的动态，想问一下'
  $('msg').dispatchEvent(new Event('input'));$('msg').focus();hint.hidden=true
 }
 if(selected!==id){flushComposer();stopVoicePlayback();selected=id;threadKey='';$('msg').value=chatState(id).draft||window.Lab?.loadDraft?.('d'+id)||'';clearDraft();forceBottom=true;$('chatActions').hidden=true}
 go('messages')
}
function closeChat(){const origin=chatOrigin;chatOrigin=null;$('chatTopic').hidden=true;flushComposer();stopVoicePlayback();selected=null;threadKey='';$('msg').value='';clearDraft();$('chatActions').hidden=true;renderChat()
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
 const cached=ntCachedMedia(id)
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
 const cached=ntCachedMedia(id);if(cached?.peer===peer)return cached.src
 if(requesting||pending){if(!quiet)toast('正在同步，请稍候');return null}
 requesting=true
 try{await waitIdle();const r=await rpc('voice',{target:peer,messageId:id});if(r.messageId!==id||typeof r.audio!=='string'||r.audio.length>135000||! /^[A-Za-z0-9+/]+=*$/.test(r.audio))throw 503;const src='data:audio/mp4;base64,'+r.audio;if(chatState(peer).items.get(id)?.kind!=='voice')return null;chatState(peer).failedMedia.delete(id);rememberedPhoto(id,peer,src);return src}
 catch(e){chatState(peer).failedMedia.add(id);if(!quiet)toast(e===404?'语音已不可用':'语音加载失败，点击重试');return null}finally{requesting=false;if(selected===peer)renderChat()}
}
setInterval(()=>{
 if(!selected||pending||requesting||!foreground||document.hidden||!$('messages').classList.contains('active')||ntSaveData()||!atBottom())return
 const st=chatState(selected),m=[...st.items.values()].sort((a,b)=>a.id-b.id).slice(-3).find(m=>m.kind==='image'&&!chatImages.has(m.id)&&!st.failedMedia.has(m.id))
 if(m)fetchImage(selected,m.id)
},1400)
// Interpolate only the display between server samples. The server owns usage and expiry.
let quotaWarned=false,quotaSample=null,quotaStart=0,quotaPausedAt=null
let expiryRequestedFor=0
function clockDigits(value){return String(value).padStart(2,'0')}
function memberTimeLabel(seconds){
 if(seconds<=0)return '待同步'
 if(seconds>86400)return String(Math.ceil(seconds/86400))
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
 show('myTier',expired?'待同步':q.vip?'月度会员':'免费会员')
 $('freeQuota').hidden=!!q.vip
 $('activeMembership').hidden=!q.vip
 $('myBenefits').classList.toggle('monthly',!!q.vip)
 $('myBenefits').classList.toggle('last-day',q.vip&&seconds<=86400)
 $('memberPrefix').hidden=seconds<=86400
 $('memberUnit').hidden=seconds<=86400
 $('memberPerk').hidden=seconds<=86400
 $('memberDeadline').hidden=expired||seconds>86400
 if(q.vip){
  show('memberRemaining',memberTimeLabel(seconds))
  const end=new Date(q.until).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false})
  show('vipExpiry',expired?'会员已到期，剩余时长待确认':end+' 到期（北京时间）')
 }else{
  const pct=Math.min(100,Math.ceil(left/36))
  $('myBenefits').style.setProperty('--quota-percent',pct+'%')
  $('quotaProgress').setAttribute('aria-valuenow',String(pct))
  show('freeRemaining',clockDigits(Math.floor(left/60))+':'+clockDigits(left%60))
  const stale=left>0&&elapsedQuotaSeconds()>=10
  show('quotaState',waiting||stale?'待同步':!left?'今日已用完':active?'今日剩余':'已暂停')
 }
 $('msg').disabled=$('send-chat').disabled=$('attachImage').disabled=$('holdVoice').disabled=!allowed
 window.ntChatState({allowed,waiting,left,q,active})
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
 if(activeTab==='me'||activeTab==='messages'||window.fullOpen?.()||q.vip||q.left<=301)updateQuotaUI()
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
 show('noticeStatus',!supported?'请先更新服务端':!permitted?'请允许系统消息通知':enabled&&running&&linked===false?'网络连接恢复中':enabled&&running?'后台提醒运行中 · 锁屏时尝试接收消息':enabled?'已暂停 · 点击恢复提醒':'未开启 · 点击开启后可进行锁屏测试')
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
 let peer=-1
 try{peer=NativeNotice.takePeer()}catch{}
 if(peer===1000001)return;if(!Number.isSafeInteger(peer)||peer<=0)return;window.closeFull?.()
 for(const id of ['nicknameSheet','messageMenu','conversationMenu','profileSheet','commentSheet','contentReport','composer','panel','reportSheet','chatImageSheet','profileSettings','membershipSheet','accountSettings'])hide(id)
 if(data.scale||data.peers.some(p=>p.id===peer))openChat(peer)
 else{closeChat();go('messages')}
}
$('updateCheck').onclick=()=>{try{NativeUpdate.check(true)}catch{toast('当前环境不支持安装更新')}}
$('publishRelease').onclick=()=>{
 const code=$('publishCode').value.trim()
 if(!/^\d{10}$/.test(code))return toast('请输入10位发布授权码')
 try{NativeUpdate.publish(code);$('publishCode').value=''}catch{toast('发布失败')}
}
let contactWindow=96,contactObserver
function ntDirectory(op){
 if(op==='pulse')return {}
 const query=$('chatSearch').value.trim().slice(0,32)
 const keep=[]
 try{if(!data)keep.push(...JSON.parse(window.Lab?.pendingPeers?.()||'[]'))}catch{}
 for(const [id,state] of threads)if(state.outbox.size)keep.push(id)
 if(data?.scale)keep.push(...(window.ntSocialPeers?.()||[]))
 return {contacts:contactsMode||query?contactWindow:0,search:query,keep:[...new Set(keep)].slice(0,256)}
}
function ntContacts(){
 contactsMode=true;manageChats=false;contactWindow=96;renderConversations()
 if(data?.scale)void waitIdle().then(()=>sync()).catch(()=>toast('请稍后重试'))
}
let contactsMode=false,manageChats=false,menuPeer=null,listPress=null
function openConversationMenu(peer){
 const p=data?.peers.find(p=>p.id===peer&&p.recent)
 if(!p||!data.conversationMenuSupport)return
 menuPeer=peer;show('conversationMenuName',p.name);show('pinConversation',p.pinnedAt?'取消置顶':'置顶会话')
 $('conversationMenu').classList.add('show')
}
function bindConversationMenu(row,peer,onOpen=()=>openConversationMenu(peer)){
 let timer=null,x=0,y=0,pointer=null,suppressUntil=0
 const stop=()=>{if(timer!==null)clearTimeout(timer);timer=null;if(listPress===row)listPress=null;pointer=null}
 const open=()=>{stop();suppressUntil=Date.now()+1200;onOpen()}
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
 const peers=data.peers.filter(p=>(contactsMode||p.recent||threads.get(p.id)?.outbox.size||query)&&(p.name.toLocaleLowerCase().includes(query)||p.number?.toLowerCase().includes(query)))
 for(const p of [...peers].sort((a,b)=>(!contactsMode?(b.pinnedAt||0)-(a.pinnedAt||0):0)||(b.recent?.id||0)-(a.recent?.id||0)))list.append(personRow(p))
 if(!peers.length){
  const note=document.createElement('div');note.className='empty-chat';note.textContent=query?'没有匹配的结果':contactsMode?'暂无其他测试成员':'暂无会话'
  list.append(note)
  if(!contactsMode&&!query){const start=document.createElement('button');start.className='btn';start.textContent='查看联系人';start.onclick=ntContacts;list.append(start)}
 }
 contactObserver?.disconnect()
 if(data.moreContacts&&(contactsMode||query)&&list.lastElementChild&&contactWindow<10000){
  contactObserver=new IntersectionObserver(([entry],observer)=>{
   if(!entry.isIntersecting||observer!==contactObserver||pending||requesting)return
   observer.disconnect();contactWindow+=96;void sync()
  })
  contactObserver.observe(list.lastElementChild)
 }
 if(data.nextThread&&!contactsMode&&!query){
  const next=document.createElement('button')
  next.className='btn';next.textContent='查看更早会话'
  next.onclick=async()=>{
   next.disabled=true
   const prior=data
   try{
    const d=await rpc('sync',{beforeThread:prior.nextThread})
    if(prior!==data||prior.me.id!==d.me.id)return
    const merged=new Map([...prior.peers,...d.peers].map(p=>[p.id,p]))
    data={...prior,peers:[...merged.values()],nextThread:d.nextThread}
    renderConversations()
   }catch{toast('请稍后重试')}finally{next.disabled=false}
  }
  list.append(next)
 }
 $('chatAll').classList.toggle('selected',!contactsMode);$('chatContacts').classList.toggle('selected',contactsMode)
}
let ntLookupTimer
$('chatSearch').oninput=()=>{
 contactWindow=96
 renderConversations()
 clearTimeout(ntLookupTimer)
 ntLookupTimer=setTimeout(()=>{if(foreground&&data&&!document.hidden&&!pending&&!requesting)void sync()},400)
}
$('chatAll').onclick=()=>{contactsMode=false;manageChats=false;renderConversations()}
$('manageChats').onclick=()=>{manageChats=!manageChats;renderConversations()}
$('chatContacts').onclick=ntContacts
function render(d){
 if(d.version!==12)throw 426
 const first=!data;data=d
 if(first){
  try{for(const id of JSON.parse(window.Lab?.pendingPeers?.()||'[]')){
   if(d.peers.some(p=>p.id===id))chatState(id)
   else if(!d.scale)window.Lab?.saveDraft?.('q'+id,'')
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
 for(const k of threads.keys())if(!allowed.has(k)&&!(d.scale&&threads.get(k).outbox.size)){threads.delete(k);window.Lab?.saveDraft?.('q'+k,'')}
 for(const [k,v] of chatImages)if(!allowed.has(v.peer))chatImages.delete(k)
 if(first){
  $('welcome').hidden=true;$('shell').hidden=false;show('error','')
  $('bio').value=me.bio;$('visible').checked=me.visible
  go('near');setTimeout(geoTick,1200)
  try{$('publishTools').hidden=!NativeUpdate.canPublish();NativeUpdate.check(false)}catch{}
 }
 if(selected&&!activePeer()){stopVoicePlayback();selected=null;threadKey='';$('msg').value='';clearDraft();hide('chatImageSheet');$('largeChatImage').removeAttribute('src')}
 const unread=(d.dmUnread??d.peers.reduce((v,p)=>v+p.unread,0))
 $('unreadBadge').hidden=!unread;show('unreadBadge',unread>99?'99+':unread)
 $('status').classList.remove('disconnected')
 show('status',(d.onlineCount??(1+d.peers.filter(p=>p.online).length))+' 人在线 · 含我')
 show('reviewMode',d.reviewSupport?(d.imageReview==='manual'?'文字规则检测已开启 · 图片须人工审核':'文字规则检测已开启 · 图片审核暂未启用'):'请先升级文字审核服务端');
 show('avatarReviewNote',d.imageReview==='manual'?'头像上传后进入人工审核，通过后才展示。':'保存后头像将上传并展示给受邀测试者。')
 show('postReviewNote',d.imageReview==='manual'?'文字必填，可选一张图片。含图动态需先经过人工审核。':'文字必填，可选一张图片（自动压缩）。请勿分享敏感信息。')
 renderTags($('myTags'),me.tags)
 show('myName',me.name+(me.gender?' '+me.gender:''));show('profileBio',me.bio||'');$('profileBio').hidden=!me.bio;$('editNickname').hidden=!d.nicknameSupport;show('currentNickname',me.name);paintFace($('myFace'),me)
 renderConversations()
 ntExpired=false;renderNearby(d)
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
 renderChat();renderBlocks();updateQuotaUI();geoLabel();ntRefreshRadar();ntNotifyStatus();ntOpenNotification();window.socialVisibilityChanged?.()
 window.updateFull?.(d);if(activeTab==='me')window.refreshMyStats?.()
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
 if(data?.socialSupport&&window.openSocialProfile){return openSocialProfile(id)}
 const p=data?.peers.find(x=>x.id===id);if(!p)return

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
   const st=threads.get(peer);if(st){st.outbox.clear();st.draft=''};window.Lab?.saveDraft?.('d'+peer,'');window.Lab?.saveDraft?.('q'+peer,'')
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
 if(!quotaAvailable()){item.state='failed';renderChat();return toast($('quotaReason').textContent)}
 if(requesting||pending){item.state='queued';renderChat();return}
 if(!data?.peers.some(p=>p.id===peer))return toast('该会话不可用')
 requesting=true;item.state='sending';forceBottom=selected===peer;renderChat()
 try{
  await waitIdle()
  const args={target:peer,kind:item.kind,clientId:item.clientId,salt:item.salt}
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
  toast(e===422&&item.kind==='voice'?'今日已发送 30 条语音，明天再试':hints[e]||'发送失败，点击重试')
 }finally{requesting=false;if(selected===peer)renderChat();if(foreground&&!document.hidden)void pumpOutbox()}
}
async function pumpOutbox(){
 if(!data||requesting||pending||!foreground||document.hidden||pauseQueued)return false
 for(const [peer,st] of threads){const item=[...st.outbox.values()].find(x=>x.state==='queued');if(item){if(!data.peers.some(p=>p.id===peer)){st.outbox.delete(item.clientId);persistPending(peer,st);continue}if(!ntDeferQueuedSend())await sendItem(peer,item);return true}}
 return false
}
$('compose').onsubmit=async e=>{
 e.preventDefault();const text=$('msg').value.trim(),peer=selected
 if(voiceMode||hold||(!text&&!imageDraft)||!peer)return
 if(!NTPrivate.guard(peer)||!introGuard(peer,imageDraft?'image':'text'))return
 if(!quotaAvailable())return toast($('quotaReason').textContent)
 const st=chatState(peer)
 if(st.outbox.size>=5)return toast('请先处理未发送成功的消息')
 const item={clientId:nonce(),salt:nonce()+nonce(),kind:imageDraft?'image':'text',src:imageDraft||undefined,text:imageDraft?undefined:text,ts:Date.now(),state:'queued'}
 st.outbox.set(item.clientId,item)
 if(item.kind==='text'&&!persistPending(peer,st)){
  st.outbox.delete(item.clientId)
  return toast('待发文字保存失败，内容已留在输入框，请重试')
 }
 if(imageDraft)clearDraft();else{$('msg').value='';cachePrivateDraft(peer,'');paintComposer()}
 forceBottom=true;renderChat();await pumpOutbox()
}
function hideHold(){ $('voiceOverlay').hidden=true;$('holdVoice').classList.remove('pressed') }
function cancelHold(){
 const h=hold;hold=null;hideHold()
 if(h){try{NativeVoice.cancel(h.id)}catch{}}
}
function updateHold(){
 if(!hold)return
 const h=hold,seconds=Math.min(30,Math.floor(((h.ended||Date.now())-(h.started||h.down))/1000))
 $('voiceOverlay').classList.toggle('cancel',h.cancel)
 show('voiceElapsed','0:'+String(seconds).padStart(2,'0'))
 show('voiceStatus',h.cancel?'取消发送':h.payload?'录音已结束':h.started?'正在录音':'准备录音')
 show('voiceHint',h.cancel?'松开手指即可取消':h.payload?'松开发送 · 上滑取消':seconds>=25?'还可录 '+(30-seconds)+' 秒 · 上滑取消':'松开发送 · 上滑取消 · 最长30秒')
}
function startHold(event){
 if(hold||!voiceMode||!selected||!foreground||document.hidden||event.button>0||!NTPrivate.guard())return
 if(!data?.voiceSupport||!window.NativeVoice)return toast('语音需要配套服务端')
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
 if(!introGuard(selected,'voice'))return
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
 h.ended=Date.now();h.payload=b64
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
 input.setRangeText(em,start,end,'end');input.dispatchEvent(new Event('input'))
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
$('attachImage').onclick=()=>{if(!introGuard(selected,'image'))return;hideEmoji();if(voiceMode||hold)clearDraft();if(!attachmentBusy)$('chatFile').click()}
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
  const src=ntCompressPhoto(img,w,h)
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
$('myBenefits').onclick=e=>{
 if(!e.target.closest('button'))$('openMembership').click()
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
 delete $('reportSheet').dataset.mid;reportTarget=p.id;show('reportName',p.name);restoreReport('reportSheet','user:'+p.id);$('reportSheet').classList.add('show')
}
$('submitReport').onclick=async()=>{
 if($('submitReport').disabled)return
 $('submitReport').disabled=true
 try{if(await sync('report',{target:reportTarget,reportMid:Number($('reportSheet').dataset.mid)||null,reason:dValue('reason'),note:$('reportNote').value.trim()})){forgetReport('reportSheet');hide('reportSheet');toast('举报已提交')}}finally{$('submitReport').disabled=false}
}
$('block').onclick=()=>{const p=activePeer();if(p)ask('拉黑 '+p.name,'拉黑后双方无法聊天或查看彼此的资料。',()=>sync('block',{target:p.id}),'确定')}
$('exit').onclick=()=>!data.me.bound?toast('请先回到我的，设置登录密码'):ask('退出登录？','退出后会停止本次会话及附近展示。',async()=>{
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
let nextFix=0,deadline=0,queued=null,retryHide=0
const pref=()=> 'nt97geo-consent.'+data.me.id+'.'+(data.me.account||data.me.name)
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
 show('geoState',data.radius!==20?'服务端暂不支持附近展示':!enabled?(data.cell?'停止展示待服务器确认':'附近展示已关闭')
  :locating?'正在定位…':data.cell?'大致区域 · 展示中':'等待大致位置')
 show('locate',enabled?'停止展示':'开启附近展示')
 $('privacy').setAttribute('aria-label',enabled?'关闭附近展示':'开启附近展示')
 show('myGeoStatus',enabled?(data.cell?'展示中':'等待定位'):(data.cell?'等待服务器确认':'已关闭'))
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
 retryHide=0;ntRadarDraw();renderNearby(data);geoLabel();geoTick()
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
  sync('loc',{cell,coarse,offlineHour:true,sky50:ntAllows50()}).then(ok=>{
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
 ask('开启附近展示？','默认 20 公里内同样开启展示、且与你没有拉黑关系的内测成员，可以看到你的头像、距离档位和八方位。手机会将大致位置按约 1 公里网格取整后发给内测服务器计算距离和大致方位。后台不再定位。离线后，距离和方位最多展示 1 小时，可在「附近」或「我的」随时关闭。',()=>{
  localStorage.removeItem(pref()+'.sky');localStorage.removeItem(ntOldPref());localStorage.setItem(pref(),'on');nextFix=0;locateForSharing();geoLabel();renderNearby(data);ntRadarDraw()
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
let photoEdit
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

setInterval(()=>{if(pauseQueued&&!pending){flushPause();return}if(data&&!pending&&!requesting&&!document.hidden&&foreground&&!window.Lab?.offline?.()){pumpOutbox().then(sent=>{if(!sent&&!pending&&!requesting)ntTick()})}},2500)
$('submit').disabled=true
setTimeout(()=>sync().finally(()=>{$('submit').disabled=false}),0)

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
