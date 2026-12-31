'use strict'
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
exports.seed=(db,tokens)=>{
 const core=require('../api/lab/core.cjs')(db,{sockets:new Map(),notify(){}})
 try{
  for(const id of [1,2,3,4])core.hydrate(id)
  db.exec('UPDATE members SET pw=randomblob(32) WHERE id IN (2,3)')
  const post=core.request({version:12,build:105,op:'post',clientId:require('node:crypto').randomBytes(16).toString('hex'),text:'测试动态'},tokens[0],'127.0.0.1').post
  db.prepare("INSERT INTO social_reports(author,kind,content_id,target,reason,note,ts) VALUES(4,'post',?,1,'其他','fixture',?)").run(post.id,Date.now())
  db.prepare("INSERT INTO events40 VALUES(?,1,'invite',0,0)").run(Date.now())
 }finally{core.vault.stop()}
 process.env.NT_CN_REVIEW_UID='2';process.env.NT_CN_AUDIT_UID='3'
}
exports.test=async({page,tokens,errors,db,ca})=>{
 const out=process.env.NT_VISUAL_DIR
 if(out)fs.mkdirSync(out,{recursive:true})
 for(const id of [2,3,4,1]){
  const p=await page(tokens[id-1],390)
  try{
   await p.waitForFunction(uid=>data?.me?.id===uid&&!requesting&&!pending,id)
   await p.tap('.nav [data-id="me"]')
   if(id===4){assert(!await p.isVisible('#opsLaunch'));continue}
   await p.tap('#opsLaunch')
   const panel=p.locator('#ntOps')
   await panel.locator('h1').first().waitFor()
   if(id===1){assert(await panel.locator('nav').count());continue}
   assert.equal(await panel.locator('nav,[data-act=pair],[data-act=invite]').count(),0)
   assert.equal(await panel.locator('h1').innerText(),id===2?'公开内容审核':'安全审计 · 只读')
   for(const width of [320,390,760,761,1081]){
    await p.setViewportSize({width,height:width===320?568:780})
    await p.evaluate(()=>document.fonts.ready)
    if(out&&[320,390,1081].includes(width))await p.screenshot({path:path.join(out,'staff-'+id+'-'+width+'.png')})
    assert(await panel.locator('main').evaluate(m=>m.clientWidth>Math.min(window.innerWidth*.8,700)&&m.scrollWidth<=m.clientWidth+1))
   }
   await p.setViewportSize({width:320,height:568})
   if(id===2){
    await panel.locator('[data-act=details]').tap()
    await panel.getByText('测试动态',{exact:true}).waitFor()
    assert.equal(await panel.locator('[data-act=user]').count(),0)
    if(out)await p.screenshot({path:path.join(out,'review-320.png')})
    await panel.locator('[data-act=resolve]').tap()
    await panel.locator('[data-act=confirm]').tap()
    await panel.getByText('暂无待办').waitFor()
    assert.equal(db.prepare("SELECT count(*) n FROM social_reports WHERE status='pending'").get().n,0)
   }else{
    assert.equal(await panel.locator('[data-act=details],[data-act=remove]').count(),0)
    await panel.getByText('结案',{exact:true}).waitFor()
   }
   await panel.locator('[data-act=close]').tap()
   assert(!await panel.isVisible())
  }finally{await p.close()}
 }
 const c=require('node:crypto'),pwd=c.randomBytes(16).toString('hex')+'Az1',salt=c.randomBytes(16).toString('hex')
 const name=db.prepare('SELECT login FROM members WHERE id=4').get().login
 db.prepare('UPDATE members SET pw=?,salt=? WHERE id=4').run(c.scryptSync(pwd,salt,32),salt)
 function status(data,token){
  return new Promise((ok,bad)=>{
   const r=require('node:https').request({host:'127.0.0.1',port:18445,path:'/full',method:'POST',ca,agent:false,
    headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})}},res=>{
     res.resume();res.on('end',()=>ok(res.statusCode));res.on('error',bad)
    })
   r.on('error',bad)
   r.end(JSON.stringify({version:12,build:105,...data}))
  })
 }
 for(const i of [1,2,3])assert.equal(await status({op:'operations',action:'invite',admin:true},tokens[i]),403)
 assert.equal(await status({op:'login',name,pass:pwd+'x'}),401)
 assert.equal(await status({op:'login',name,pass:pwd}),200)
 const events=db.prepare("SELECT * FROM events40 WHERE op IN ('loginOK','loginDenied','scopeDenied') ORDER BY rowid").all()
 assert.equal(events.filter(e=>e.op==='scopeDenied').length,3)
 assert.equal(events.at(-2).op,'loginDenied');assert.equal(events.at(-2).actor,0)
 assert.equal(events.at(-1).op,'loginOK');assert.equal(events.at(-1).actor,4)
 assert(!JSON.stringify(events).includes(pwd))
 console.log('PASS server-side role enforcement, denial and successful login event attribution')
 assert.deepEqual(errors,[])
 console.log('PASS scoped operations via HTTPS + WebView bridge, review/resolve, read-only audit, regular and owner, five viewport widths')
}
