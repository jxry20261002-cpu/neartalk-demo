'use strict'
// Must be run only in a throwaway test.sh directory.
const https=require('node:https'),fs=require('node:fs'),assert=require('node:assert/strict'),c=require('node:crypto')
const {DatabaseSync}=require('node:sqlite')
const db=new DatabaseSync('db/devices.sqlite')
assert.equal(db.prepare('SELECT COUNT(*) n FROM users').get().n,0)
const ca=fs.readFileSync('cert.pem')
const rand=()=>c.randomBytes(16).toString('hex')
const invite=String(c.randomInt(10000000,100000000))
db.prepare('INSERT INTO invites VALUES(?,1,?)').run(c.createHash('sha256').update(invite).digest('hex'),Date.now()+60000)
function rpc(t,op,props={},expected=200,path='/full'){
 return new Promise((ok,bad)=>{
  const req=https.request({host:'127.0.0.1',port:18443,method:'POST',path,ca,headers:{Authorization:'Bearer '+t,'Content-Type':'application/json'}},res=>{
   let body='';res.setEncoding('utf8');res.on('data',b=>body+=b);res.on('end',()=>{
    if(res.statusCode!==expected)return bad(Error(op+' '+(props.command||'')+' status '+res.statusCode+' expected '+expected))
    ok(JSON.parse(body))
   })
  });req.on('error',bad);req.end(JSON.stringify({version:12,nicknameAware:true,op,...props}))
 })
}
;(async()=>{
 const a=(await rpc('','',{action:'pair',code:invite,name:'Owner'},200,'/sync')).token
 const info=await rpc(a,'sync')
 assert.equal(info.me.admin,true);assert.equal(info.me.bound,false)
 const user={name:'TestMember',age:23,gender:'',agree:true,visible:false,pass:'A2'+rand()}
 await rpc(a,'bind',user)
 const code=(await rpc(a,'manage',{command:'invite'})).code
 const b=(await rpc('','register',{...user,invite:code})).session
 assert(b&&b.length===64)
 await rpc('','register',{...user,invite:code,name:'other'},410)
 await rpc(b,'manage',{command:'vip',uid:2},403)
 await rpc(b,'bind',user,409)
 await rpc(b,'profile',{bio:'喜欢看展',visible:false,tags:['摄影','街舞'],face:'🌸'})
 await rpc(b,'nickname',{nickname:'林夏'})
 assert.deepEqual((await rpc(a,'profileView',{target:2})).profile.tags,['摄影','街舞'])
 await rpc(b,'loc',{cell:[3022,12000],shareArea:true})
 const peers=(await rpc(a,'loc',{cell:[3023,12000],areas:true,shareArea:true})).peers
 assert.equal(peers[0].range,2);assert.equal(peers[0].age,null);assert.equal(peers[0].name,'林夏')
 await rpc(b,'post',{clientId:rand(),text:'今天去看展'})
 assert.equal((await rpc(a,'feed')).items.length,1)
 await rpc(a,'like',{postId:1,on:true})
 await rpc(b,'comment',{postId:1,text:'你好',clientId:rand()})
 await rpc(a,'follow',{target:2,on:true})
 await rpc(a,'reportContent',{kind:'post',contentId:1,reason:'其他',note:'test'})
 const [report]=(await rpc(a,'manage',{command:'list'})).cases
 assert.equal(report.content,'今天去看展')
 await rpc(a,'manage',{command:'remove',uid:2,social:true,reportId:report.id})
 assert.equal((await rpc(b,'feed')).items.length,0)
 const msg=await rpc(b,'send',{clientId:rand(),target:1,text:'你好',kind:'text'})
 assert.equal((await rpc(a,'sync',{target:2})).messages.at(-1).body,'你好')
 await rpc(b,'recall',{target:1,messageId:msg.ack.id})
 assert((await rpc(a,'sync',{target:2})).messages.at(-1).recalled)
 const room=await rpc(a,'room',{command:'send',text:'欢迎到来'})
 const seq=room.messages.at(-1).seq
 assert.equal((await rpc(b,'sync')).roomUnread,1)
 await rpc(b,'room',{command:'report',seq,readSeq:seq})
 assert.equal((await rpc(b,'sync')).roomUnread,0)
 assert.equal((await rpc(a,'manage',{command:'list'})).reports.length,1)
 await rpc(a,'manage',{command:'hide',seq,uid:1})
 await rpc(a,'manage',{command:'mute',uid:2})
 await rpc(b,'room',{command:'send',text:'hello'},403)
 await rpc(a,'manage',{command:'unmute',uid:2})
 await rpc(a,'manage',{command:'suspend',uid:2})
 await rpc(b,'sync',{},423)
 await rpc(a,'manage',{command:'resume',uid:2})
 await rpc(b,'room',{command:'send',text:'刷单返利'},451)
 await rpc(a,'block',{target:2})
 assert.equal((await rpc(b,'room')).messages.length,0)
 await rpc(b,'send',{clientId:rand(),target:1,text:'hi',kind:'text'},403)
 await rpc(a,'unblock',{target:2})
 db.prepare("INSERT OR REPLACE INTO usage_day VALUES(2,?,3600000)").run(info.quota.day)
 await rpc(b,'send',{target:1,clientId:rand(),kind:'text',text:'hi'},402)
 await rpc(b,'room',{command:'send',text:'hi'},402)
 await rpc(a,'manage',{command:'vip',uid:2})
 assert.equal((await rpc(b,'sync')).quota.vip,true)
 await new Promise(r=>setTimeout(r,430))
 await rpc(b,'room',{command:'send',text:'会员群聊'})
 await new Promise(r=>setTimeout(r,430))
 await rpc(b,'send',{target:1,clientId:rand(),kind:'text',text:'会员私聊'})
 for(const [kind,prop,file] of [['image','jpeg','fixture.jpg'],['voice','audio','fixture.m4a']]){
  await new Promise(r=>setTimeout(r,450))
  const value=fs.readFileSync(file).toString('base64')
  const sent=await rpc(b,'send',{target:1,clientId:rand(),kind,[prop]:value})
  assert.equal((await rpc(a,kind,{target:2,messageId:sent.ack.id}))[prop],value)
 }
 await rpc(b,'logout')
 await rpc(b,'sync',{},401)
 const again=(await rpc('','login',user)).session
 assert.equal((await rpc(again,'sync')).me.id,2)
 assert.equal((await rpc(again,'room')).messages.at(-1).text,'会员群聊')
 console.log('PASS full lab accounts, nearby, social, direct, recall, room, moderation, blocks, shared quota, membership and re-login')
 db.close()
})().catch(e=>{console.error(e);process.exitCode=1})
