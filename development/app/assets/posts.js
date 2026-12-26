(()=>{
'use strict'
const get=id=>document.getElementById(id),body=get('postText'),submit=get('postSubmit'),feed=get('postFeed')
let currentProfile=null,currentComments=null;let filter='all',feedRows=[],feedMore=false,feedLoaded=false,profileId=0,profileRows=[],profileMore=false,commentPost=0,reportItem=null,media=null,compressing=false,postNonce='',postKey='',commentRequest=0
let feedLoading=false,feedError='',feedRetryMore=false,reloadFeed=false,profileRequest=0,profileState='idle'
const cache=new Map(),failed=new Set(),pendingImages=new Set()
const make=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e}
const btn=(text,callback,cls='btn')=>{const e=make('button',cls,text);e.type='button';e.onclick=callback;return e}
const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('')
const permitted=id=>!!data&&(Number(id)===data.me.id||data.peers.some(p=>p.id===Number(id)))
const findPeer=id=>data?.me.id===id?data.me:data?.peers.find(p=>p.id===id)
const avatar=(id,face,action)=>{const e=action?btn('',action,'avatar person-profile'):make('div','avatar');paintFace(e,findPeer(id)||{face});return e}
async function api(op,args={},quiet=false){
 if(!data?.socialSupport){if(!quiet)toast('动态服务暂不可用，请稍后再试');return null}
 if(requesting){if(!quiet)toast('正在同步，请稍等');return null}
 requesting=true
 try{await waitIdle();return await rpc(op,args)}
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
 const current=reportItem,r=await api('reportContent',{...current,reason:get('contentReason').value,note:get('contentNote').value.trim()})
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
 const openAuthor=()=>openSocialProfile(p.author.id)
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
 box.append(row,make('p','post-text',p.body))
 if(p.image){
  if(cache.has(p.id)){
   const img=make('img','social-image');img.src=cache.get(p.id);img.alt='动态图片';img.onclick=()=>preview(img.src);box.append(img)
  }else{
   box.append(btn(failed.has(p.id)?'图片加载失败 · 重试':'查看图片',()=>loadPhoto(p.id,true),'post-placeholder'))
   if(!failed.has(p.id))pendingImages.add(p.id)
  }
 }
 const actions=make('div','post-actions')
 const like=btn(String(p.likes),async()=>{
  const r=await api('like',{postId:p.id,on:!p.liked})
  if(r?.post)updatePost(r.post)
 },'btn post-like')
 like.setAttribute('aria-pressed',String(!!p.liked))
 like.setAttribute('aria-label',(p.liked?'取消赞':'点赞')+'，'+p.likes)
 const comment=btn(String(p.comments),()=>openComments(p.id),'btn post-comment')
 comment.setAttribute('aria-label','评论 '+p.comments)
 actions.append(like,comment)
 box.append(actions);return box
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
  if(feedLoaded&&!feedError)feed.append(make('div','feed-empty',filter==='following'?'还没有关注动态。':'暂无动态，分享你的第一条生活动态吧。'))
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
 }finally{
  feedLoading=false
  if(reloadFeed){reloadFeed=false;void loadFeed()}
  else if(filter===current)drawFeed()
 }
}
window.enterFeed=()=>{if(!feedLoaded&&!feedLoading&&!feedError)loadFeed()}
get('refreshFeed').onclick=()=>loadFeed()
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
let lastCompose=''
function renderComposer(){
 get('postCount').textContent=body.value.length+'/500'
 submit.disabled=compressing||!body.value.trim();submit.textContent=compressing?'处理中…':'发布'
 get('removeMedia').hidden=!media
 const area=get('postPreview');area.replaceChildren()
 if(media){const img=make('img','social-image');img.src=media;img.alt='待发送图片';area.append(img)}
}
get('openPost').onclick=()=>{
 if(!data?.socialSupport)return toast('请先升级服务端')
 if(!data.quota.vip&&!data.quota.left)return toast('今日免费额度已用完')
 get('composer').classList.add('show');renderComposer();body.focus();if(areaInput.value)toast('已恢复草稿和地点，请确认后发布')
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
  let scale=Math.min(1,1024/Math.max(w,h)),src=''
  const canvas=document.createElement('canvas'),g=canvas.getContext('2d')
  for(let i=0;i<6;i++){
   canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale))
   g.fillStyle='#fff';g.fillRect(0,0,canvas.width,canvas.height);g.drawImage(img,0,0,canvas.width,canvas.height)
   src=canvas.toDataURL('image/jpeg',i<2?.76:.62)
   if(src.startsWith('data:image/jpeg;base64,')&&src.length<=170000)break
   src='';scale*=.78
  }
  if(!src)throw Error();media=src
 }catch{toast('图片处理失败，请换一张照片')}
 finally{compressing=false;URL.revokeObjectURL(url);renderComposer()}
}
submit.onclick=async()=>{
 const text=body.value.trim(),src=media
 if(!text||compressing)return
 const key=text+'\0'+(src||'')
 if(key!==postKey){postKey=key;postNonce=token()}
 body.disabled=true;submit.disabled=true;submit.textContent='发布中…'
 try{
  const r=await api('post',{text,clientId:postNonce,...(src?{jpeg:src.split(',')[1]}:{})})
  if(r?.review){
   body.value='';areaInput.value='';media=null;postKey='';hide('composer');toast(reviewResult(r.review))
  }else if(r?.post){
   if(src)putPhoto(r.post.id,src.split(',')[1]);feedRows=mergeRows(feedRows,[r.post]);body.value='';areaInput.value='';media=null;postKey='';hide('composer');drawFeed();toast('动态已发布')
  }
 }finally{body.disabled=false;renderComposer()}
}
window.pausePosts=()=>{}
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
 info.append(make('h2','',findPeer(p.id)?.name||p.name),make('div','meta',p.gender+(p.age?' · '+p.age+' 岁':'')+' · '+(p.online?'在线':'离线')));top.append(face,info);box.append(top)
 const stats=make('div','profile-counters');for(const [value,label] of [[p.following,'关注'],[p.followers,'粉丝']]){const item=make('div');item.append(make('b','',String(value)),make('div','meta',label));stats.append(item)}
 box.append(stats,make('p','profile-bio',p.bio||'暂未填写个人简介'))
 const interests=make('div','interest-list')
 renderTags(interests,p.tags)
 box.append(interests)
 if(own){displayMyStats(p);if(data.nicknameSupport)acts.append(btn('修改昵称',()=>window.openNickname(),'btn'));return}
 acts.append(btn(p.follows?(p.followsMe?'互相关注':'已关注'):'＋ 关注',async()=>{
  const r=await api('follow',{target:p.id,on:!p.follows});if(r?.profile)refreshStatsAt=0
  if(r?.profile&&profileId===p.id){drawProfile(r.profile);if(filter==='following')feedLoaded=false}
 },'btn'+(p.follows?' selected':'')),btn('发消息',()=>{hide('profileSheet');openChat(p.id)},'primary'))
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
window.openSocialProfile=async id=>{
 if(!permitted(id))return toast('该用户暂不可见')
 const request=++profileRequest
 const sheet=get('profileSheet'),person=findPeer(id)
 profileId=id;currentProfile=null;profileRows=[];profileMore=false
 get('profileBody').replaceChildren(make('h2','',person.name),make('p','meta',person.bio||'正在加载资料…'))
 get('profileActions').replaceChildren();get('profilePosts').replaceChildren();get('profileMore').hidden=true
 sheet.classList.add('show');sheet.scrollTop=0
 const r=await api('profileView',{target:id},true)
 if(request!==profileRequest||!sheet.classList.contains('show')||!permitted(id))return
 if(!r?.profile){
  get('profileBody').append(make('p','meta','详细资料暂未加载。'))
  get('profileActions').append(btn('重试资料',()=>openSocialProfile(id)))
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
 if(!r.comments.length){
  const excerpt=make('div','comment-context')
  excerpt.append(make('strong','',r.post.author?.name||'原动态'),make('span','',r.post.body||'图片动态'))
  box.append(excerpt,make('div','feed-empty','还没有评论，来说两句吧'))
 }
 for(const c of r.comments){
  if(!permitted(c.author.id))continue
  const row=make('div','comment-row'),face=avatar(c.author.id,c.author.face),info=make('div','info')
  face.onclick=()=>{hide('commentSheet');openSocialProfile(c.author.id)}
  info.append(make('b','',findPeer(c.author.id)?.name||c.author.name),make('p','',c.text),make('div','meta',shortTime(c.ts)));row.append(face,info)
  if(c.mine)row.append(btn('删除',()=>ask('删除评论','删除后其他成员不可见。',async()=>{const d=await api('deleteComment',{commentId:c.id});if(d?.ok)await openComments(r.post.id)},'删除')))
  else row.append(btn('举报',()=>chooseReport('comment',c.id)))
  box.append(row)
 }
 updatePost(r.post)
}
// Session-local drafts. Each edit replaces the object even for identical text.
const drafts=new Map(),sending=new Map(),commentInput=get('commentText')
const commentButton=get('commentForm').querySelector('button')
function paintComment(){
 commentButton.disabled=sending.has(commentPost)
 commentButton.textContent=commentButton.disabled?'发送中':'发送'
}
commentInput.addEventListener('input',()=>{
 if(commentInput.value)drafts.set(commentPost,{text:commentInput.value})
 else drafts.delete(commentPost)
})
async function openComments(id){
 const request=++commentRequest
 if(sending.size){
  const origin=document.querySelector('.page.active')
  const profile=get('profileSheet').classList.contains('show')
  await Promise.all(sending.values())
  if(request!==commentRequest||!origin?.classList.contains('active')||profile!==get('profileSheet').classList.contains('show')||document.querySelector('.overlay.show:not(#profileSheet)')||window.fullOpen?.())return
 }
 const r=await api('comments',{postId:id})
 if(!r?.post||request!==commentRequest)return
 commentInput.value=drafts.get(id)?.text||''
 commentPost=id;paintComment();get('commentSheet').classList.add('show');renderComments(r)
}
get('commentForm').onsubmit=async e=>{
 e.preventDefault();const id=commentPost,text=get('commentText').value.trim();if(!id||!text)return
 const draft=drafts.get(id)
 if(!draft||sending.has(id))return
 if(!draft.nonce)draft.nonce=token()
 const submission=api('comment',{postId:id,text,clientId:draft.nonce})
 sending.set(id,submission);paintComment()
 try{
  const r=await submission
  if(!r?.post)return
  if(drafts.get(id)===draft){
   drafts.delete(id)
   if(id===commentPost)commentInput.value=''
  }
  if(id===commentPost)renderComments(r)
 }finally{sending.delete(id);paintComment()}
}
let allowedKey='',nameKey=''
window.socialVisibilityChanged=()=>{
 if(!data)return
 const key=[data.me.id,...data.peers.map(p=>p.id)].sort().join(',')
 if(allowedKey&&key!==allowedKey){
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
 nameKey=names;allowedKey=key
}
setInterval(()=>{
 if(!foreground||document.hidden||pending||requesting)return
 const view=get('discover').classList.contains('active')||get('profileSheet').classList.contains('show')
 if(!view)return
 const id=[...pendingImages].find(x=>!cache.has(x)&&!failed.has(x))
 if(id){pendingImages.delete(id);loadPhoto(id)}
},1500)
})();
