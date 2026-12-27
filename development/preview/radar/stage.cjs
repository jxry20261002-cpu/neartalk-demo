// Apply the distance-only radar to the staged client.
const fs=require('node:fs'),path=require('node:path')
const out=fs.realpathSync(process.argv[2])
if(!fs.existsSync(path.join(out,'src/Main.java')))throw Error('Expected staged lab client')
function edit(name,pairs){
 const file=path.join(out,name)
 let s=fs.readFileSync(file,'utf8')
 for(const [from,to] of pairs){
  const next=s.replaceAll(from,()=>to)
  if(s===next)throw Error('Missing integration point '+from)
  s=next
 }
 fs.writeFileSync(file,s)
}
edit('assets/index.html',[
 [/<button id="roomInbox".*?<\/button>/g,'<div id="campusInbox"></div>'],
 ['placeholder="搜索昵称或 NT 号"','placeholder="搜索群名、昵称或 NT 号"'],
 ['<div id="ntAdmin" class="nt-body" hidden>','<div id="ntAdmin" class="nt-body" hidden><div id="ntGroupAdmin"><button class="btn selected">01厅</button><button class="btn">02厅</button></div>'],
 ['最后位置最多展示 15 分钟。','离线后，距离和方位最多展示 1 小时。灰点表示离线。'],
 ['最后位置最多保留 15 分钟。','离线后，距离和方位最多展示 1 小时。停止展示或退出账号后即移除。'],
 ['地图由 OpenStreetMap 提供，会接收网络地址与浏览区域。',''],
 [/\.leaflet-div-icon\{[^}]*\}/g,''],
 ['<link rel="stylesheet" href="leaflet.css">',''],
 ['头像和约 1 公里网格中心','头像、距离档位和八方位'],
 ['头像和大致片区','头像、距离档位和八方位'],
 ['头像和大致区域','头像、距离档位和八方位'],
 ['主动开启附近展示后，前台每 3 分钟尝试更新。','主动开启附近展示后，可自选提高定位精度，精确坐标仅在手机处理，取整至约 1 公里网格后发送到内测服务器计算距离和大致方位。前台每 3 分钟尝试更新。'],
 ['<div class="social-tabs"><button id="feedAll"',fs.readFileSync(path.join(__dirname,'discover.html'),'utf8')+'<div class="social-tabs"><button id="feedAll"'],
 [/<div class="mapwrap">[\s\S]*?(?=<div class="head nearby-list-head")/g,fs.readFileSync(path.join(__dirname,'radar.html'),'utf8')],
 ['<div class="head nearby-list-head"', '<div id="ntShade" hidden></div><div id="ntDraw"><button id="ntPull" aria-controls="ntList" aria-expanded="false"><svg class="d-radar" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="M12 12 21 3"/></svg><span id="dTitle">附近筛选</span><small id="ntListCount"></small><svg class="d-x" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button><div id="ntList"><div class="head nearby-list-head"'],
 ['关闭位置不影响聊天。</div>','关闭位置不影响聊天。</div></div></div>'],
 ['灰圈是我的大致区域。头像标在对方约 1 公里网格中心，可放大查看周围道路。','上北下南，头像会错位避让，以资料卡的大致方位为准。同一网格不显示方向。'],
 ['<script src="leaflet.js"></script>','']
])
fs.appendFileSync(path.join(out,'assets/full.css'),fs.readFileSync(path.join(__dirname,'radar.css')))
const read=f=>fs.readFileSync(path.join(__dirname,f),'utf8')
fs.appendFileSync(path.join(out,'assets/full.css'),'\n'+read('rooms.css'))
const campus=read('discover.js').replace('// CAROUSEL',()=>read('../campus/carousel.js'))
fs.appendFileSync(path.join(out,'assets/full.js'),'\n'+campus)
edit('assets/nine.js',[
 ["'nt9geo-consent.'","'nt97geo-consent.'"],
 ['头像和约 1 公里网格的大致片区。','头像、距离档位和八方位。手机会将大致位置按约 1 公里网格取整后发给内测服务器计算距离和大致方位。'],
 ['可在「附近」或「我的」随时关闭。','后台不再定位。离线后，距离和方位最多展示 1 小时，可在「附近」或「我的」随时关闭。'],
 ["localStorage.setItem(pref(),'on');","localStorage.removeItem(ntOldPref());localStorage.setItem(pref(),'on');"],
 ["sync('loc',{cell,coarse,shareArea:true})","sync('loc',{cell,coarse,offlineHour:true,sky50:ntAllows50()})"],
 ["activeTab=id\n", "if(ntDemo&&id!=='near')ntPreviewSize(0)\n activeTab=id\n ntScreen()\n"],
 ["if($('messages').classList.contains('active')&&selected){if(!$('emojiList')", "if(ntCollapse())return true\n if(ntDemo){ntPreviewSize(0);return true}\n if($('messages').classList.contains('active')&&selected){if(!$('emojiList')"],
 ["$('chatSearch').oninput=renderConversations",`let ntLookupTimer
$('chatSearch').oninput=()=>{
 renderConversations()
 clearTimeout(ntLookupTimer)
 ntLookupTimer=setTimeout(()=>{if(foreground&&data&&!document.hidden&&!pending&&!requesting)void sync()},400)
}`],
 ["const unread=d.peers.reduce((v,p)=>v+p.unread,0)+","const unread=(d.dmUnread??d.peers.reduce((v,p)=>v+p.unread,0))+"],
 ["$('chatAll').classList.toggle",`if(data.nextThread&&!contactsMode&&!query){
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
 $('chatAll').classList.toggle`],
 ['function bindConversationMenu(row,peer){','function bindConversationMenu(row,peer,onOpen=()=>openConversationMenu(peer)){'],
 ['suppressUntil=Date.now()+1200;openConversationMenu(peer)','suppressUntil=Date.now()+1200;onOpen()'],
 ['+(d.roomUnread||0)','+(window.ntCampus?.unread(d)??d.roomUnread??0)'],
 ['areas:true',"campus:true,build:101,features:'delta1-room1',search:op==='sync'?$('chatSearch').value.trim().slice(0,32):undefined,roomPreview:true,viewingRoom:!!window.viewingRoom?.()"],
 ["$('roomInbox').hidden=contactsMode||!!$('chatSearch').value.trim();","const hasRoom=window.ntCampus?.filter(contactsMode,$('chatSearch').value.trim());"],
 ["if(!peers.length){\n  const note=","if(!peers.length&&!hasRoom){\n  const note="],
 ['if(peer===0){window.openRoom?.();return}', 'if(peer===0||peer===1000001){window.openRoom?.(peer===0?1:2);return}'],
 ['renderNearby(d)\n let nativeAnnounced','ntExpired=false;renderNearby(d)\n let nativeAnnounced'],
 ['if(!geoSharing())return []','if(!ntDemo&&(!geoSharing()||ntExpired))return []'],
 ['return d.peers.filter(p=>p.range&&','return (ntDemo||d.peers).filter(p=>p.range&&p.range<=ntRadius()&&'],
 ["renderNearby(data);mapPerson(data)","renderNearby(data);ntRadarDraw()"],
 ['locateForSharing();geoLabel();renderNearby(data)','locateForSharing();geoLabel();renderNearby(data);renderMap()'],
 [/const mapOverview=[\s\S]*?(?=function nearbyPeople\()/g,read('sky.js')+'\n'+read('preview.js')+'\n'+read('radar.js')+'\n'],
 [/function removePin\(\)[\s\S]*?(?=function setupPhoto\()/g,''],
 ['if(view)setTimeout(()=>view?.invalidateSize(),50)\n  else if(data)renderMap()', 'if(data)renderMap()']
])
edit('assets/nine.js',[

 ['renderMap();mapPerson(d)','ntRefreshRadar()'],
 ['renderMap()','ntRadarDraw()'],
 ['view=null,',''],["mapCenter='',",''],
 ['mapFocus=id;',''],[' mapFocus=p.id',''],
 ['let photoEdit,mapFocus=null,hideTimer,geoEpoch=0\nconst pins=new Map()','let photoEdit']
])
edit('assets/index.html',[
 ['<button class="my-shortcut" id="adminLaunch"', '<button class="my-shortcut" id="opsLaunch" hidden><svg viewBox="0 0 24 24"><path d="M3 20h18M6 16v-5m6 5V4m6 12V8"/></svg><span>运营中心</span><span class="my-shortcut-status">数据与审核</span><span class="chevron">›</span></button><button class="my-shortcut" id="adminLaunch"'],
 ['<div id="ntFull" hidden>', '<div id="ntOps" hidden></div><div id="ntFull" hidden>'],
 ['<details class="card settings-group"><summary>关于 NearTalk', '<details class="card settings-group" id="exitSection" hidden><summary>注销账号</summary><p>组织者核验后，由你确认是否注销。确认前可以撤销申请。</p><p id="exitReceipt" role="status" hidden></p><button class="btn" type="button" id="exitRequest" hidden>申请注销账号</button><button class="btn" id="exitCancel" hidden>撤销申请</button></details><details class="card settings-group"><summary>关于 NearTalk'],
 ['注销和删除数据请联系本轮组织者。','群消息展示不超过 24 小时，过期后分批清理。隐藏的动态图片至少保留 7 天，待审举报证据另行保留。注销须人工核验并由本人最终确认。'],
 ['管理员可查看举报与内测内容，请勿上传个人敏感信息。','举报单条私信时，该条内容会作为证据交给管理员，结案时清除证据副本。统计记录使用日期、成员编号、版本和使用情况，不记录精确位置。'],
 ['停止展示或退出账号后即移除。','服务器确认停止展示或退出后移除。离线时请重连确认。'],
 ['<button type="button" id="menuDeleteMessage"', '<button type="button" id="menuReport" class="conversation-option" hidden>举报这条消息</button><button type="button" id="menuDeleteMessage"']
])
edit('assets/nine.js',[
 ["let peer=0\n try{peer=NativeNotice.takePeer()", "let peer=-1\n try{peer=NativeNotice.takePeer()"],
 ["const recall=$('menuRecall'),remove=$('menuDeleteMessage')","const recall=$('menuRecall'),remove=$('menuDeleteMessage')\n"+read('../ops/report.js')],
 ["reportTarget=p.id;show('reportName'", "delete $('reportSheet').dataset.mid;reportTarget=p.id;show('reportName'"],
 ["target:reportTarget,reason:", "target:reportTarget,reportMid:Number($('reportSheet').dataset.mid)||null,reason:"],
 ["507:'内测图片存储额度已满'", "507:'存储空间或动态容量已满，请联系管理员'"],
 ["正在停止展示…","停止展示待服务器确认"],
 ["正在关闭","等待服务器确认"],
 ["0.9.15","0.9.69"]
])
fs.appendFileSync(path.join(out,'assets/full.js'),'\n'+read('../ops/console.js')+'\n'+read('../ops/mobile.js'))
fs.appendFileSync(path.join(out,'assets/full.css'),'\n#ntOps{position:fixed;inset:0;overflow:auto;z-index:6000;background:#f4f6f7}\n#toast{pointer-events:none!important}\n#ntNext{margin:4px auto;padding:10px}\n')
// Shared visual layer for the four signed-in tabs.
fs.appendFileSync(path.join(out,'assets/full.css'),'\n'+read('pine.css'))
