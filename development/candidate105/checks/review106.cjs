'use strict'
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),https=require('node:https'),crypto=require('node:crypto')
module.exports=async({page,tokens,errors,db,ca})=>{
 const send=(token,body)=>new Promise((ok,no)=>{
  const r=https.request({host:'127.0.0.1',port:18443,path:'/full',method:'POST',ca,headers:{'Content-Type':'application/json',Authorization:'Bearer '+token}},res=>{
   let text='';res.on('data',b=>text+=b);res.on('end',()=>ok([res.statusCode,JSON.parse(text)]))
  });r.on('error',no);r.end(JSON.stringify({version:12,build:105,clientRev:106,policyRev:106,reviewAware:true,...body}))
 })
 const out=process.env.NT_VISUAL_DIR
 const jpeg=fs.readFileSync(path.join(__dirname,'../lab/fixtures/sample.jpg')).toString('base64')
 const token=tokens[1]
 await send(token,{op:'sync'})
 const [code,result]=await send(token,{op:'post',clientId:crypto.randomBytes(16).toString('hex'),jpeg,text:'春天的第一场雨'})
 assert.equal(code,200);assert.equal(result.review.status,'pending')
 const id=result.review.id
 assert.equal((await send(token,{op:'operations',action:'imageAllow',id}))[0],403)
 const p=await page(tokens[0],390)
 await p.tap('.nav [data-id="me"]');await p.tap('#opsLaunch')
 await p.tap('#ntOps [data-act="tab"][data-key="4"]')
 await p.tap('#ntOps [data-act="imageView"]')
 await p.waitForSelector('#ntOps [data-act="imageAllow"]')
 for(const width of [320,390]){
  await p.setViewportSize({width,height:width===320?600:844})
  await p.waitForFunction(()=>document.querySelector('#ntOps').shadowRoot.querySelector('.modal img').naturalWidth>0)
  assert(await p.locator('#ntOps .modal').evaluate(e=>e.scrollWidth<=e.clientWidth+1))
  await p.screenshot({path:path.join(out,'image-review-'+width+'.png')})
 }
 await p.tap('#ntOps [data-act="imageAllow"]')
 await p.waitForSelector('#ntOps [data-act="imageView"]',{state:'detached'})
 assert.equal(db.prepare('SELECT count(*) n FROM social_posts').get().n,1)
 assert.equal(db.prepare("SELECT count(*) n FROM security106 WHERE operation='imageAllow' AND status IN(200,403)").get().n,2)
 await p.close()
 assert.deepEqual(errors,[])
 console.log('PASS member blocked, admin image preview and approval, audit of both results, 320/390 layouts')
}
