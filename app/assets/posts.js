(()=>{
'use strict'
const get=id=>document.getElementById(id),body=get('postText'),submit=get('postSubmit'),feed=get('postFeed')
let currentProfile=null,currentComments=null;let filter='all',feedRows=[],feedMore=false,feedLoaded=false,profileId=0,profileRows=[],profileMore=false,commentPost=0,reportItem=null,media=null,compressing=false,postNonce='',postKey='',commentNonce='',commentKey=''
const cache=new Map(),failed=new Set(),pendingImages=new Set()
const make=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e}
const btn=(text,callback,cls='btn')=>{const e=make('button',cls,text);e.type='button';e.onclick=callback;return e}
const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('')
const permitted=id=>!!data&&(Number(id)===data.me.id||data.peers.some(p=>p.id===Number(id)))
const findPeer=id=>data?.me.id===id?data.me:data?.peers.find(p=>p.id===id)
const avatar=(id,face)=>{const e=make('div','avatar');paintFace(e,findPeer(id)||{face});return e}
async function api(op,args={},quiet=false){
 if(!data?.socialSupport){if(!quiet)toast('请先升级 0.9.15 服务端');return null}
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
 reportItem={kind,contentId};get('contentNote').value='';get('contentReport').classList.add('show')
}
get('contentReportSubmit').onclick=async()=>{
 if(!reportItem)return
 const current=reportItem,r=await api('reportContent',{...current,reason:get('contentReason').value,note:get('contentNote').value.trim()})
 if(r?.ok&&reportItem===current){hide('contentReport');reportItem=null;toast('举报已提交')}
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
function card(p){
 const box=make('article','card social-post')
 const row=make('div','row'),face=avatar(p.author.id,p.author.face),info=make('div','info')
 face.onclick=()=>openSocialProfile(p.author.id)
 const n=make('b','',(findPeer(p.author.id)?.name||p.author.name));n.onclick=()=>openSocialProfile(p.author.id)
 info.append(n,make('div','meta',shortTime(p.ts)));row.append(face,info)
 if(p.mine)row.append(btn('删除',()=>removePost(p)))
 else row.append(btn('举报',()=>chooseReport('post',p.id)))
 box.append(row,make('p','post-text',p.body))
 if(p.image){
  if(cache.has(p.id)){
   const img=make('img','social-image');img.src=cache.get(p.id);img.alt='动态图片';img.onclick=()=>preview(img.src);box.append(img)
  }else{
   box.append(btn(failed.has(p.id)?'图片加载失败 · 重试':'查看图片',()=>loadPhoto(p.id,true)))
   if(!failed.has(p.id))pendingImages.add(p.id)
  }
 }
 const actions=make('div','post-actions')
 actions.append(btn((p.liked?'♥':'♡')+' '+p.likes,async()=>{const r=await api('like',{postId:p.id,on:!p.liked});if(r?.post)updatePost(r.post)},'btn'+(p.liked?' selected':'')),btn('评论 '+p.comments,()=>openComments(p.id)))
 box.append(actions);return box
}
function drawFeed(){
 feed.replaceChildren();get('moreFeed').hidden=!feedMore
 if(!data?.socialSupport){feed.append(make('div','feed-empty','服务端升级后即可查看真实动态'));return}
 if(!feedRows.length){feed.append(make('div','feed-empty',filter==='following'?'关注感兴趣的人，查看 TA 的动态。':'暂无动态，分享你的第一条生活动态吧。'));return}
 for(const p of feedRows)if(permitted(p.author.id))feed.append(card(p))
}
function mergeRows(rows,items){const m=new Map(rows.map(p=>[p.id,p]));for(const p of items)m.set(p.id,p);return [...m.values()].sort((a,b)=>b.id-a.id)}
async function loadFeed(more=false){
 if(!data?.socialSupport){drawFeed();return}
 const current=filter,before=more?feedRows.at(-1)?.id:undefined
 const r=await api('feed',{filter:current,target:0,before})
 if(r?.feed&&current===filter){feedRows=mergeRows(more?feedRows:[],r.items);feedMore=r.hasMore;feedLoaded=true;drawFeed()}
}
window.enterFeed=()=>{drawFeed();loadFeed()}
get('refreshFeed').onclick=()=>loadFeed()
get('moreFeed').onclick=()=>loadFeed(true)
function setFilter(value){
 if(value===filter)return
 filter=value;feedRows=[];feedMore=false;feedLoaded=false
 get('feedAll').classList.toggle('selected',filter==='all');get('feedFollowing').classList.toggle('selected',filter==='following')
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
   body.value='';media=null;postKey='';hide('composer');toast(reviewResult(r.review))
  }else if(r?.post){
   if(src)putPhoto(r.post.id,src.split(',')[1]);feedRows=mergeRows(feedRows,[r.post]);body.value='';media=null;postKey='';hide('composer');drawFeed();toast('动态已发布')
  }
 }finally{body.disabled=false;renderComposer()}
}
window.pausePosts=()=>{}
function drawProfile(p){
 currentProfile=p;const own=p.id===data.me.id;get('profilePostsTitle').textContent=own?'我的动态':'TA 的动态'
 const box=get('profileBody'),acts=get('profileActions');box.replaceChildren();acts.replaceChildren()
 const top=make('div','profile-top'),face=avatar(p.id,p.face),info=make('div','info')
 info.append(make('h2','',findPeer(p.id)?.name||p.name),make('div','meta',p.gender+(p.age?' · '+p.age+' 岁':'')+' · '+(p.online?'在线':'离线')));top.append(face,info);box.append(top)
 const stats=make('div','profile-counters');for(const [value,label] of [[p.following,'关注'],[p.followers,'粉丝']]){const item=make('div');item.append(make('b','',String(value)),make('div','meta',label));stats.append(item)}
 box.append(stats,make('p','profile-bio',p.bio||'暂未填写个人简介'))
 if(own){if(data.nicknameSupport)acts.append(btn('修改昵称',()=>window.openNickname(),'btn'));return}
 acts.append(btn(p.follows?(p.followsMe?'互相关注':'已关注'):'＋ 关注',async()=>{
  const r=await api('follow',{target:p.id,on:!p.follows});if(r?.profile&&profileId===p.id){drawProfile(r.profile);if(filter==='following')feedLoaded=false}
 },'btn'+(p.follows?' selected':'')),btn('发消息',()=>{hide('profileSheet');openChat(p.id)},'primary'))
 const safe=make('div','post-actions')
 safe.append(btn('拉黑',()=>ask('拉黑 '+p.name,'拉黑后双方无法聊天或查看彼此动态。',async()=>{if(await sync('block',{target:p.id})){hide('profileSheet');feedRows=feedRows.filter(x=>x.author.id!==p.id);profileRows=[];cache.clear();drawFeed()}},'拉黑')),btn('举报用户',()=>{
  reportTarget=p.id;show('reportName','举报 '+p.name);get('reportNote').value='';get('reportSheet').classList.add('show')
 }))
 box.append(safe)
}
function drawProfilePosts(){
 const el=get('profilePosts');el.replaceChildren();get('profileMore').hidden=!profileMore
 if(!profileRows.length){el.append(make('div','feed-empty','暂无动态'));return}
 for(const p of profileRows)if(permitted(p.author.id))el.append(card(p))
}
async function loadProfile(more=false){
 const id=profileId;if(!id)return
 const r=await api('feed',{target:id,filter:'all',before:more?profileRows.at(-1)?.id:undefined})
 if(r?.feed&&id===profileId){profileRows=mergeRows(more?profileRows:[],r.items);profileMore=r.hasMore;drawProfilePosts()}
}
get('profileMore').onclick=()=>loadProfile(true)
window.openSocialProfile=async id=>{
 if(!permitted(id))return toast('该用户暂不可见')
 const r=await api('profileView',{target:id})
 if(!r?.profile)return
 profileId=id;profileRows=[];profileMore=false;drawProfile(r.profile);drawProfilePosts()
 get('profileSheet').classList.add('show');await loadProfile()
}
get('myProfile').onclick=()=>data&&openSocialProfile(data.me.id)
function renderComments(r){
 if(commentPost!==r.post.id)return
 currentComments=r;get('commentTitle').textContent='评论 · '+r.post.comments
 const box=get('commentList');box.replaceChildren()
 if(!r.comments.length)box.append(make('div','feed-empty','还没有评论'))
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
async function openComments(id){
 const r=await api('comments',{postId:id})
 if(!r?.post)return
 if(commentPost!==id){get('commentText').value='';commentKey=''}
 commentPost=id;get('commentSheet').classList.add('show');renderComments(r)
}
get('commentForm').onsubmit=async e=>{
 e.preventDefault();const id=commentPost,text=get('commentText').value.trim();if(!id||!text)return
 const key=id+':'+text;if(key!==commentKey){commentKey=key;commentNonce=token()}
 const r=await api('comment',{postId:id,text,clientId:commentNonce})
 if(r?.post&&id===commentPost){get('commentText').value='';commentKey='';renderComments(r)}
}
let allowedKey='',nameKey=''
window.socialVisibilityChanged=()=>{
 if(!data)return
 const key=[data.me.id,...data.peers.map(p=>p.id)].sort().join(',')
 if(allowedKey&&key!==allowedKey){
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
