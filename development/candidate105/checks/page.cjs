'use strict'
const ws=require('ws'),https=require('node:https'),path=require('node:path')
module.exports=({browser,assets,ca,errors,build=105})=>{
 async function page(token,width,port=18443){
 const p=await browser.newPage({viewport:{width,height:780},isMobile:true,hasTouch:true,reducedMotion:'reduce'})
 p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
 p.setDefaultTimeout(9000)
 p.on('dialog',d=>d.accept())
 await p.route('**/*',r=>{
  const u=new URL(r.request().url())
  if(u.hostname!=='appassets.androidplatform.net'||!/^\/[a-zA-Z0-9_.-]+$/.test(u.pathname)){errors.push('unexpected external request');return r.abort()}
  return r.fulfill({path:path.join(assets,u.pathname.slice(1))})
 })
 let socket
 function listen(){
  socket=new ws('wss://127.0.0.1:'+port+'/events',{ca,headers:{Authorization:'Bearer '+token,...(build>=102?{'X-NearTalk-Region':'1'}:{'X-NearTalk-Rooms':'2'})}})
  socket.on('message',raw=>p.evaluate(e=>window.streamEvent?.(e),JSON.parse(raw)).catch(()=>{}))
  socket.on('error',()=>{})
 }
 p.on('close',()=>socket?.terminate())
 await p.exposeFunction('bridge',async(id,code,body)=>{
  const payload=JSON.parse(body)
  if(payload.op==='send'&&(!payload.box||['text','voice','jpeg','audio','body'].some(k=>k in payload)))errors.push('unexpected readable private payload')
  if(payload.op!=='report'&&payload.disclose)errors.push('unexpected disclosure')
  if(payload.areas||payload.shareArea)errors.push('unexpected grid sharing request')
  if(payload.op==='sync'&&payload.build!==build)errors.push('missing radar version')
  const [status,reply]=await new Promise((ok,no)=>{
    const req=https.request({host:'127.0.0.1',port,path:'/full',method:'POST',ca,headers:{'Content-Type':'application/json',Authorization:'Bearer '+token}},res=>{
     let s='';res.setEncoding('utf8');res.on('data',b=>s+=b);res.on('end',()=>ok([res.statusCode,JSON.parse(s)]))
    });req.on('error',no);req.end(body)
  })
  if(JSON.stringify(reply).includes('"_metadata":'))errors.push('unexpected query metadata')
  if(payload.op!=='cityJoin'&&('latCell' in payload||'lngCell' in payload))errors.push('unexpected city grid')
  if(payload.op==='send'&&status!==200)errors.push('DM returned '+status)
  if(reply.session){token=reply.session;delete reply.session;listen()}
  if(!p.isClosed())await p.evaluate(([id,b])=>ntReply(id,b,Date.now()),[id,Buffer.from(JSON.stringify(status===200?reply:status)).toString('base64')]).catch(()=>{})
 })
 await p.addInitScript(()=>{
  window.NearLink={connectPair:window.bridge};window.Lab={statusInsetPx(){return 0},pendingPeers:()=>JSON.stringify(Object.keys(sessionStorage).filter(k=>/^q[0-9]+$/.test(k)).map(k=>Number(k.slice(1)))),saveDraft(k,v){if(v)sessionStorage.setItem(k,v);else sessionStorage.removeItem(k)},loadDraft(k){return sessionStorage.getItem(k)||""},protectScreen(on){window.privateScreen=on},viewed(){},alertInfo:()=>'本地通知模拟',alertAction(){},checkUpdate(){window.checkedUpdate=true}}
  // Session storage is a test double only, restricted to synthetic browser profiles.
  window.Lab.privateSave=(u,k,v)=>{const i=u+':'+k;if(sessionStorage.getItem(i))return false;sessionStorage.setItem(i,v);return true}
  window.Lab.privateRead=(u,k)=>sessionStorage.getItem(u+':'+k)||''
  window.NativeNotice={enabled:()=>true,running:()=>true,permitted:()=>true,displayed:()=>true,takePeer:()=>-1}
 })
 await p.goto('https://appassets.androidplatform.net/index.html')
 if(token){await p.waitForSelector('#shell');listen()}
 return p
 }
 return page
}
