'use strict'
const fs=require('fs'),https=require('https'),path=require('path'),cp=require('child_process'),assert=require('assert/strict'),crypto=require('crypto'),{DatabaseSync}=require('node:sqlite')
const dir=fs.mkdtempSync('/tmp/nt099-'),ip='127.0.0.1',port=31999,gate=crypto.randomBytes(32).toString('hex'),zero='0'.repeat(32)
let child,version=11
function launch(legacy=false){
 child=cp.spawn(process.execPath,[path.join(__dirname,legacy?'legacy-api.cjs':'api.cjs')],{cwd:dir,env:{NT_BIND:ip,NT_PORT:String(port)},stdio:'inherit'})
 return new Promise(r=>setTimeout(r,500))
}
const stop=()=>new Promise(r=>{child.once('exit',r);child.kill()})
const read=f=>fs.readFileSync(path.join(dir,f),'utf8').trim()
const call=(token,op,props={},expected=200,opt={})=>new Promise((ok,no)=>{
 const body=JSON.stringify({version,reviewAware:true,op,...props})
 const headers={Authorization:'Bearer '+token,'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)}
 if(opt.key!==null)headers['X-NearTalk-Test-Key']=opt.key||gate
 const q=https.request({hostname:ip,port,path:'/v9',localAddress:opt.source||ip,method:'POST',ca:read('cert'),headers},r=>{
 let raw='';r.setEncoding('utf8');r.on('data',v=>raw+=v);r.on('end',()=>{try{assert.equal(r.statusCode,expected,op+' '+r.statusCode);ok(JSON.parse(raw))}catch(e){no(e)}})
 });q.on('error',no);q.end(body)
})
const raw=(token,url,method,headers={},body=null,expected=200)=>new Promise((ok,no)=>{
 const h={Authorization:'Bearer '+token,'X-NearTalk-Test-Key':gate,...headers}
 if(body)h['Content-Length']=body.length
 const q=https.request({hostname:ip,port,path:url,method,ca:read('cert'),headers:h},r=>{
  const chunks=[];r.on('data',v=>chunks.push(v));r.on('end',()=>{try{assert.equal(r.statusCode,expected,url);ok(Buffer.concat(chunks))}catch(e){no(e)}})
 });q.on('error',no);q.end(body)
})
const admin=(...args)=>cp.execFileSync(process.execPath,[path.join(__dirname,version===11?'legacy-admin.cjs':'admin.cjs'),...args],{cwd:dir,encoding:'utf8',env:{...process.env,NT_CFG:dir+'/'}})
const invite=()=>{const code=admin('invite').trim().split('\n').pop();assert(/^\d{10}$/.test(code));return code}
const nonce=()=>crypto.randomBytes(16).toString('hex')
const delay=t=>new Promise(r=>setTimeout(r,t))
;(async()=>{
 try{
 fs.writeFileSync(path.join(dir,'ip'),ip)
 fs.writeFileSync(path.join(dir,'gate.sha256'),crypto.createHash('sha256').update(gate).digest('hex'))
 cp.execSync('openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=test -addext subjectAltName=IP:127.0.0.1 -keyout key -out cert',{cwd:dir,stdio:'ignore'})
 await launch(true)
 const x={name:'小猫',pass:'NearTalkTest9',age:23,face:'🌸',gender:'♀',agree:true}
 const a=(await call(zero,'register',{...x,invite:invite()})).session
 const b=(await call(zero,'register',{...x,name:'小鱼',invite:invite(),visible:false})).session
 await call(a,'send',{target:2,text:'旧消息'})
 await stop()
 version=12;fs.writeFileSync(path.join(dir,'image-review-mode'),'manual');await launch()
 const payload=fs.existsSync(path.join(__dirname,'../app/assets/release-test.apk'))?fs.readFileSync(path.join(__dirname,'../app/assets/release-test.apk')):Buffer.from('release transport fixture')
 const digest=crypto.createHash('sha256').update(payload).digest('hex')
 const plan={code:20,name:'0.9.8',size:payload.length,sha256:digest,notes:'Test'}
 fs.writeFileSync(path.join(dir,'release-plan.json'),JSON.stringify(plan))
 const pub='0123456789',permit={sha256:digest,digest:crypto.createHash('sha256').update('release:'+pub).digest('hex'),expires:Date.now()+60000}
 fs.writeFileSync(path.join(dir,'release-permit.json'),JSON.stringify(permit))
 assert.deepEqual(await call(a,'release'),{available:false})
 await call(zero,'release',{},401)
 const headers={'Content-Type':'application/vnd.android.package-archive','X-NearTalk-Publish-Code':pub}
 await raw(zero,'/release/upload','POST',headers,payload,401)
 await raw(a,'/release/upload','POST',{...headers,'X-NearTalk-Publish-Code':'9876543210'},payload,403)
 const changed=Buffer.from(payload);changed[0]^=1
 await raw(a,'/release/upload','POST',headers,changed,400)
 assert.deepEqual(await call(a,'release'),{available:false})
 await raw(a,'/release/upload','POST',headers,payload)
 assert.deepEqual(await call(b,'release'),{available:true,...plan})
 await raw(zero,'/release/apk','GET',{'X-NearTalk-Release-SHA':digest},null,401)
 await raw(b,'/release/apk','GET',{'X-NearTalk-Release-SHA':'0'.repeat(64)},null,409)
 assert.deepEqual(await raw(b,'/release/apk','GET',{'X-NearTalk-Release-SHA':digest}),payload)
 fs.writeFileSync(path.join(dir,'release-permit.json'),JSON.stringify({...permit,expires:0}))
 await raw(a,'/release/upload','POST',headers,payload,403)

 await call(a,'sync',{},403,{key:null})
 await call(a,'sync',{version:11},426)
 let d=await call(a,'sync',{target:2},200,{source:'127.0.0.2'})
 assert.equal(d.messages[0].body,'旧消息');assert.equal(d.messages[0].kind,'text');assert.equal(d.peerRead,0)
 const id=nonce(),text={target:2,kind:'text',clientId:id,text:'新消息'}
 const sent=await call(a,'send',text)
 assert.equal(sent.ack.clientId,id)
 const mid=sent.ack.id
 assert.equal((await call(a,'send',text)).ack.id,mid) // duplicate retry after lost response
 await call(a,'send',{...text,text:'不同内容'},409)
 assert.equal((await call(a,'sync',{target:2})).messages.filter(m=>m.body==='新消息').length,1)
 d=await call(b,'sync',{target:1})
 assert.equal(d.peers.find(p=>p.id===1).unread,2)
 // Background polling returns only the notification count and newest unread conversation.
 await call(b,'pause')
 const snapshot=()=>{const db=new DatabaseSync(path.join(dir,'nt9.db'));const rows=db.prepare('SELECT * FROM usage_day WHERE uid=2').all();db.close();return rows}
 const quotaBefore=snapshot()
 const notify=await call(b,'inbox',{target:1,read:1,readThrough:mid})
 assert.deepEqual(notify,{notificationSupport:true,unread:2,latest:mid,peer:1})
 await delay(600);assert.deepEqual(await call(b,'inbox'),notify)
 assert.deepEqual(snapshot(),quotaBefore)
 assert.equal((await call(a,'sync')).peers.find(p=>p.id===2).online,false)
 await call(zero,'inbox',{},401)
 await call(b,'inbox',{},403,{key:null})

 assert.equal((await call(a,'sync',{target:2})).peerRead,0)
 // Merely syncing doesn't acknowledge a message; explicit displayed id does.
 await call(b,'sync',{target:1,read:1,readThrough:mid})
 assert.equal((await call(a,'sync',{target:2})).peerRead,mid)
 assert.equal((await call(b,'sync')).peers.find(p=>p.id===1).unread,0)
 assert.deepEqual(await call(b,'inbox'),{notificationSupport:true,unread:0,latest:0,peer:0})
 const c=(await call(zero,'register',{...x,name:'第三位',invite:invite()},200,{source:'127.0.0.3'})).session
 const pic=fs.readFileSync(path.join(__dirname,'fixture.jpg')).toString('base64')
 const payloadPost={clientId:nonce(),text:'今天的分享',jpeg:pic}
 // Normalized text checks on all public and conversation inputs. Reports remain usable.
 await call(a,'post',{clientId:nonce(),text:'刷 单 返 利'},451)
 await call(a,'send',{target:2,kind:'text',clientId:nonce(),text:'刷​单返利'},451)
 await call(a,'profile',{visible:true,bio:'出售银行卡',face:'🌸'},451)
 await call(zero,'register',{...x,name:'出售银行卡',invite:invite()},451,{source:'127.0.0.6'})
 assert(JSON.parse(admin('review-events')).length>=4)
 // Old clients cannot bypass image review.
 await call(a,'post',{...payloadPost,reviewAware:false},426)
 const pendingPost=(await call(a,'post',payloadPost)).review
 assert.equal(pendingPost.status,'pending')
 assert.equal((await call(a,'post',payloadPost)).review.id,pendingPost.id)
 await call(a,'post',{...payloadPost,text:'冲突'},409)
 assert(!(await call(b,'feed',{target:0})).items.length)
 assert(!(await call(b,'reviewList')).reviews.length)
 await call(b,'reviewCancel',{reviewId:pendingPost.id},404)
 const exported=admin('review-export',String(pendingPost.id)).trim()
 assert.equal(fs.readFileSync(exported).toString('base64'),pic)
 assert.equal(fs.statSync(exported).mode&0o777,0o600)
 const result=JSON.parse(admin('review-approve',String(pendingPost.id)))
 assert.equal(result.status,'approved');assert(!fs.existsSync(exported))
 const p=(await call(a,'post',payloadPost)).post
 assert.equal(p.id,result.resultId)
 assert.equal((await call(a,'post',payloadPost)).post.id,p.id)
 await call(a,'post',{...payloadPost,text:'冲突'},409)
 assert.equal((await call(b,'feed',{target:0})).items[0].body,'今天的分享')
 assert.equal((await call(b,'postImage',{postId:p.id})).jpeg,pic)
 assert.equal((await call(b,'feed',{filter:'following',target:0})).items.length,0)
 assert((await call(b,'follow',{target:1,on:true})).profile.follows)
 assert((await call(a,'follow',{target:2,on:true})).profile.followsMe)
 assert.equal((await call(b,'feed',{filter:'following',target:0})).items.length,1)
 assert.equal((await call(b,'like',{postId:p.id,on:true})).post.likes,1)
 assert.equal((await call(b,'like',{postId:p.id,on:true})).post.likes,1)
 const commentPayload={postId:p.id,clientId:nonce(),text:'真不错'}
 await call(b,'comment',{...commentPayload,text:'刷单返利'},451)
 let co=await call(b,'comment',commentPayload)
 assert.equal(co.comments.length,1)
 assert.equal((await call(b,'comment',commentPayload)).comments.length,1)
 await call(b,'comment',{...commentPayload,text:'different'},409)
 await call(a,'deleteComment',{commentId:co.comments[0].id},403)
 await call(b,'deletePost',{postId:p.id},403)
 await call(b,'reportContent',{kind:'post',contentId:p.id,reason:'不当内容',note:'测试'})
 assert.equal(JSON.parse(admin('content-reports')).length,1)
 const p2=(await call(c,'post',{clientId:nonce(),text:'待审核'})).post
 admin('hide-post',String(p2.id))
 assert(!(await call(a,'feed',{target:0})).items.some(r=>r.id===p2.id))

 await delay(430)
 const image={target:2,kind:'image',clientId:nonce(),jpeg:pic}
 await call(a,'send',{...image,reviewAware:false},426)
 const pendingChat=(await call(a,'send',image)).review
 assert.equal(pendingChat.status,'pending')
 assert.equal((await call(a,'send',image)).review.id,pendingChat.id)
 assert.equal((await call(b,'inbox')).unread,0)
 assert(!(await call(b,'sync',{target:1})).messages.some(m=>m.kind==='image'))
 await call(a,'send',{...image,kind:'text',text:'重用编号'},409)
 admin('review-approve',String(pendingChat.id))
 assert.equal((await call(b,'inbox')).unread,1)
 const uploaded=await call(a,'send',image)
 const imageId=uploaded.ack.id
 assert.equal(uploaded.messages.at(-1).kind,'image')
 assert.equal(uploaded.messages.at(-1).body,'[图片]')
 assert.equal(uploaded.messages.at(-1).jpeg,undefined)
 assert.equal((await call(a,'send',image)).ack.id,imageId)
 await call(a,'send',{...image,clientId:nonce(),jpeg:'invalid'},400)
 await call(a,'send',{...image,clientId:nonce(),jpeg:'A'.repeat(175000)},400)
 assert.equal((await call(b,'image',{target:1,messageId:imageId})).jpeg,pic)
 await call(c,'image',{target:1,messageId:imageId},404)
 await call(c,'image',{target:2,messageId:imageId},404)
 await call(c,'sync',{target:1,read:1,readThrough:imageId})
 assert.equal((await call(a,'sync',{target:2})).peerRead,mid)
 await call(a,'block',{target:2})
 assert(!(await call(b,'feed',{target:0})).items.some(r=>r.id===p.id))
 await call(b,'postImage',{postId:p.id},404)
 await call(b,'comments',{postId:p.id},404)
 await call(b,'profileView',{target:1},403)
 assert.equal((await call(b,'inbox')).unread,0)
 await call(b,'image',{target:1,messageId:imageId},403)
 await call(b,'send',{target:1,kind:'text',text:'禁用',clientId:nonce()},403)
 await call(a,'unblock',{target:2})
 assert(!(await call(b,'profileView',{target:1})).profile.follows)
 await call(a,'deletePost',{postId:p.id})
 await call(b,'postImage',{postId:p.id},404)
 // Seed historical records through the database to exercise pagination without waiting for 80 throttled sends.
 let db=new DatabaseSync(path.join(dir,'nt9.db')),insert=db.prepare("INSERT INTO direct(sender,recipient,body,ts,kind) VALUES(1,2,?,?,'text')")
 db.exec('BEGIN')
 for(let n=0;n<85;n++)insert.run('历史测试 '+n,Date.now()+n)
 db.exec('COMMIT');db.close()
 d=await call(b,'sync',{target:1})
 assert.equal(d.messages.length,40);assert(d.hasMore)
 const before=d.messages[0].id
 const earlier=await call(b,'history',{target:1,before})
 assert.equal(earlier.messages.length,40);assert(earlier.hasMore)
 const oldest=await call(b,'history',{target:1,before:earlier.messages[0].id})
 assert.equal(oldest.messages.length,8);assert(!oldest.hasMore)
 assert(oldest.messages.some(m=>m.id===imageId))
 assert(earlier.messages.every(m=>m.id<before))
 await call(a,'loc',{cell:[3600,11700],shareArea:true})
 await call(b,'loc',{cell:[3601,11700],shareArea:true})
 assert.deepEqual((await call(a,'sync',{areas:true})).peers.find(p=>p.id===2).area,[36.01,117])
 const avatar={visible:true,bio:'测试',face:'🌸',photo:pic,reviewNonce:nonce()}
 await call(a,'profile',{...avatar,reviewAware:false},426)
 const av=(await call(a,'profile',avatar)).review
 assert.equal(av.status,'pending')
 assert(!(await call(b,'sync')).peers.find(p=>p.id===1).jpeg)
 admin('review-approve',String(av.id))
 assert((await call(b,'sync')).peers.find(p=>p.id===1).jpeg)
 // Cancel, deny exact duplicate of explicitly rejected JPEG, and enforce block when approving.
 const rawPic=Buffer.from(pic,'base64'),variant=n=>Buffer.concat([rawPic.subarray(0,2),Buffer.from([255,254,0,3,n]),rawPic.subarray(2)]).toString('base64')
 const den=(await call(c,'post',{clientId:nonce(),text:'正常文字',jpeg:variant(1)})).review
 assert.equal(JSON.parse(admin('review-reject',String(den.id))).status,'rejected')
 await call(a,'post',{clientId:nonce(),text:'再次提交',jpeg:variant(1)},451)
 const cancelled=(await call(c,'post',{clientId:nonce(),text:'撤回测试',jpeg:variant(2)})).review
 await call(c,'reviewCancel',{reviewId:cancelled.id})
 assert((await call(c,'reviewList')).reviews.some(x=>x.id===cancelled.id&&x.status==='cancelled'))
 await delay(430)
 const blockedImage=(await call(c,'send',{target:2,kind:'image',clientId:nonce(),jpeg:variant(3)})).review
 await call(b,'block',{target:3})
 assert.equal(JSON.parse(admin('review-approve',String(blockedImage.id))).status,'cancelled')
 await call(b,'unblock',{target:3})
 // New avatar submission becomes invalid when the user removes the avatar.
 const toCancel=(await call(a,'profile',{...avatar,photo:variant(4),reviewNonce:nonce()})).review
 await call(a,'profile',{visible:true,bio:'测试',face:'🌸',photo:''})
 assert((await call(a,'reviewList')).reviews.some(r=>r.id===toCancel.id&&r.status==='cancelled'))
 // Custom server-controlled vocabulary.
 fs.writeFileSync(path.join(dir,'review-words.json'),JSON.stringify({'测试规则':['特殊审核测试']}))
 await call(a,'post',{clientId:nonce(),text:'特殊审核测试'},451)
 fs.unlinkSync(path.join(dir,'review-words.json'))
 await call(c,'report',{target:1,reason:'骚扰',note:'测试'})
 assert.equal(JSON.parse(admin('reports'))[0].reason,'骚扰')
 const day=new Date(Date.now()+8*3600000).toISOString().slice(0,10)
 db=new DatabaseSync(path.join(dir,'nt9.db'))
 db.prepare('INSERT INTO usage_day VALUES(?,?,?) ON CONFLICT(uid,day) DO UPDATE SET ms=excluded.ms').run(1,day,3600000);db.close()
 await call(a,'send',{target:2,kind:'text',clientId:nonce(),text:'额度不足'},402)
 // Acknowledge an already committed message without charging again.
 assert.equal((await call(a,'send',text)).ack.id,mid)
 admin('grant','1','30')
 assert((await call(a,'sync')).quota.vip)
 await stop()
 // With image review disabled, the text filter remains active; ordinary media is immediate.
 fs.unlinkSync(path.join(dir,'image-review-mode'))
 await launch()
 assert.equal((await call(a,'sync')).imageReview,'off')
 await call(a,'send',{target:2,kind:'text',clientId:nonce(),text:'刷 单 返 利'},451)
 await call(a,'profile',{visible:true,bio:'出售银行卡',face:'🌸'},451)
 await call(a,'post',{clientId:nonce(),text:'刷單\n返利',jpeg:pic},451)
 const directPost=(await call(a,'post',{clientId:nonce(),text:'正常动态图片',jpeg:pic,reviewAware:false})).post
 assert(directPost?.id);assert.equal((await call(b,'postImage',{postId:directPost.id})).jpeg,pic)
 const directImage=(await call(a,'send',{target:2,kind:'image',clientId:nonce(),jpeg:pic,reviewAware:false})).ack
 assert(directImage?.id);assert.equal((await call(b,'image',{target:1,messageId:directImage.id})).jpeg,pic)
 assert((await call(b,'inbox')).latest>=directImage.id)
 await call(b,'recall',{target:1,messageId:directImage.id},404)
 await call(a,'recall',{target:2,messageId:directImage.id})
 const recalled=(await call(b,'sync',{target:1})).messages.find(m=>m.id===directImage.id)
 assert(recalled.recalled&&recalled.kind==='text'&&recalled.body==='[消息已撤回]')
 await call(b,'image',{target:1,messageId:directImage.id},404)
 await call(a,'recall',{target:2,messageId:directImage.id})
 assert(JSON.parse(admin('stats')).users>=2)
 assert(Array.isArray(JSON.parse(admin('audit'))))
 await delay(450)
 const audio=fs.readFileSync(path.join(__dirname,'fixture.m4a')).toString('base64')
 const voice=(await call(a,'send',{target:2,kind:'voice',clientId:nonce(),audio})).ack
 assert(voice?.id)
 assert.equal((await call(b,'voice',{target:1,messageId:voice.id})).audio,audio)
 await call(c,'voice',{target:1,messageId:voice.id},404)
 await call(a,'recall',{target:2,messageId:voice.id})
 await call(b,'voice',{target:1,messageId:voice.id},404)
 await call(a,'send',{target:2,kind:'voice',clientId:nonce(),audio:'abcd'},400)
 await call(a,'post',{clientId:nonce(),text:'shuadan返利'},451)
 await call(a,'post',{clientId:nonce(),text:'今天讨论政策新闻'},200)

 cp.execFileSync(process.execPath,[path.join(__dirname,'backup.cjs')],{cwd:dir})
 assert(fs.readdirSync(path.join(dir,'auto-backups')).some(f=>f.endsWith('.db')))

 const directAvatar=await call(a,'profile',{visible:true,bio:'正常简介',face:'🌸',photo:pic,reviewAware:false})
 assert(directAvatar.me.jpeg)
 assert((await call(b,'sync')).peers.find(p=>p.id===1).jpeg)
 assert.equal((await call(a,'reviewList')).imageReview,'off')
 await call(a,'post',{clientId:nonce(),text:'已拒绝图片不能重传',jpeg:variant(1)},451)
 assert.equal((await call(b,'image',{target:1,messageId:imageId},200,{source:'127.0.0.5'})).jpeg,pic)
 assert((await call(a,'sync')).quota.vip)
 // Per-viewer deletion: ownership, pagination, media access, unread count, and durable clear watermark.
 await delay(450)
 const toDelete=(await call(a,'send',{target:2,kind:'text',clientId:nonce(),text:'删除功能测试'})).ack.id
 const beforeDelete=await call(b,'sync',{target:1})
 assert(beforeDelete.deleteSupport);assert(beforeDelete.messages.some(m=>m.id===toDelete))
 const unreadBefore=(await call(b,'inbox')).unread
 await call(c,'deleteMessage',{target:1,messageId:toDelete},404)
 await call(b,'deleteMessage',{target:1,messageId:toDelete,read:null,readThrough:0})
 const deleted=await call(b,'sync',{target:1})
 assert(!deleted.messages.some(m=>m.id===toDelete));assert(deleted.chatRevision>beforeDelete.chatRevision)
 assert.equal((await call(b,'inbox')).unread,unreadBefore-1)
 assert((await call(a,'sync',{target:2})).messages.some(m=>m.id===toDelete))
 const repeat=await call(b,'deleteMessage',{target:1,messageId:toDelete})
 assert.equal(repeat.chatRevision,deleted.chatRevision)
 const oldPage=await call(b,'history',{target:1,before:toDelete+1});assert(!oldPage.messages.some(m=>m.id===toDelete))
 await call(b,'deleteMessage',{target:1,messageId:imageId})
 await call(b,'image',{target:1,messageId:imageId},404)
 assert.equal((await call(a,'image',{target:2,messageId:imageId})).jpeg,pic)
 const cutoff=(await call(b,'sync',{target:1})).peers.find(p=>p.id===1).recent.id
 const clear=await call(b,'clearChat',{target:1,throughId:cutoff})
 assert.equal(clear.messages.length,0);assert(!clear.peers.find(p=>p.id===1).recent);assert.equal(clear.peers.find(p=>p.id===1).unread,0)
 assert.equal((await call(b,'history',{target:1,before:99999999})).messages.length,0)
 assert((await call(a,'sync',{target:2})).messages.length>0)
 await stop();await launch()
 assert.equal((await call(b,'sync',{target:1})).messages.length,0)
 await delay(450)
 const afterClear=(await call(a,'send',{target:2,kind:'text',clientId:nonce(),text:'清空后的新消息'})).ack.id
 const returned=await call(b,'sync',{target:1})
 assert.deepEqual(returned.messages.map(m=>m.id),[afterClear]);assert.equal(returned.peers.find(p=>p.id===1).recent.id,afterClear)
 assert.equal((await call(b,'inbox')).unread,1)
 const retryClear=await call(b,'clearChat',{target:1,throughId:cutoff});assert.deepEqual(retryClear.messages.map(m=>m.id),[afterClear])
 console.log('PASS: per-user delete, isolation, hidden media, unread, history, persistent clear, new conversation')
 // Nickname is display-only and uses the original login as a stable personal preference key.
 const original=(await call(a,'sync',{nicknameAware:true})).me
 assert.equal(original.name,x.name);assert.equal(original.account,x.name)
 await call(zero,'nickname',{nickname:'未登录'},401)
 await call(a,'nickname',{nickname:'裸聊',nicknameAware:true},451)
 for(const bad of ['A','a'.repeat(17),'abc\u200b',''])await call(a,'nickname',{nickname:bad,nicknameAware:true},400)
 const renamed=await call(a,'nickname',{nickname:'  云端小猫  ',nicknameAware:true,target:2})
 assert.equal(renamed.me.name,'云端小猫');assert.equal(renamed.me.account,x.name)
 assert.equal(renamed.peers.find(p=>p.id===2).name,'小鱼')
 const peer=(await call(b,'sync')).peers.find(p=>p.id===1)
 assert.equal(peer.name,'云端小猫');assert.equal(peer.account,undefined)
 assert.equal((await call(a,'sync')).me.name,x.name) // old client's private location preference must not change
 assert.equal((await call(b,'profileView',{target:1})).profile.name,'云端小猫')
 assert((await call(b,'feed',{filter:'all'})).items.some(p=>p.author.id===1&&p.author.name==='云端小猫'))
 await stop();await launch()
 assert.equal((await call(a,'sync',{nicknameAware:true})).me.name,'云端小猫')
 await call(zero,'login',{name:'云端小猫',pass:x.pass},401)
 const login=await call(zero,'login',{name:x.name,pass:x.pass})
 assert.equal((await call(login.session,'sync',{nicknameAware:true})).me.name,'云端小猫')
 const pinned=await call(b,'pinChat',{target:1,pinned:true})
 assert(pinned.conversationMenuSupport&&pinned.peers.find(p=>p.id===1).pinnedAt>0)
 assert.equal((await call(login.session,'sync')).peers.find(p=>p.id===2).pinnedAt,0)
 await call(zero,'pinChat',{target:1,pinned:true},401)
 await call(b,'pinChat',{target:2,pinned:true},400)
 await call(b,'pinChat',{target:1,pinned:'yes'},400)
 await stop();await launch()
 assert((await call(b,'sync')).peers.find(p=>p.id===1).pinnedAt>0)
 assert.equal((await call(b,'pinChat',{target:1,pinned:false})).peers.find(p=>p.id===1).pinnedAt,0)
 await call(b,'pinChat',{target:1,pinned:true})
 const last=(await call(b,'sync')).peers.find(p=>p.id===1).recent.id
 const deletedConversation=await call(b,'clearChat',{target:1,throughId:last,removeConversation:true})
 assert.equal(deletedConversation.peers.find(p=>p.id===1).pinnedAt,0)
 assert(!deletedConversation.peers.find(p=>p.id===1).recent)
 assert((await call(login.session,'sync')).peers.find(p=>p.id===2).recent)
 console.log('PASS: per-user pin, authorization, persistence, unpin, delete conversation resets pin')
 console.log('PASS: nickname authorization, validation, moderation, existing profiles and posts, privacy preference compatibility, persistence, original login')
 console.log('PASS: text-only default mode, immediate images while text stays moderated, optional manual mode, text filtering, old-client image gating, isolated review queue, owner-only status/cancellation, private export, approval delivery, rejected hash, block/cancel checks; shared social feed, photos, mutual follows, idempotent posts/likes/comments, ownership, reports, moderation, block visibility; release plan, authentication, wrong/expired code, invalid APK denial, exact binary download; inbox authorization, no message content, no quota or presence mutation, no read receipt, block filtering; 0.9.4 migration, private access, dynamic IP, offline text, idempotent retries, explicit reads, JPEG upload, unauthorized media denial, block enforcement, pagination, avatar, nearby, reports, quota, VIP, restart')
 }finally{if(child&&child.exitCode===null&&!child.killed)await stop();fs.rmSync(dir,{recursive:true})}
})().catch(e=>{console.error(e);process.exitCode=1})
