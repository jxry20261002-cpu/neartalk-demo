'use strict'
const fs=require('fs'),vm=require('vm'),assert=require('assert/strict')
const html=fs.readFileSync(__dirname+'/app/assets/index.html','utf8'),code=fs.readFileSync(__dirname+'/app/assets/nine.js','utf8'),social=fs.readFileSync(__dirname+'/app/assets/posts.js','utf8')
class El {
 constructor(id=''){this.id=id;this.scrollHeight=300;this.clientHeight=300;this.scrollTop=0;this.children=[];this.hidden=false;this.value='';this.dataset={};this.styles={};this.style={setProperty:(k,v)=>this.styles[k]=v};this.classes=new Set();this.classList={toggle:(s,b)=>b?this.classes.add(s):this.classes.delete(s),contains:s=>this.classes.has(s),add:s=>this.classes.add(s),remove:s=>this.classes.delete(s)}}
 set textContent(v){this.text=String(v);this.children=[]}
 get textContent(){return (this.text||'')+this.children.map(c=>c.textContent||'').join('')}
 append(...els){this.children.push(...els)}
 add(x){this.append(x)}
 replaceChildren(...els){this.children=els;this.text=''}
 get childElementCount(){return this.children.length}
 get firstElementChild(){return this.children[0]}
 querySelector(tag){return this.children.find(c=>c.id===tag)}
 focus(){}
 setAttribute(){}
 removeAttribute(k){delete this[k]}
}
const ids=new Map()
for(const [,id] of html.matchAll(/\sid="([^"]+)"/g)){assert(!ids.has(id),'duplicate HTML ID '+id);ids.set(id,new El(id))}
for(const [,id] of code.matchAll(/\$\('([^']+)'\)/g))assert(ids.has(id),'missing HTML ID '+id)
const pages=['near','discover','messages','me'].map(id=>ids.get(id));pages[0].classes.add('active')
const nav=pages.map(p=>{const e=new El();e.dataset.id=p.id;return e})
assert.equal((html.match(/class="quotaMeter"/g)||[]).length,1);assert(!html.split('<section class="page" id="me">')[0].includes('class="quotaMeter"'));const meters=[new El()];meters.forEach(m=>m.append(new El('strong'),new El('time'),new El('small')))
const doc={hidden:false,getElementById:id=>ids.get(id),createElement:()=>new El(),querySelectorAll:s=>s==='.page'?pages:s==='.nav button'?nav:s==='.quotaMeter'?meters:[],querySelector:()=>null}
const state={version:12,reviewSupport:true,socialSupport:true,notificationSupport:true,radius:20,areaSupport:true,photoSupport:true,me:{id:1,name:'Alice',age:20,face:'🌸',gender:'♀',visible:true,bio:'test'},peers:[{id:2,name:'Bob',gender:'♂',face:'🧢',age:25,online:true,unread:0},{id:3,name:'Charlie',gender:'',face:'🐱',online:false,unread:0}],ownedBlocks:[],selected:null,messages:[],latestIncoming:0,quota:{left:3600,vip:false,until:0}}
const messages={2:[],3:[]},revisions={2:0,3:0};let rings=0,operations=[],registered=false,failNext=false,peerRead=0,nextId=1
const jpeg=fs.readFileSync(__dirname+'/server/fixture.jpg').toString('base64')
let posts=[],comments=[],follow=false,reviews=[]
const sendMock=(id,value)=>queueMicrotask(()=>ctx.ntReply(id,Buffer.from(JSON.stringify(value)).toString('base64')))
let noticeOn=false,notifyPeer=0,noticeWatermark=0,notified=0
let updateChecks=[],published=[]
const voiceCalls=[];const voiceFixture=fs.readFileSync(__dirname+'/server/fixture.m4a').toString('base64')
const ctx={NativeVoice:{start:id=>voiceCalls.push(['start',id]),stop:id=>voiceCalls.push(['stop',id]),cancel:id=>voiceCalls.push(['cancel',id])},NativeUpdate:{canPublish:()=>true,check:manual=>updateChecks.push(manual),publish:code=>published.push(code)},NativeNotice:{enabled:()=>noticeOn,running:()=>noticeOn,permitted:()=>true,change:v=>{noticeOn=v},displayed:v=>{noticeWatermark=Math.max(v,noticeWatermark);return v>0&&v<=notified},takePeer:()=>{const id=notifyPeer;notifyPeer=0;return id},settings:()=>{}},document:doc,foreground:true,crypto:require("crypto").webcrypto,TextDecoder,Uint8Array,atob,Option:class{constructor(t,v){this.text=t;this.value=v}},setTimeout:()=>0,clearTimeout:()=>{},setInterval:()=>0,requestAnimationFrame:()=>1,scrollTo:()=>{},localStorage:{getItem:()=>null},Geo:{allowed:()=>false},toast:()=>{},playMessageSound:()=>rings++,hide:id=>ids.get(id).classList.remove('show')}
ctx.window=ctx
ctx.NearLink={connectPair(id,code,json){const args=JSON.parse(json);operations.push(args)
 if(args.op==='register'){registered=true;queueMicrotask(()=>ctx.ntReply(id,Buffer.from('{"ok":true}').toString('base64')));return}
 if(!registered){queueMicrotask(()=>ctx.ntReply(id,Buffer.from('401').toString('base64')));return}
 if(args.op==='feed'){sendMock(id,{feed:true,items:posts.filter(p=>!args.target||p.author.id===args.target),hasMore:false});return}
 if(args.op==='profileView'||args.op==='follow'){if(args.op==='follow')follow=args.on;const p=state.peers.find(p=>p.id===args.target)||state.me;sendMock(id,{profile:{...p,follows:follow,followers:0,following:1}});return}
 if(args.op==='reviewList'){sendMock(id,{reviews});return}
 if(args.op==='reviewCancel'){reviews.find(r=>r.id===args.reviewId).status='cancelled';sendMock(id,{ok:true});return}
 if(args.op==='send'&&args.kind==='image'){const r={id:101,kind:'chat',target:args.target,status:'pending',ts:Date.now()};reviews.push(r);sendMock(id,{review:r});return}
 if(args.op==='post'){posts.unshift({id:100,author:{id:1,name:'Alice',face:'🌸'},body:args.text,ts:Date.now(),mine:true,image:false,likes:0,liked:false,comments:0});sendMock(id,{post:posts[0]});return}
 if(args.op==='like'){posts[0].likes=args.on?1:0;posts[0].liked=args.on;sendMock(id,{post:posts[0]});return}
 if(args.op==='comments'||args.op==='comment'){if(args.op==='comment'){comments.push({id:1,author:{id:1,name:'Alice',face:'🌸'},mine:true,text:args.text,ts:Date.now()});posts[0].comments=comments.length}sendMock(id,{post:posts[0],comments});return}
 if(args.op==='deletePost'){posts=[];sendMock(id,{ok:true});return}
 if(args.op==='nickname'){state.me.name=args.nickname}
 if(args.op==='pinChat'){state.peers.find(p=>p.id===args.target).pinnedAt=args.pinned?Date.now():0}
 if(args.op==='deleteMessage'){messages[args.target]=messages[args.target].filter(m=>m.id!==args.messageId);revisions[args.target]++}
 if(args.op==='clearChat'){if(args.removeConversation)state.peers.find(p=>p.id===args.target).pinnedAt=0;messages[args.target]=messages[args.target].filter(m=>m.id>args.throughId);revisions[args.target]++}
 let ack
 if(args.op==='send'){
  if(failNext){failNext=false;queueMicrotask(()=>ctx.ntReply(id,Buffer.from('408').toString('base64')));return}
  const m={id:nextId++,mine:true,body:args.text,kind:args.kind,clientId:args.clientId,ts:Date.now()}
  messages[args.target].push(m);ack={id:m.id,clientId:m.clientId}
 }
 if(args.op==='image'){queueMicrotask(()=>ctx.ntReply(id,Buffer.from(JSON.stringify({messageId:args.messageId,jpeg})).toString('base64')));return}
 if(args.op==='history'){queueMicrotask(()=>ctx.ntReply(id,Buffer.from(JSON.stringify({target:args.target,history:true,hasMore:false,messages:[{id:-1,mine:false,body:'older',ts:Date.now()}]})).toString('base64')));return}
 if(args.op==='block'){const p=state.peers.find(p=>p.id===args.target);state.ownedBlocks.push({id:p.id,name:p.name});state.peers=state.peers.filter(p=>p.id!==args.target)}
 const d={...state,peers:state.peers.map(p=>({...p,chatRevision:revisions[p.id],recent:state.deleteSupport?messages[p.id]?.at(-1):p.recent})),selected:args.target,messages:messages[args.target]||[],chatRevision:revisions[args.target],peerRead,ack,hasMore:args.target===2}
 queueMicrotask(()=>ctx.ntReply(id,Buffer.from(JSON.stringify(d)).toString('base64')))
}}
vm.createContext(ctx)
vm.runInContext(code,ctx);vm.runInContext(social,ctx)
const run=s=>vm.runInContext(s,ctx),wait=()=>new Promise(r=>setImmediate(r))
;(async()=>{
 await wait()
 ids.get('mode').onclick()
 ids.get('agree').checked=true
 ids.get('account').value='Alice'
 ids.get('pass').value='NewPass1234'
 ids.get('age').value='25'
 ids.get('face').value='🌸'
 ids.get('gender').value='♀'
 ids.get('showage').checked=true
 ids.get('invite').value='0123456789'
 await ids.get('access').onsubmit({preventDefault(){}})
 const register=operations.find(x=>x.op==='register')
 assert.equal(register.invite,'0123456789');assert.equal(register.agree,true)
 assert.equal(ids.get('shell').hidden,false)
 ids.get('chatContacts').onclick();assert.equal(ids.get('conversations').childElementCount,2)
 run("go('discover')");await wait();ids.get('openPost').onclick();ids.get('postText').value='真实动态测试';await ids.get('postSubmit').onclick();assert.match(ids.get('postFeed').textContent,/真实动态测试/);
 await run('openSocialProfile(2)');assert.match(ids.get('profileBody').textContent,/Bob/);assert(ids.get('profileSheet').classList.contains('show'));await ids.get('profileActions').children[0].onclick();assert(follow);run("hide('profileSheet')");
 const post=ids.get('postFeed').children[0];await post.children.at(-1).children[0].onclick();assert.equal(posts[0].likes,1);await ids.get('postFeed').children[0].children.at(-1).children[1].onclick();ids.get('commentText').value='评论测试';await ids.get('commentForm').onsubmit({preventDefault(){}});assert.match(ids.get('commentList').textContent,/评论测试/);run("hide('commentSheet')");
 assert.deepEqual(updateChecks,[false]);ids.get('updateCheck').onclick();assert.deepEqual(updateChecks,[false,true]);ids.get('publishCode').value='0123456789';ids.get('publishRelease').onclick();assert.deepEqual(published,['0123456789'])
 ids.get('noticeToggle').onclick();run('ntNotifyStatus()')
 assert( noticeOn );assert.match(ids.get('noticeStatus').textContent,/运行中/)
 notifyPeer=2;run('ntOpenNotification()');await wait();assert.match(ids.get('peerName').textContent,/Bob/)
 run('openChat(2)');await wait()
 assert.equal(ids.get('conversation').hidden,false);assert(ids.get('shell').classList.contains('chat-screen'));assert(ids.get('send-chat').hidden);assert(!ids.get('attachImage').hidden)
 assert.match(ids.get('peerName').textContent,/Bob/)
 ids.get('msg').value='hello';ids.get('msg').oninput();assert(!ids.get('send-chat').hidden&&ids.get('attachImage').hidden);await ids.get('compose').onsubmit({preventDefault(){}})
 assert.equal(operations.at(-1).target,2);assert(ids.get('send-chat').hidden&&!ids.get('attachImage').hidden)
 assert.match(ids.get('thread').textContent,/hello.*已发送/)
 peerRead=1;await run('sync()');assert.match(ids.get('thread').textContent,/已读/)
 failNext=true;ids.get('msg').value='retry me';await ids.get('compose').onsubmit({preventDefault(){}})
 assert.match(ids.get('thread').textContent,/发送失败/)
 const failed=operations.at(-1).clientId
 await run('sendItem(2,[...chatState(2).outbox.values()][0])')
 assert.equal(operations.at(-1).clientId,failed);assert(!ids.get('thread').textContent.includes('发送失败'))
 assert.equal(messages[2].length,2)
 // Press/hold/release; cancelled and backgrounded recordings must never send.
 state.voiceSupport=true;await run('sync()')
 ids.get('voiceBtn').onclick();assert.equal(ids.get('holdVoice').hidden,false)
 const pointer=(y=200)=>({pointerId:1,clientY:y,button:0,preventDefault(){}})
 const btn=ids.get('holdVoice')
 btn.onpointerdown(pointer());const firstVoice=voiceCalls.at(-1)[1]
 ctx.ntVoiceState(firstVoice,'recording');run('hold.down-=800')
 btn.onpointermove(pointer(100));btn.onpointerup(pointer(100))
 assert.equal(voiceCalls.at(-1)[0],'cancel');ctx.ntVoiceData(firstVoice,voiceFixture);await wait()
 assert.equal(messages[2].length,2)
 btn.onpointerdown(pointer());const secondVoice=voiceCalls.at(-1)[1];ctx.ntVoiceState(secondVoice,'recording');run('hold.down-=1000')
 ctx.ntVoiceData(secondVoice,voiceFixture);await wait();assert.equal(messages[2].length,2)
 btn.onpointerup(pointer());await wait();await wait()
 assert.equal(messages[2].length,3);assert.equal(messages[2].at(-1).kind,'voice')
 assert.equal(operations.findLast(x=>x.op==='send').audio,voiceFixture)
 assert.match(ids.get('thread').textContent,/1″/)
 btn.onpointerdown(pointer());const thirdVoice=voiceCalls.at(-1)[1];ctx.ntVoiceState(thirdVoice,'recording');run('hold.down-=800')
 run('ntForeground(false)');ctx.ntVoiceData(thirdVoice,voiceFixture);await wait();assert.equal(messages[2].length,3)
 ids.get('voiceBtn').onclick();assert.equal(ids.get('msg').hidden,false)
 // Remove test speech before legacy image/history tests that use fixed IDs.
 messages[2].pop();nextId--;run('chatState(2).items.delete(3);chatImages.delete(3)')
 await run(`sendItem(2,{clientId:'testreview',kind:'image',src:'data:image/jpeg;base64,${jpeg}',state:'sending'})`)
 assert.equal(messages[2].length,2)
 await run('refreshReview()')
 assert.match(ids.get('reviewList').textContent,/等待人工审核/)
 await ids.get('reviewList').children[0].children[1].onclick();await wait()
 assert.match(ids.get('reviewList').textContent,/已撤回或失效/)
 messages[2].push({id:nextId++,mine:false,kind:'image',ts:Date.now()})
 await run('sync()');assert.match(ids.get('thread').textContent,/查看图片/)
 await run('fetchImage(2,3,true)');assert.match(ids.get('largeChatImage').src,/^data:image\/jpeg;base64,/)
 ids.get('closeImage').onclick()
 await run('loadEarlier()');assert.match(ids.get('thread').textContent,/older/)
 run('openChat(3)');await wait()
 assert(!ids.get('thread').textContent.includes('hello'))
 state.latestIncoming=3;await run('sync()');assert.equal(rings,1)
 notified=4;state.latestIncoming=4;await run('sync()');assert.equal(rings,1);assert.equal(noticeWatermark,4)
 state.quota.left=0;await run('sync()');assert(ids.get('send-chat').disabled)
 state.quota.vip=true;state.quota.until=Date.now()+86400000;await run('sync()');assert(!ids.get('send-chat').disabled)
 // New queue/draft regression after existing test assertions.
 run('openChat(3)');await wait()
 ids.get('msg').value='保留草稿';run('openChat(2)');await wait();run('openChat(3)');await wait();assert.equal(ids.get('msg').value,'保留草稿')
 run('requesting=true');ids.get('msg').value='queued during sync';await ids.get('compose').onsubmit({preventDefault(){}})
 assert.match(ids.get('thread').textContent,/等待发送/)
 run('requesting=false');await run('pumpOutbox()');assert.match(ids.get('thread').textContent,/queued during sync.*已发送/)
 // Exercise visible controls and cache invalidation against simulated server revisions.
 state.deleteSupport=true;await run('sync()')
 const messageId=messages[3].at(-1).id
 run('confirmDelete(3,'+messageId+')');ids.get('yes').onclick();await wait();await wait()
 assert(!messages[3].some(m=>m.id===messageId));assert(!ids.get('thread').textContent.includes('queued during sync'))
 run('openChat(2)');await wait();ids.get('clearChat').onclick();ids.get('yes').onclick();await wait();await wait()
 assert.equal(messages[2].length,0);assert(!ids.get('thread').textContent.includes('hello'))
 run('closeChat()');await wait();ids.get('chatAll').onclick();assert(!ids.get('manageChats').hidden)
 messages[3].push({id:nextId++,mine:false,body:'重新开聊',kind:'text',ts:Date.now()});await run('sync()');ids.get('manageChats').onclick()
 const row=ids.get('conversations').children[0];assert.equal(row.children.at(-1).textContent,'删除');row.children.at(-1).onclick();ids.get('yes').onclick();await wait();await wait()
 assert(!ids.get('conversations').textContent.includes('重新开聊'))
 run('openChat(3)');await wait();ids.get('chatContacts').onclick()
 ids.get('report').onclick();ids.get('reason').value='骚扰';ids.get('reportNote').value='test'
 await ids.get('submitReport').onclick();assert.equal(operations.at(-1).target,3);assert.equal(operations.at(-1).reason,'骚扰')
 ids.get('block').onclick();ids.get('yes').onclick();await wait()
 assert.equal(ids.get('conversation').hidden,true);assert(!ids.get('shell').classList.contains('chat-screen'))
 assert.equal(ids.get('conversations').childElementCount,1)
 assert.match(ids.get('blockList').textContent,/Charlie/)
 state.nicknameSupport=true;state.me.account='Alice';await run('sync()')
 const locationKey=run('pref()');assert(!ids.get('editNickname').hidden)
 ids.get('myProfile').onclick();await wait();await wait()
 assert.match(ids.get('profileActions').textContent,/修改昵称/)
 ids.get('profileActions').children[0].onclick();assert(ids.get('nicknameSheet').classList.contains('show'));assert.equal(ids.get('nicknameInput').value,'');assert.equal(ids.get('nicknameOld').textContent,'Alice');assert(ids.get('nicknameSave').disabled);ids.get('nicknameInput').value='清除测试';ids.get('nicknameInput').oninput();assert.equal(ids.get('nicknameCount').textContent,'4/16');ids.get('nicknameClear').onclick();assert.equal(ids.get('nicknameInput').value,'');assert(ids.get('nicknameSave').disabled)
 ids.get('nicknameInput').value='A';await ids.get('nicknameForm').onsubmit({preventDefault(){}});assert.match(ids.get('nicknameError').textContent,/2–16/)
 ids.get('nicknameInput').value='新昵称';await ids.get('nicknameForm').onsubmit({preventDefault(){}})
 assert.match(ids.get('myName').textContent,/新昵称/);assert.match(ids.get('profileBody').textContent,/新昵称/)
 assert.equal(run('pref()'),locationKey);assert(!ids.get('nicknameSheet').classList.contains('show'))
 state.conversationMenuSupport=true;await run('sync()');run("hide('profileSheet');go('messages')");await wait();ids.get('chatAll').onclick()
 if(!messages[2].length){messages[2].push({id:nextId++,mine:false,body:'置顶测试',kind:'text',ts:Date.now()});await run('sync()')}
 assert(ids.get('manageChats').hidden)
 const menuRow=ids.get('conversations').children[0];menuRow.oncontextmenu({preventDefault(){}})
 assert(ids.get('conversationMenu').classList.contains('show'));assert.equal(ids.get('pinConversation').textContent,'置顶会话')
 await ids.get('pinConversation').onclick();assert(state.peers.find(p=>p.id===2).pinnedAt>0)
 run('openConversationMenu(2)');assert.equal(ids.get('pinConversation').textContent,'取消置顶');await ids.get('pinConversation').onclick();assert.equal(state.peers.find(p=>p.id===2).pinnedAt,0)
 run('openConversationMenu(2)');ids.get('conversationDelete').onclick();ids.get('yes').onclick();await wait();assert.equal(messages[2].length,0)
 console.log('PASS: conversation menu, pin/unpin, delete')
 console.log('PASS: social feed, publication, profile, following, likes, comments, automatic update check, manual check, private publisher UI, notification switch, notification deep link, duplicate sound suppression, HTML IDs, short code registration, session render, conversation switch/send, receipts, retry nonce, image fetch, history, incoming sound call, quota & VIP, report, block UI')
})().catch(e=>{console.error(e);process.exitCode=1})
