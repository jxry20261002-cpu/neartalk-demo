'use strict'
// Assemble only a private copy of the tested four-tab client. Never rewrite app/assets.
const fs=require('node:fs'),path=require('node:path')
const dst=fs.realpathSync(process.argv[2])
if(dst===fs.realpathSync(path.join(__dirname,'../../app/assets')))throw Error('Supply a staging directory')
function edit(name,changes){
 const target=path.join(dst,name)
 let s=fs.readFileSync(target,'utf8')
 for(const [a,b] of changes){
  const next=s.replace(a,()=>b)
  if(next===s)throw Error('Missing integration point '+a)
  s=next
 }
 fs.writeFileSync(target,s)
}
const read=n=>fs.readFileSync(path.join(__dirname,n),'utf8')
edit('index.html',[
 [/<div id="quotaExhausted".*?<\/button><\/div>/, '<div id="quotaExhausted" class="nt-read-only" hidden><div><strong id="quotaReason"></strong><small>仍可收消息、发动态和评论</small></div><button class="btn" type="button" id="dmBenefits">查看权益</button></div>'],
 ['每日 60 分钟 · 零点恢复','前台累计 60 分钟 · 零点恢复'],
 ['每日 60 分钟，后台暂停计时，北京时间 00:00 恢复额度。','每天累计前台使用 60 分钟，浏览和停留也计时。切到后台或锁屏暂停，北京时间 00:00 重置。'],
 ['<div><dt>内测会员</dt><dd>会员有效期内不限使用时长。</dd></div>', '<div><dt>用完后</dt><dd>暂停发送私信、群消息和打招呼。仍可接收和阅读消息、浏览附近、发动态、点赞和评论。</dd></div><div><dt>内测会员</dt><dd>有效期内不限时畅聊。会员到期后，恢复当天剩余的免费时长。</dd></div>'],
 [/0\.9\.26/g,'0.9.60'],['15 分钟内有效','10 分钟内有效'],['输入 10 位数字','输入 8 位数字'],['maxlength="10" placeholder="输入 8 位','maxlength="8" placeholder="输入 8 位'],
 ['<h1 id="title">', '<button type="button" id="welcomeUpdate" class="btn">检查内测更新</button><h1 id="title">'],['搜索联系人和会话','搜索昵称或 NT 号'],['<div id="conversations"', '<button id="roomInbox" class="nt-entry">附近群聊 01 <span id="roomUnread"></span><i>›</i></button><div id="conversations"'],
 ['<summary>登录账号</summary>','<summary>登录账号</summary><p id="ntAccount" class="meta"></p>'],
 ['<span id="profileBio"', '<span class="nt-number" id="ntNumber"></span><span id="profileBio"'],
 ['<details class="settings-group" id="notificationCard">','<button class="my-shortcut" id="bindLaunch" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="14" r="5"/><path d="M12 11l8-8m-3 3 3 3m-6 0 2 2"/></svg><span>设置登录密码</span><span class="my-shortcut-status">保留内测账号</span><span class="chevron" aria-hidden="true"></span></button><button class="my-shortcut" id="adminLaunch" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="4"/><path d="M2 21v-2a7 6 0 0 1 14 0v2m3-14v6m-3-3h6"/></svg><span>内测管理 · 邀请成员</span><span class="chevron" aria-hidden="true"></span></button><details class="settings-group" id="notificationCard">'],
 [/<label class="settings">消息提示音.*?<\/details>/,'<input id="sound-enabled" type="checkbox" hidden><div class="nt-controls"><button class="btn" data-alert="0">选择聊天提示音</button><button class="btn" data-alert="1">5 秒后测试铃声和角标</button><button class="btn" data-alert="2">声音与角标设置</button><button class="btn" data-alert="5">清除测试通知</button></div><small id="ntAlerts"></small></details>'],
 ['<script src="leaflet.js">',read('full.html')+'<script src="leaflet.js">'],
 ['</body>','<script src="full.js"></script></body>'],
 ['</head>','<link rel="stylesheet" href="full.css"></head>'],
 [/function playMessageSound\(preview=false\).*?\n/,'function playMessageSound(preview=false){if(preview)window.Lab?.alertAction(1)}\n']
])
edit('nine.js',[
 ["function openChat(id){",`function cachePrivateDraft(peer,value){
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
 function openChat(id){`],
 [/if\(selected\)chatState\(selected\)\.draft=\$\('msg'\)\.value/g,"flushComposer()"],
 ["$('msg').value=chatState(id).draft","$('msg').value=chatState(id).draft||window.Lab?.loadDraft?.('d'+id)||''"],
 ["if(st){st.outbox.clear();st.draft=''}","if(st){st.outbox.clear();st.draft=''};window.Lab?.saveDraft?.('d'+peer,'');window.Lab?.saveDraft?.('q'+peer,'')"],
 ["$('msg').value='';st.draft='';paintComposer()", "$('msg').value='';cachePrivateDraft(peer,'');paintComposer()"],
 ["input.setRangeText(em,start,end,'end')","input.setRangeText(em,start,end,'end');input.dispatchEvent(new Event('input'))"],
 ['sec<=16?Math.max(1,Math.ceil(sec))','sec<=31?Math.min(30,Math.max(1,Math.ceil(sec)))'],
 ['seconds=Math.min(15,Math.floor((Date.now()-','seconds=Math.min(30,Math.floor(((h.ended||Date.now())-'],
 ["toast(hints[e]||'发送失败，点击重试')","toast(e===422&&item.kind==='voice'?'今日已发送 30 条语音，明天再试':hints[e]||'发送失败，点击重试')"],
 ['最长15秒',"最长30秒"],
 ["'松开发送 · 上滑取消 · 最长30秒'", "seconds>=25?'还可录 '+(30-seconds)+' 秒 · 上滑取消':'松开发送 · 上滑取消 · 最长30秒'"],
 ['h.payload=b64','h.ended=Date.now();h.payload=b64'],
 ["402:'今日免费额度已用完'","402:'今日发送时长已用完，仍可收消息'"],
 [/ \$\('quotaExhausted'\)\.hidden=allowed[\s\S]*?(?= if\(!allowed&&hold\))/, " window.ntChatState({allowed,waiting,left,q,active})\n"],
 ["if(activeTab==='me'||activeTab==='messages'||q.vip)updateQuotaUI()", "if(activeTab==='me'||activeTab==='messages'||window.fullOpen?.()||q.vip||q.left<=301)updateQuotaUI()"],
 ["async function sendItem(peer,item){", "async function sendItem(peer,item){\n if(!quotaAvailable()){item.state='failed';renderChat();return toast($('quotaReason').textContent)}"],

 ['/^\\d{10}$/.test(raw)','/^\\d{8}$/.test(raw)'],[/10 位一次性邀请码/g,'8 位一次性邀请码'],['完整的 10 位数字','完整的 8 位数字'],
 ["function demoBack(){","function demoBack(){if(window.closeFull?.())return true;"],
 ["if(!selected||!foreground||document.hidden||!$('messages')","if(window.fullOpen?.()||!selected||!foreground||document.hidden||!$('messages')"],
 [/read:foreground/g,'read:!window.fullOpen?.()&&foreground'],
 ["st.readThrough=Math.max(st.readThrough,m.id)","st.readThrough=Math.max(st.readThrough,m.id);if(st.readThrough)window.Lab?.viewed(selected,st.readThrough)"],
 ["show('status','已连接 · '+d.peers.filter(p=>p.online).length+' 人在线')","show('status',(1+d.peers.filter(p=>p.online).length)+' 人在线')"],
 ['if(!Number.isSafeInteger(peer)||peer<=0)return','if(peer===0){window.openRoom?.();return}if(!Number.isSafeInteger(peer)||peer<=0)return;window.closeFull?.()'],
 ['(contactsMode||p.recent)&&p.name.toLocaleLowerCase().includes(query)',"(contactsMode||p.recent||threads.get(p.id)?.outbox.size||query)&&(p.name.toLocaleLowerCase().includes(query)||p.number?.toLowerCase().includes(query))"],
 ["const query=$('chatSearch').value","$('roomInbox').hidden=contactsMode||!!$('chatSearch').value.trim();const query=$('chatSearch').value"],
 ['const unread=d.peers.reduce((v,p)=>v+p.unread,0)', 'const unread=d.peers.reduce((v,p)=>v+p.unread,0)+(d.roomUnread||0)'],
 ["if(activeTab==='me')window.refreshMyStats?.()", "window.updateFull?.(d);if(activeTab==='me')window.refreshMyStats?.()"],
 ["$('exit').onclick=()=>ask", "$('exit').onclick=()=>!data.me.bound?toast('请先回到我的，设置登录密码'):ask"],
 ["try{await rpc('logout')}finally{location.reload()}","try{await rpc('logout');location.reload()}catch{toast('未能退出，请重试')}"],
 ["if((e===401||e===423)&&data)", "if(e===401&&data)"],
 ["$('submit').disabled=true\nsync().finally", "$('submit').disabled=true\nsetTimeout(()=>sync().finally"],
 ["$('submit').disabled=false})\n", "$('submit').disabled=false}),0)\n"]
])
edit('posts.js',[[" if(!data.quota.vip&&!data.quota.left)return toast('今日免费额度已用完')",""],["make('div','meta',p.gender+", "make('div','meta',p.number+' · '+p.gender+"]])
for(const f of ['full.css','full.js'])fs.copyFileSync(path.join(__dirname,f),path.join(dst,f))
// Both photo pickers use the same byte budget. Avatars keep their own format.
for(const asset of ['nine.js','posts.js'])edit(asset,[
 [/  let scale=Math.min\(1,1024[\s\S]*?(?=  if\(!src\)throw Error\(\))/, '  const src=ntCompressPhoto(img,w,h)\n']
])
edit('nine.js',[
 ["function rpc(op,args={},code=''){",read('transport.js')+"\nfunction rawRpc(op,args={},code=''){"],
 ["await sendItem(peer,item);return true","if(!ntDeferQueuedSend())await sendItem(peer,item);return true"],
 ["known:[...photos]","known:op==='pulse'?[]:[...photos]"],
 ["if(!sent&&!pending&&!requesting)sync()", "if(!sent&&!pending&&!requesting)ntTick()"],
 ["503:'无法连接", "598:'连接中断，请重试',503:'无法连接"],
 [/chatImages\.get\(m\.id\)/g,"ntCachedMedia(m.id)"],
 ["const cached=chatImages.get(id)","const cached=ntCachedMedia(id)"],
 ["async function fetchVoice(peer,id,quiet=false){", "async function fetchVoice(peer,id,quiet=false){\n const cached=ntCachedMedia(id);if(cached?.peer===peer)return cached.src"],
 ["||!atBottom())return\n const st=chatState(selected),m=", "||ntSaveData()||!atBottom())return\n const st=chatState(selected),m="],
 [".find(m=>['image','voice'].includes(m.kind)&&!chatImages.has", ".find(m=>m.kind==='image'&&!chatImages.has"],
 ["if(m){if(m.kind==='voice')fetchVoice(selected,m.id,true);else fetchImage(selected,m.id)}","if(m)fetchImage(selected,m.id)"]
])
edit('posts.js',[
 ['if(!failed.has(p.id))pendingImages.add(p.id)','if(!ntSaveData()&&!failed.has(p.id))pendingImages.add(p.id)'],
 ['img.onclick=()=>preview(img.src)',"img.onclick=()=>{if(cache.has(p.id)){cache.delete(p.id);cache.set(p.id,img.src);preview(img.src)}}"]
])
edit('index.html',[
 ['<button class="action danger" id="removeMedia"',`<button type="button" class="action" id="postArea" aria-expanded="false" aria-controls="areaOptions"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.7"/></svg><span id="postAreaLabel">添加位置</span></button><button class="action danger" id="removeMedia"`],
 ['<input type="file" hidden id="imageInput"',`<div id="areaOptions" hidden>
   <div id="areaHelp"></div><button type="button" id="areaLocate" class="btn">定位当前区域</button>
   <div><input id="areaManual" aria-label="填写城市或区县" maxlength="18" placeholder="或填写城市、区县"><button type="button" id="areaUse" class="btn">添加</button></div>
 </div><input type="file" hidden id="imageInput"`],
 ['限受邀成年人测试。','限受邀成年人测试。发布动态时，位置可选。定位经系统地名服务解析，可能联网。仅将已选择的城市或区县名作为动态文字保存，随动态公开给可见用户。']
])
edit('posts.js',[
 ["window.pausePosts=()=>{}",read('post-area.js')],
 ["actions.append(like,comment)","const locality=box.querySelector('.post-locality');if(locality)actions.append(locality);actions.append(like,comment)"],
 ["box.append(row,make('p','post-text',p.body))","box.append(row);appendPostText(box,p.body)"],
 ["get('postCount').textContent=body.value.length+'/500'",`const count=body.value.length+areaSuffix().length
 get('postCount').textContent=count>500?'超出 '+(count-500)+' 字，请缩短正文或移除位置':count+'/500'
 get('postCount').classList.toggle('danger',count>500)
 areaButton.disabled=body.disabled`],
 ['submit.disabled=compressing||!body.value.trim()', 'submit.disabled=body.disabled||looking||count>500||compressing||!body.value.trim()'],
 ['const text=body.value.trim(),src=media','const text=body.value.trim()+areaSuffix(),src=media'],
 ['if(!text||compressing)return','if(!body.value.trim()||text.length>500||looking||compressing||body.disabled)return'],
 ['body.disabled=true;submit.disabled=true;', 'areaButton.disabled=true;areaOptions.hidden=true;body.disabled=true;submit.disabled=true;']
])
