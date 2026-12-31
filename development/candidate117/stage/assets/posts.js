(()=>{
'use strict'
const get=id=>document.getElementById(id),body=get('postText'),submit=get('postSubmit'),feed=get('postFeed')
let currentProfile=null,currentComments=null;let filter='all',feedRows=[],feedMore=false,feedLoaded=false,profileId=0,profileRows=[],profileMore=false,commentPost=0,reportItem=null,media=null,compressing=false,postNonce='',postKey='',commentRequest=0
let feedLoading=false,feedError='',feedRetryMore=false,reloadFeed=false,profileRequest=0,profileState='idle'
const cache=new Map(),failed=new Set(),pendingImages=new Set()
const make=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e}
const btn=(text,callback,cls='btn')=>{const e=make('button',cls,text);e.type='button';e.onclick=callback;return e}
const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('')
// Feed and comment authors have already passed server visibility checks.
const authors=new Map()
window.ntSocialPeers=()=>[...new Set([profileId,...(currentComments?.comments||[]).map(c=>c.author.id),
 ...feedRows.map(p=>p.author.id),...profileRows.map(p=>p.author.id),...(data?.socialSignals?.alerts||[]).map(a=>a.author)])].filter(Boolean)
const permitted=id=>!!data&&(Number(id)===data.me.id||(data.scale&&authors.has(Number(id)))||data.peers.some(p=>p.id===Number(id)))
const findPeer=id=>data?.me.id===id?data.me:data?.peers.find(p=>p.id===id)||authors.get(id)
const avatar=(id,face,action)=>{const e=action?btn('',action,'avatar person-profile'):make('div','avatar');paintFace(e,findPeer(id)||{face});return e}
async function api(op,args={},quiet=false){
 if(!data?.socialSupport){if(!quiet)toast('动态服务暂不可用，请稍后再试');return null}
 if(requesting&&['comments','comment','feed','interactionRead','profileView'].includes(op)){
  const until=Date.now()+4000,owner=data.me.id
  while(requesting&&Date.now()<until)await new Promise(done=>setTimeout(done,60))
  if(owner!==data?.me.id)return null
 }
 if(requesting){if(!quiet)toast('正在同步，请稍等');return null}
 requesting=true
 try{
  await waitIdle()
  const response=await rpc(op,args)
  if(data?.scale){
   for(const r of [...(response.items||[]),...(response.comments||[]),response.post]){
    if(r?.author?.id)authors.set(r.author.id,r.author)
   }
  }
  return response
 }
 catch(e){if(!quiet)toast(hints[e]||'操作未完成，请稍后重试');return null}
 finally{requesting=false}
}
function putPhoto(id,jpeg){
 cache.delete(id);cache.set(id,'data:image/jpeg;base64,'+jpeg);failed.delete(id)
 while(cache.size>18)cache.delete(cache.keys().next().value)
}
function cacheSize(){
 const bytes=items=>items.reduce((n,src)=>n+Math.max(0,src.length-src.indexOf(',')-1)*.75,0)
 const dm=bytes([...chatImages.values()].map(v=>v.src)),feed=bytes([...cache.values()])
 get('cacheSize').textContent='私聊约 '+Math.ceil(dm/1024)+' KB · 动态约 '+Math.ceil(feed/1024)+' KB'
}
get('mediaSettings').ontoggle=cacheSize
get('clearMedia').onclick=()=>{
 if(pending||requesting)return toast('正在同步，请稍后重试')
 stopVoicePlayback();chatImages.clear();cache.clear();failed.clear();pendingImages.clear()
 get('largeChatImage').removeAttribute('src')
 threadKey='';redraw();renderChat();cacheSize();toast('已清理，浏览时将按需加载')
}
function preview(src){get('largeChatImage').src=src;get('chatImageSheet').classList.add('show')}
function redraw(){
 if(get('discover').classList.contains('active'))drawFeed()
 if(get('profileSheet').classList.contains('show'))drawProfilePosts()
}
async function loadPhoto(id,manual=false){
 if(cache.has(id)){if(manual)preview(cache.get(id));return}
 if(requesting||pending){if(manual)toast('正在同步，请稍候');return}
 const r=await api('postImage',{postId:id},!manual)
 if(r?.postId===id&&typeof r.jpeg==='string'&&r.jpeg.length<=175000&&/^[/]9j[/][a-zA-Z0-9+/]+=*$/.test(r.jpeg)){
  putPhoto(id,r.jpeg);if(manual)preview(cache.get(id))
 }else failed.add(id)
 redraw()
}
function chooseReport(kind,contentId){
 reportItem={kind,contentId};restoreReport('contentReport',kind+':'+contentId);get('contentReport').classList.add('show')
}
get('contentReportSubmit').onclick=async()=>{
 if(!reportItem)return
 const current=reportItem,r=await api('reportContent',{...current,reason:dValue('contentReason'),note:get('contentNote').value.trim()})
 if(r?.ok&&reportItem===current){forgetReport('contentReport');hide('contentReport');reportItem=null;toast('举报已提交')}
}
function removePost(p){
 ask('删除动态','这条动态将不再向成员展示。',async()=>{
  const r=await api('deletePost',{postId:p.id})
  if(r?.ok){feedRows=feedRows.filter(x=>x.id!==p.id);profileRows=profileRows.filter(x=>x.id!==p.id);cache.delete(p.id);redraw();toast('已删除')}
 },'删除')
}
function updatePost(p){
 for(const arr of [feedRows,profileRows]){const i=arr.findIndex(x=>x.id===p.id);if(i!==-1)arr[i]=p}
 redraw()
}
function dismissPostMenus(target){
 for(const menu of document.querySelectorAll('.post-menu[open]')){
  if(!menu.contains(target))menu.open=false
 }
}
document.addEventListener('click',e=>{
 const menu=document.querySelector('.post-menu[open]')
 if(!menu||menu.contains(e.target))return
 dismissPostMenus(e.target)
 e.preventDefault();e.stopImmediatePropagation()
},true)
document.addEventListener('keydown',e=>{
 if(e.key!=='Escape')return
 const menu=document.querySelector('.post-menu[open]')
 if(menu){menu.open=false;menu.querySelector('summary').focus();e.preventDefault();e.stopPropagation()}
},true)
function card(p){
 const box=make('article','card social-post')
 const author=findPeer(p.author.id)?.name||p.author.name
 const openAuthor=()=>openSocialProfile(p.author.id,p.id)
 const row=make('div','row'),face=avatar(p.author.id,p.author.face,openAuthor),info=make('div','info')
 face.setAttribute('aria-label','查看 '+author+' 的资料')
 const name=btn(author,openAuthor,'post-author')
 info.append(name,make('div','meta',shortTime(p.ts)));row.append(face,info)
 const menu=make('details','post-menu'),toggle=make('summary','','⋯')
 toggle.setAttribute('aria-label','动态操作')
 const action=p.mine?btn('删除',()=>removePost(p)):btn('举报',()=>chooseReport('post',p.id))
 const perform=action.onclick
 action.onclick=()=>{menu.open=false;perform()}
 menu.append(toggle,action);row.append(menu)
 box.append(row);appendPostText(box,p.body)
 const paragraph=box.querySelector('.post-text')
 if(paragraph){
  paragraph.classList.add('clamped')
  const fold=btn('展开全文',()=>{
   const collapsed=paragraph.classList.toggle('clamped')
   fold.textContent=collapsed?'展开全文':'收起全文'
   fold.setAttribute('aria-expanded',String(!collapsed))
   if(collapsed&&box.getBoundingClientRect().top<0)box.scrollIntoView({block:'start'})
  },'fold-text')
  fold.hidden=true;paragraph.after(fold)
  requestAnimationFrame(()=>{if(paragraph.isConnected)fold.hidden=paragraph.scrollHeight<=paragraph.clientHeight+1})
 }
 if(p.image){
  if(cache.has(p.id)){
   const img=make('img','social-image');img.src=cache.get(p.id);img.alt='动态图片';img.onclick=()=>{if(cache.has(p.id)){cache.delete(p.id);cache.set(p.id,img.src);preview(img.src)}};box.append(img)
  }else{
   box.append(btn(failed.has(p.id)?'图片加载失败 · 重试':'查看图片',()=>loadPhoto(p.id,true),'post-placeholder'))
   if(!ntSaveData()&&!failed.has(p.id))pendingImages.add(p.id)
  }
 }
 const actions=make('div','post-actions')
 const like=btn(String(p.likes),async()=>{
  if(like.disabled)return
  like.disabled=true
  const r=await api('like',{postId:p.id,on:!p.liked})
  like.disabled=false
  if(r?.post)updatePost(r.post)
 },'btn post-like')
 like.setAttribute('aria-pressed',String(!!p.liked))
 like.setAttribute('aria-label',(p.liked?'取消赞':'点赞')+'，'+p.likes)
 const comment=btn(String(p.comments),()=>openComments(p.id,comment),'btn post-comment')
 comment.setAttribute('aria-label','评论 '+p.comments)
 actions.append(like,comment)
 const tag=box.querySelector('.post-locality');if(tag)box.append(tag);box.append(actions);return box
}
function drawFeedStatus(){
 const status=get('feedStatus')
 status.replaceChildren()
 status.hidden=!feedError&&!feedLoading
 if(feedError)status.append(make('span','',feedError),btn('重试',()=>loadFeed(feedRetryMore)))
 else if(feedLoading)status.textContent=feedRows.length?'正在更新动态…':'动态加载中…'
 get('refreshFeed').disabled=feedLoading
 get('moreFeed').disabled=feedLoading
}
function drawFeed(){
 feed.replaceChildren();get('moreFeed').hidden=!feedMore
 drawFeedStatus()
 if(!data?.socialSupport){feed.append(make('div','feed-empty','服务端暂不支持动态'));return}
 if(!feedRows.length){
  if(feedLoaded&&!feedError){
   const start=make('div','topic-start')
   start.id='topicStart'
   start.append(make('b','',filter==='following'?'还没有关注动态':'暂时还没有动态'),make('p','meta','从一个小问题开始，选好后可修改'))
   const topics=[['问附近','20元内哪家汤面好吃？'],['找搭子','周末有人想一起打羽毛球吗？'],['随手拍','今天的晚霞，你拍到了吗？']]
   for(const [label,example] of topics)start.append(btn(label,()=>{
    const existing=body.value||media||savedArea
    get('openPost').click()
    if(!get('composer').classList.contains('show'))return
    if(existing)return toast('已保留你的草稿，放弃后可使用话题')
    body.value=example;renderComposer();body.focus()
   }))
   if(filter==='following')start.append(btn('浏览全部动态',()=>setFilter('all'),'fold-text'))
   feed.append(start)
  }
  return
 }
 for(const p of feedRows)if(permitted(p.author.id))feed.append(card(p))
}
function mergeRows(rows,items){const m=new Map(rows.map(p=>[p.id,p]));for(const p of items)m.set(p.id,p);return [...m.values()].sort((a,b)=>b.id-a.id)}
async function loadFeed(more=false){
 if(!data?.socialSupport){drawFeed();return}
 if(feedLoading){reloadFeed=true;return}
 const current=filter,before=more?feedRows.at(-1)?.id:undefined
 feedLoading=true;feedError='';drawFeedStatus()
 try{
  const result=await api('feed',{filter:current,target:0,before},true)
  if(current!==filter||reloadFeed)return
  if(!result?.feed){feedRetryMore=more;feedError=feedRows.length?'更新失败，已保留当前动态。':'动态加载失败，请重试。';return}
  feedRows=mergeRows(more?feedRows:[],result.items)
  feedMore=result.hasMore;feedLoaded=true
  if(!more){get('newFeed').hidden=true;get('newFeed').textContent='有新动态 · 点击查看'}
 }finally{
  feedLoading=false
  if(reloadFeed){reloadFeed=false;void loadFeed()}
  else if(filter===current)drawFeed()
 }
}
let feedTimer,pull,signalKey=''
function refreshOnReturn(){
 clearTimeout(feedTimer)
 if(activeTab!=='discover'||document.hidden||feedLoading)return
 if(!feedLoaded||!feedRows.length||window.scrollY<10&&feedRows.length<=16)void loadFeed()
 else if(data?.socialSignals?.latest>feedRows[0].id&&filter==='all')get('newFeed').hidden=false
}
// A deliberate tap on a badged tab should reveal unread activity even after deep scrolling.
document.querySelector('.nav [data-id=discover]').addEventListener('click',()=>{
 if(!get('discoverInbox').hidden)window.scrollTo(0,0)
})
window.enterFeed=()=>{
 if(!window.restoringFeed)refreshOnReturn()
}
window.refreshSocial=refreshOnReturn
function manualFeed(){
 if(feedLoading)return
 window.scrollTo(0,0);void loadFeed()
}
get('newFeed').onclick=manualFeed
const discover=get('discover')
discover.addEventListener('touchstart',e=>{
 pull=window.scrollY<=0&&e.touches.length===1&&!e.target.closest('button,input')?e.touches[0]:null
},{passive:true})
discover.addEventListener('touchcancel',()=>{pull=null})
discover.addEventListener('touchend',e=>{
 const a=pull,b=e.changedTouches[0];pull=null
 if(a&&b&&!e.touches.length&&b.clientY-a.clientY>75&&Math.abs(b.clientX-a.clientX)<40)manualFeed()
},{passive:true})
let expanded=false
function activity(rows){
 const box=get('discoverInbox'),badge=get('discoverCount')
 const total=rows.reduce((sum,n)=>sum+(n.star?n.total:1),0)
 const count=total>99?'99+':String(total)+(data?.socialSignals?.more?'+':'')
 badge.textContent=total?count:''
 badge.hidden=box.hidden=!total
 const nav=badge.closest('button')
 nav.setAttribute('aria-label',total?'发现，'+count+' 条新互动':'发现')
 box.replaceChildren()
 if(!total){expanded=false;return}
 const head=make('div','activity-head')
 head.append(make('strong','','新互动'),make('span','',count+' 条'))
 box.append(head)
 for(const n of rows.slice(0,expanded?rows.length:3)){
  const who=findPeer(n.author)?.name||'有人'
  const title=n.star?n.total+' 人赞了你的动态':who+(n.reply?' 回复了你的评论':' 评论了你的动态')
  const jump=btn('',()=>openComments(n.post,jump,n),'activity-row')
  const icon=make('span',n.star?'activity-like':'activity-reply')
  icon.setAttribute('aria-hidden','true')
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  svg.setAttribute('viewBox','0 0 24 24')
  const shape=document.createElementNS(svg.namespaceURI,'path')
  shape.setAttribute('d',n.star?'M12 21 3.7 12.7C-2.7 5.9 6.2-1 12 5.5 17.8-1 26.7 5.9 20.3 12.7Z':'M12 3a9 8.4 0 0 0-7.6 13L3 21l5.2-1.9A9 8.4 0 1 0 12 3Z')
  svg.append(shape);icon.append(svg)
  jump.append(icon,make('span','activity-label',title))
  box.append(jump)
 }
 if(rows.length>3){
  const toggle=btn(expanded?'收起':'查看全部互动',()=>{
   expanded=!expanded;activity(rows)
   box.querySelector('.activity-toggle').focus({preventScroll:true})
  },'activity-toggle')
  toggle.setAttribute('aria-expanded',String(expanded));box.append(toggle)
 }
}
function socialUpdates(){
 const info=data.socialSignals
 if(!info){
  signalKey=''
  activity([])
  get('socialInbox').replaceChildren();get('socialInbox').hidden=true
  document.querySelector('.nav [data-id=messages]').classList.remove('has-replies')
  return
 }
 const box=get('socialInbox'),rows=[...info.alerts,...info.stars]
 const key=JSON.stringify([data.me.id,info,info.alerts.map(n=>findPeer(n.author)?.name)])
 if(signalKey===key)return
 signalKey=key
 activity(rows)
 box.replaceChildren();box.hidden=!rows.length
 document.querySelector('.nav [data-id=messages]').classList.toggle('has-replies',!!rows.length)
 if(rows.length){
  const label=make('strong','','互动提醒')
  box.append(label)
  for(const n of rows.slice(0,3)){
   const who=findPeer(n.author)?.name||'有人'
   const title=n.star?n.total+' 人赞了你的动态':who+(n.reply?' 回复了你的评论':' 评论了你的动态')
   const jump=btn(title+'　›',()=>openComments(n.post,jump,n),'social-link')
   box.append(jump)
  }
 }
 if(activeTab==='discover'&&feedLoaded&&!feedLoading){
  if(filter==='all'&&info.latest>(feedRows[0]?.id||0)){
   if(feedRows.length)get('newFeed').hidden=false
   else feedTimer=setTimeout(refreshOnReturn,120)
  }
  if(window.scrollY>get('discoverInbox').offsetHeight&&rows.some(n=>feedRows.some(p=>p.id===n.post))){
   get('newFeed').textContent='有新互动 · 刷新动态';get('newFeed').hidden=false
  }else if(get('newFeed').textContent.startsWith('有新互动')){
   get('newFeed').textContent='有新动态 · 点击查看'
   get('newFeed').hidden=filter!=='all'||info.latest<=(feedRows[0]?.id||0)
  }
 }
}
// Only clear displayed comments. A later like has a higher server sequence.
let readTimer
function scheduleRead(){
 clearTimeout(readTimer)
 readTimer=setTimeout(readSignals,180)
}
get('commentList').addEventListener('scroll',scheduleRead,{passive:true})
async function readSignals(){
 const info=data?.socialSignals,postId=commentPost,owner=data?.me.id
 if(!info||!foreground||document.hidden||!get('commentSheet').classList.contains('show'))return
 const list=get('commentList'),bounds=list.getBoundingClientRect()
 const cids=info.alerts.filter(n=>{
  if(n.post!==postId)return false
  const rect=list.querySelector('[data-cid="'+n.cid+'"] p')?.getBoundingClientRect()
  return rect&&rect.top<bounds.bottom&&rect.bottom>bounds.top
 }).map(n=>n.cid)
 const star=info.stars.find(n=>n.post===postId)?.star
 if(!star&&!cids.length)return
 const done=await api('interactionRead',{postId,cids,star},true)
 if(!done?.ok||owner!==data?.me.id||!data.socialSignals)return
 const current=data.socialSignals
 current.alerts=current.alerts.filter(n=>n.post!==postId||!cids.includes(n.cid))
 if(star)current.stars=current.stars.filter(n=>n.post!==postId||n.star>star)
 socialUpdates()
}
get('refreshFeed').onclick=manualFeed
get('moreFeed').onclick=()=>loadFeed(true)
function setFilter(value){
 if(value===filter)return
 filter=value;feedRows=[];feedMore=false;feedLoaded=false;feedError=''
 get('feedAll').classList.toggle('selected',filter==='all')
 get('feedFollowing').classList.toggle('selected',filter==='following')
 get('feedAll').setAttribute('aria-pressed',String(filter==='all'))
 get('feedFollowing').setAttribute('aria-pressed',String(filter==='following'))
 drawFeed();loadFeed()
}
get('feedAll').onclick=()=>setFilter('all');get('feedFollowing').onclick=()=>setFilter('following')
let savedArea='',sourcePost=0
window.socialClosing=id=>{
 if(id==='composer'&&!body.disabled){
  if(areaInput.value.trim())savedArea=areaInput.value.trim()
  areaInput.value=''
 }
 if(id==='commentSheet'||id==='profileSheet')cancelPending()
}
get('discardPost').onclick=()=>ask('放弃草稿？','正文、图片和地点将一起清除。',()=>{
 if(body.disabled||compressing)return
 body.value='';media=null;postKey='';areaInput.value='';savedArea='';get('draftTools').hidden=true;renderComposer();body.focus()
},'放弃')
get('restoreArea').onclick=()=>{
 if(body.disabled)return
 areaInput.value=savedArea;savedArea='';get('restoreArea').hidden=true;renderComposer();areaInput.focus()
}
function renderComposer(){
 const count=body.value.length+areaSuffix().length
 get('postCount').textContent=count>500?'超出 '+(count-500)+' 字，请缩短正文或移除位置':count+'/500'
 get('postCount').classList.toggle('danger',count>500)
 paintArea()
 submit.disabled=body.disabled||areaInvalid()||count>500||compressing||!body.value.trim();submit.textContent=compressing?'处理中…':'发布'
 get('removeMedia').hidden=!media
 const area=get('postPreview');area.replaceChildren()
 if(media){const img=make('img','social-image');img.src=media;img.alt='待发送图片';area.append(img)}
}
get('openPost').onclick=()=>{
 if(!data?.socialSupport)return toast('请先升级服务端')

 get('draftTools').hidden=!(body.value||media||savedArea)
 get('restoreArea').hidden=!savedArea
 get('restoreArea').textContent='附上 '+savedArea
 get('composer').classList.add('show');renderComposer();body.focus()
}
body.oninput=renderComposer
get('imageButton').onclick=()=>{if(!compressing)get('imageInput').click()}
get('removeMedia').onclick=()=>{media=null;renderComposer()}
get('imageInput').onchange=async e=>{
 const f=e.target.files[0];e.target.value=''
 if(!f||compressing)return
 if(!/^image\/(jpeg|png|webp)$/.test(f.type)||f.size>10485760)return toast('请选择 10 MB 内的 JPG、PNG 或 WebP')
 compressing=true;renderComposer();const url=URL.createObjectURL(f)
 try{
  const img=new Image();img.src=url;await img.decode()
  const w=img.naturalWidth,h=img.naturalHeight
  if(!w||!h||w*h>40000000)throw Error()
  const src=ntCompressPhoto(img,w,h)
  if(!src)throw Error();media=src
 }catch{toast('图片处理失败，请换一张照片')}
 finally{compressing=false;URL.revokeObjectURL(url);renderComposer()}
}
submit.onclick=async()=>{
 const text=body.value.trim()+areaSuffix(),src=media
 if(!body.value.trim()||text.length>500||areaInvalid()||compressing||body.disabled)return
 const key=text+'\0'+(src||'')
 if(key!==postKey){postKey=key;postNonce=token()}
 areaInput.disabled=true;body.disabled=true;submit.disabled=true;submit.textContent='发布中…'
 try{
  const r=await api('post',{text,clientId:postNonce,...(src?{jpeg:src.split(',')[1]}:{})})
  if(r?.review){
   body.value='';areaInput.value='';media=null;postKey='';savedArea='';hide('composer');toast(reviewResult(r.review))
  }else if(r?.post){
   if(src)putPhoto(r.post.id,src.split(',')[1]);feedRows=mergeRows(feedRows,[r.post]);body.value='';areaInput.value='';media=null;postKey='';savedArea='';hide('composer');drawFeed();toast('动态已发布')
  }
 }finally{body.disabled=false;renderComposer()}
}
// Submitted as plain post text so old clients and moderation see the same location.
const areaInput=get('areaManual')
const areaName=()=>areaInput.value.trim()
const areaSize=()=>Array.from(areaName()).length
const areaInvalid=()=>areaSize()>30||/[\u0000-\u001f\u007f\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(areaName())
function areaSuffix(){return areaName()?'\n📍 发布于：'+areaName():''}
function paintArea(){
 const invalid=areaInvalid()
 areaInput.disabled=body.disabled
 areaInput.setAttribute('aria-invalid',String(invalid))
 get('areaCount').textContent=areaSize()+'/30'
 get('areaOptions').classList.toggle('invalid',invalid)
 get('areaHelp').textContent=invalid?(areaSize()>30?'地点最多填写 30 个字符。':'请移除地点中的特殊控制字符。'):'地点随动态公开，请勿填写住址或宿舍号。'
}
areaInput.oninput=()=>{savedArea='';get('restoreArea').hidden=true;renderComposer()}
// Closed drafts require an explicit location restore. Never persist the label.
function revealArea(){
 if(document.activeElement!==areaInput)return
 requestAnimationFrame(()=>{
  if(document.activeElement===areaInput)get('areaOptions').scrollIntoView({block:'center'})
 })
}
areaInput.addEventListener('focus',revealArea)
window.addEventListener('resize',revealArea)
window.visualViewport?.addEventListener('resize',revealArea)
const broadName=/^[一-龥]{1,16}(?:市|州|盟|地区|区|县|旗)(?: · [一-龥]{1,16}(?:区|县|旗))?$/u
const areaLine=/\n📍 ([^\n]+)$/u
function appendPostText(box,text){
 const match=text.match(areaLine)
 const name=match?.[1]||''
 const manual=name.startsWith('发布于：')&&name.length>4&&Array.from(name.slice(4)).length<=30
 if(!manual&&!broadName.test(name)){box.append(make('p','post-text',text));return}
 box.append(make('p','post-text',text.slice(0,match.index)))
 const label=make('div','post-locality',manual?name:'发布于：'+name)
 label.prepend(get('areaOptions').querySelector('svg').cloneNode(true))
 box.append(label)
}

let statsOwner=null,refreshStatsAt=0
function displayMyStats(profile){
 if(profile?.id!==data?.me.id||!Number.isInteger(profile.following)||!Number.isInteger(profile.followers))return
 get('myFollowing').textContent=profile.following
 get('myFollowers').textContent=profile.followers
 get('myStats').hidden=false
 refreshStatsAt=Date.now()+60000
}
window.refreshMyStats=async()=>{
 if(!data?.socialSupport||!foreground||document.hidden)return
 const owner=data.me.id
 if(statsOwner!==owner){
  statsOwner=owner
  get('myStats').hidden=true
  refreshStatsAt=0
 }
 // Only fetch on an idle connection. A busy request defers this to the next sync.
 if(Date.now()<refreshStatsAt||requesting||pending)return
 refreshStatsAt=Date.now()+10000
 try{
  const result=await rpc('profileView',{target:owner})
  displayMyStats(result.profile)
 }catch{ /* The profile link remains usable while counters are unavailable. */ }
}
function drawProfile(p){
 currentProfile=p;const own=p.id===data.me.id;get('profilePostsTitle').textContent=own?'我的动态':'TA 的动态'
 const box=get('profileBody'),acts=get('profileActions');box.replaceChildren();acts.replaceChildren()
 const top=make('div','profile-top'),face=avatar(p.id,p.face),info=make('div','info')
 info.append(make('h2','',findPeer(p.id)?.name||p.name),make('div','meta',p.number+' · '+p.gender+(p.age?' · '+p.age+' 岁':'')+' · '+(p.online?'在线':'离线')));top.append(face,info);box.append(top)
 const nearby=findPeer(p.id)
 if(!own&&activeTab==='near'&&nearby?.range&&typeof ntDistance==='function'&&ntPeers().some(q=>q.id===p.id)){
  info.append(make('div','meta',ntDistance(nearby)))
 }
 const stats=make('div','profile-counters');for(const [value,label] of [[p.following,'关注'],[p.followers,'粉丝']]){const item=make('div');item.append(make('b','',String(value)),make('div','meta',label));stats.append(item)}
 box.append(stats,make('p','profile-bio',p.bio||'暂未填写个人简介'))
 const interests=make('div','interest-list')
 renderTags(interests,p.tags)
 box.append(interests)
 if(own){displayMyStats(p);if(data.nicknameSupport)acts.append(btn('修改昵称',()=>window.openNickname(),'btn'));return}
 acts.append(btn(p.follows?(p.followsMe?'互相关注':'已关注'):'＋ 关注',async()=>{
  const r=await api('follow',{target:p.id,on:!p.follows});if(r?.profile)refreshStatsAt=0
  if(r?.profile&&profileId===p.id){drawProfile(r.profile);if(filter==='following')feedLoaded=false}
 },'btn'+(p.follows?' selected':'')),btn('发消息',()=>{hide('profileSheet');openChat(p.id,sourcePost)},'primary'))
 const safe=make('div','post-actions')
 safe.append(btn('拉黑',()=>ask('拉黑 '+p.name,'拉黑后双方无法聊天或查看彼此动态。',async()=>{if(await sync('block',{target:p.id})){hide('profileSheet');feedRows=feedRows.filter(x=>x.author.id!==p.id);profileRows=[];cache.clear();drawFeed()}},'拉黑')),btn('举报用户',()=>{
  delete get('reportSheet').dataset.mid;reportTarget=p.id;show('reportName','举报 '+p.name);restoreReport('reportSheet','user:'+p.id);get('reportSheet').classList.add('show')
 }))
 box.append(safe)
}
function drawProfilePosts(){
 const el=get('profilePosts');el.replaceChildren();get('profileMore').hidden=!profileMore
 if(profileState==='loading'){el.append(make('p','meta','动态加载中…'));return}
 if(profileState==='error'){
  el.append(make('p','meta','动态加载失败。'),btn('重试',()=>loadProfile()))
  return
 }
 if(!profileRows.length){el.append(make('div','feed-empty','暂无动态'));return}
 for(const p of profileRows)if(permitted(p.author.id))el.append(card(p))
}
async function loadProfile(more=false){
 const id=profileId;if(!id)return
 const request=profileRequest
 if(!more){profileState='loading';drawProfilePosts()}
 const r=await api('feed',{target:id,filter:'all',before:more?profileRows.at(-1)?.id:undefined},true)
 if(request!==profileRequest||!get('profileSheet').classList.contains('show'))return
 if(r?.feed){profileRows=mergeRows(more?profileRows:[],r.items);profileMore=r.hasMore;profileState='ready'}
 else profileState=more?'ready':'error'
 drawProfilePosts()
}
get('profileMore').onclick=()=>loadProfile(true)
window.openSocialProfile=async (id,post=0)=>{
 sourcePost=post
 if(!permitted(id))return toast('该用户暂不可见')
 const request=++profileRequest
 const sheet=get('profileSheet'),person=findPeer(id)
 profileId=id;currentProfile=null;profileRows=[];profileMore=false
 get('profileBody').replaceChildren(make('h2','',person.name),make('p','meta',person.bio||'正在加载资料…'))
 get('profileActions').replaceChildren();get('profilePosts').replaceChildren();get('profileMore').hidden=true
 get('profilePostsTitle').textContent=id===data.me.id?'我的动态':'TA 的动态'
 sheet.classList.add('show');sheet.scrollTop=0;sheet.querySelector('.sheet').scrollTop=0
 const r=await api('profileView',{target:id},true)
 if(request!==profileRequest||!sheet.classList.contains('show')||!permitted(id))return
 if(!r?.profile){
  get('profileBody').append(make('p','meta','详细资料暂未加载。'))
  get('profileActions').append(btn('重试资料',()=>openSocialProfile(id,post)))
  if(id!==data.me.id)get('profileActions').append(btn('发消息',()=>{if(permitted(id)){hide('profileSheet');openChat(id,post)}},'primary'))
  return
 }
 drawProfile(r.profile)
 await loadProfile()
}
get('myFace').onclick=()=>data&&openSocialProfile(data.me.id)
function renderComments(r){
 if(commentPost!==r.post.id)return
 currentComments=r;get('commentTitle').textContent='评论 · '+r.post.comments
 const box=get('commentList');box.replaceChildren()
 if(r.hasEarlier&&r.comments.length){
  const more=btn('查看更早评论',async()=>{
   more.disabled=true
   const page=await api('comments',{postId:r.post.id,before:r.comments[0].id})
   more.disabled=false
   if(!page?.post||currentComments!==r||commentPost!==r.post.id||!more.isConnected)return
   const scroller=box.scrollHeight>box.clientHeight?box:box.closest('.sheet')
   const previous=scroller.scrollHeight,top=scroller.scrollTop
   renderComments({...page,comments:[...page.comments,...r.comments]})
   scroller.scrollTop=top+scroller.scrollHeight-previous
  },'btn earlier-comments')
  box.append(more)
 }
 {
  const excerpt=make('div','comment-context')
  excerpt.append(make('strong','',r.post.author?.name||'原动态'),make('span','',r.post.body||'图片动态'))
  box.prepend(excerpt)
  if(!r.comments.length)box.append(make('div','feed-empty','还没有评论，来说两句吧'))
 }
 for(const c of r.comments){
  if(!permitted(c.author.id))continue
  const row=make('div','comment-row'),info=make('div','info')
  const face=avatar(c.author.id,c.author.face,()=>{hide('commentSheet');openSocialProfile(c.author.id)})
  face.setAttribute('aria-label','查看 '+c.author.name+' 的资料')
  info.append(make('b','',findPeer(c.author.id)?.name||c.author.name),make('p','',c.text),make('div','meta',shortTime(c.ts)));row.append(face,info)
  row.dataset.cid=c.id
  const reply=()=>{
   if(!data?.socialSignals)return commentInput.focus()
   replyTo={id:c.id,name:c.author.name};rememberComment();commentInput.focus()
   row.scrollIntoView({block:'nearest'})
  }
  if(c.reply)info.querySelector('p').prepend(make('span','reply-name','回复 '+c.reply.name+'：'))
  info.querySelector('p').onclick=reply
  if(data?.socialSignals)info.append(btn('回复',reply,'reply-link'))
  if(c.mine)row.append(btn('删除',()=>ask('删除评论','删除后其他成员不可见。',async()=>{const d=await api('deleteComment',{commentId:c.id});if(d?.ok)await openComments(r.post.id)},'删除'),'btn delete-comment'))
  else row.append(btn('举报',()=>chooseReport('comment',c.id)))
  box.append(row)
 }
 updatePost(r.post)
}
// Session-local drafts. Each edit replaces the object even for identical text.
let replyTo=null,loading=null
const drafts=new Map(),sending=new Map(),commentInput=get('commentText')
const commentButton=get('commentForm').querySelector('button')
function paintComment(){
 commentButton.disabled=sending.has(commentPost)||!commentInput.value.trim()
 commentButton.textContent=sending.has(commentPost)?'发送中':'发送'
 get('replyTarget').hidden=!replyTo
 get('replyTarget').firstChild.textContent=replyTo?'回复 '+replyTo.name:''
}
function rememberComment(){
 if(commentInput.value||replyTo)drafts.set(commentPost,{text:commentInput.value,reply:replyTo})
 else drafts.delete(commentPost)
 paintComment()
}
commentInput.addEventListener('input',rememberComment)
get('replyTarget').lastChild.onclick=()=>{replyTo=null;rememberComment();commentInput.focus()}
function cancelPending(){
 commentRequest++
 if(loading?.trigger){loading.trigger.removeAttribute('aria-busy');loading.trigger.textContent=loading.label}
 loading=null
}
async function openComments(id,trigger,note){
 if(trigger?.classList.contains('activity-row'))trigger=trigger.querySelector('.activity-label')
 if(loading?.id===id&&loading.trigger===trigger)return
 cancelPending()
 const request=commentRequest,origin=activeTab,profile=get('profileSheet').classList.contains('show')
 loading={id,trigger,label:trigger?.textContent}
 if(trigger){trigger.setAttribute('aria-busy','true');trigger.textContent='加载中…'}
 try{
  if(sending.size)await Promise.all(sending.values())
  if(request!==commentRequest)return
  const r=await api('comments',{postId:id,focus:note?.cid})
  if(request!==commentRequest||origin!==activeTab||profile!==get('profileSheet').classList.contains('show')||
   document.querySelector('.overlay.show:not(#profileSheet):not(#commentSheet)')||window.fullOpen?.()||!r?.post)return
  commentInput.value=drafts.get(id)?.text||''
  replyTo=drafts.get(id)?.reply||null
  commentPost=id;paintComment();get('commentSheet').classList.add('show');renderComments(r)
  const list=get('commentList')
  list.scrollTop=0
  if(note?.cid){
   const target=list.querySelector('[data-cid="'+note.cid+'"]')
   if(target){target.classList.add('highlight');target.scrollIntoView({block:'nearest'})}
   else toast('这条评论已不可见')
  }
  scheduleRead()
 }finally{if(request===commentRequest)cancelPending()}
}
window.pausePosts=()=>{clearTimeout(feedTimer);cancelPending()}
const overlayObserver=new MutationObserver(()=>{
 if(loading&&document.querySelector('.overlay.show:not(#profileSheet):not(#commentSheet)'))cancelPending()
})
for(const panel of document.querySelectorAll('.overlay'))overlayObserver.observe(panel,{attributes:true,attributeFilter:['class']})
get('commentForm').onsubmit=async e=>{
 e.preventDefault();const id=commentPost,text=get('commentText').value.trim();if(!id||!text)return
 const draft=drafts.get(id)
 if(!draft||sending.has(id))return
 if(draft.reply&&!data?.socialSignals)return toast('暂时无法回复，已保留草稿')
 if(!draft.nonce)draft.nonce=token()
 const submission=api('comment',{postId:id,text,replyTo:draft.reply?.id,clientId:draft.nonce})
 sending.set(id,submission);paintComment()
 try{
  const r=await submission
  if(!r?.post)return
  if(drafts.get(id)===draft){
   drafts.delete(id)
   if(id===commentPost){commentInput.value='';replyTo=null}
  }
  if(id===commentPost){
   renderComments(r)
   const list=get('commentList');list.scrollTop=list.scrollHeight
  }
 }finally{sending.delete(id);paintComment()}
}
let allowedKey='',nameKey=''
window.socialVisibilityChanged=()=>{
 if(!data)return
 const ids=new Set([data.me.id,...data.peers.map(p=>p.id)])
 const revoked=data.scale&&window.ntSocialPeers().some(id=>!ids.has(id))
 authors.clear()
 const key=data.scale?'wide'+data.me.id:[...ids].sort().join(',')
 if(allowedKey&&(key!==allowedKey||revoked)){
  refreshStatsAt=0
  feedRows=feedRows.filter(p=>permitted(p.author.id));profileRows=profileRows.filter(p=>permitted(p.author.id));cache.clear();failed.clear();pendingImages.clear()
  if(profileId&&!permitted(profileId))hide('profileSheet')
  hide('commentSheet');redraw()
 }
 const names=JSON.stringify([data.me,...data.peers].map(p=>[p.id,p.name]))
 if(nameKey&&names!==nameKey){
  redraw()
  if(currentProfile&&permitted(currentProfile.id)&&get('profileSheet').classList.contains('show'))drawProfile(currentProfile)
  if(currentComments&&get('commentSheet').classList.contains('show'))renderComments(currentComments)
 }
 nameKey=names;allowedKey=key;socialUpdates()
}
setInterval(()=>{
 if(!foreground||document.hidden||pending||requesting)return
 const view=get('discover').classList.contains('active')||get('profileSheet').classList.contains('show')
 if(!view)return
 const id=[...pendingImages].find(x=>!cache.has(x)&&!failed.has(x))
 if(id){pendingImages.delete(id);loadPhoto(id)}
},1500)
})();
