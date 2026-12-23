'use strict'
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict'),crypto=require('node:crypto'),{DatabaseSync}=require('node:sqlite')
const dir=fs.mkdtempSync('/tmp/ntdash-'),origin='http://127.0.0.1:18719',env={...process.env,NT_CFG:dir+'/',NT_DASH_PORT:'18719',NT_BIND:'127.0.0.1',NT_PORT:'18720'}
let app,admin,cookie='',csrf=''
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const spawn=f=>cp.spawn(process.execPath,[path.join(__dirname,f)],{cwd:dir,env,stdio:'inherit'})
async function req(url,data={},status=200,extra={}){
 const r=await fetch(origin+url,{method:'POST',headers:{origin,'content-type':'application/json',cookie,'x-csrf-token':csrf,...extra},body:JSON.stringify(data)})
 assert.equal(r.status,status,url);if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];return r.json()
}
;(async()=>{try{
 fs.writeFileSync(path.join(dir,'ip'),'127.0.0.1');fs.writeFileSync(path.join(dir,'gate.sha256'),crypto.randomBytes(32).toString('hex'))
 cp.execSync('openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=test -keyout key -out cert',{cwd:dir,stdio:'ignore'})
 app=spawn('api.cjs');await wait(600);assert.equal(app.exitCode,null)
 const db=new DatabaseSync(path.join(dir,'nt9.db'))
 db.exec("INSERT INTO members(id,login,age,visible,session) VALUES(1,'测试甲',30,1,'test'),(2,'测试乙',28,1,'test2'); INSERT INTO moderation(author,target,reason,note,ts) VALUES(1,2,'骚扰','测试',1); INSERT INTO social_posts(id,author,body,ts,nonce) VALUES(1,2,'测试动态',1,'test'); INSERT INTO social_reports(author,kind,content_id,target,reason,note,ts) VALUES(1,'post',1,2,'测试','说明',1)")
 const out=cp.execFileSync(process.execPath,[path.join(__dirname,'dashboard.cjs'),'setup'],{cwd:dir,env,encoding:'utf8'}),password=out.match(/密码: (\S+)/)[1]
 admin=spawn('dashboard.cjs');await wait(400)
 assert.equal((await fetch(origin)).status,200)
 await req('/data',{},401)
 await req('/login',{user:'admin',password:'wrong'},401)
 const x=await req('/login',{user:'admin',password});csrf=x.csrf;assert(cookie.startsWith('ntadmin='))
 await req('/data',{},403,{'x-csrf-token':'wrong'})
 await req('/data',{},403,{origin:'http://bad.test'})
 const cookie1=cookie,csrf1=csrf
 cookie='';csrf='';const login2=await req('/login',{user:'admin',password});csrf=login2.csrf
 const cookie2=cookie,csrf2=csrf
 cookie=cookie1;csrf=csrf1;await req('/data')
 cookie=cookie2;csrf=csrf2;await req('/data')
 const invite=await req('/action',{action:'invite'});assert(/^\d{10}$/.test(invite.code))
 let inviteList=await req('/data');assert.equal(inviteList.invites.length,1);assert(!JSON.stringify(inviteList).includes(invite.code))
 await req('/action',{action:'revoke-invite',id:invite.slot});assert.equal((await req('/data')).invites.length,0)
 await req('/logout-others')
 cookie=cookie1;csrf=csrf1;await req('/data',{},401)
 cookie=cookie2;csrf=csrf2;await req('/data')
 
 let d=await req('/data');assert.equal(d.stats.users,2);assert.equal(d.stats.reports,2);assert(!JSON.stringify(d).includes('test2'))
 await req('/action',{action:'suspend',id:2});assert.equal(db.prepare('SELECT session FROM members WHERE id=2').get().session,null)
 await req('/action',{action:'resume',id:2});await req('/action',{action:'grant',id:2,days:30});assert(db.prepare('SELECT until_ms FROM privileges WHERE uid=2').get().until_ms>Date.now())
 await req('/action',{action:'revoke',id:2});await req('/action',{action:'resolve',id:1});await req('/action',{action:'hide-content',id:1});assert.equal(db.prepare('SELECT hidden FROM social_posts WHERE id=1').get().hidden,1)
 await req('/action',{action:'rules',mode:'add',category:'测试规则',word:'模拟新增词条'});const review=require('./review.cjs').createReview(db,dir,path.join(dir,'dashboard-words.json'));assert(review.rejectText(1,'chat','模拟新增词条'))
 await req('/action',{action:'rules',mode:'remove',category:'测试规则',word:'模拟新增词条'});assert(!review.rejectText(1,'chat','模拟新增词条'))
 await req('/action',{action:'backup'});d=await req('/data');assert.equal(d.backups.length,1);assert(d.audit.length>8)
 await req('/logout');await req('/data',{},401);db.close()
 console.log('PASS admin login/logout, CSRF, origin, privacy, suspend/resume, membership, reports, moderation hot reload, backup, audit')
 }finally{app?.kill();admin?.kill();await wait(100);fs.rmSync(dir,{recursive:true,force:true})}})().catch(e=>{console.error(e);process.exitCode=1})
