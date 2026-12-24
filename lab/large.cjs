// Cache sealed bytes only. No session, private key or device data goes upstream.
const fs=require('node:fs'),crypto=require('node:crypto'),https=require('node:https')
const {pipeline}=require('node:stream/promises')
const {Transform}=require('node:stream')
const meta=require('./large.json'),raw=JSON.stringify(meta)
const path='db/ota-'+meta.digest+'.bin'
const hex=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s)
if(!hex(meta.digest)||!hex(meta.sha256)||meta.format!==2||!Number.isSafeInteger(meta.code)||
 meta.code<=require('./update.json').code||meta.abi!=='arm64-v8a'||!Number.isSafeInteger(meta.size)||
 meta.size<1||meta.size>64*1024*1024||meta.wire!==meta.size+28*Math.ceil(meta.size/524288)||
 Buffer.byteLength(raw)>2048)throw Error('Invalid v2 manifest')

async function valid(name){
 try{
  const info=await fs.promises.lstat(name)
  if(!info.isFile()||info.size!==meta.wire)return false
  const h=crypto.createHash('sha256')
  for await(const chunk of fs.createReadStream(name))h.update(chunk)
  return h.digest('hex')===meta.digest
 }catch{return false}
}
async function fetchFile(url,signal){
 const tmp=path+'.'+crypto.randomUUID()+'.tmp'
 try{
  const response=await new Promise((resolve,reject)=>{
   https.get(url,{signal,headers:{'User-Agent':'NearTalk-lab-updater','Accept':'application/vnd.github.raw+json',
    'Accept-Encoding':'identity'}},resolve).on('error',reject)
  })
  if(response.statusCode!==200){response.destroy();throw Error('Download unavailable')}
  let total=0
  const bounded=new Transform({transform(buf,enc,next){
   total+=buf.length
   if(total>meta.wire)return next(Error('Oversize update'))
   next(null,buf)
  }})
  await pipeline(response,bounded,fs.createWriteStream(tmp,{flags:'wx',mode:0o600}),{signal})
  if(!await valid(tmp))throw Error('Invalid encrypted update')
  await fs.promises.rename(tmp,path)
 }finally{await fs.promises.unlink(tmp).catch(()=>{})}
}
async function prepare(){
 if(await valid(path))return
 const revision=process.env.OTA_REVISION
 const blob=process.env.OTA_BLOB
 if(!/^[a-f0-9]{40}$/.test(revision)||!/^[a-f0-9]{40}$/.test(blob))throw Error('Missing sealed file')
 const repo='jxry20261002-cpu/neartalk-demo'
 const sources=['https://api.github.com/repos/'+repo+'/git/blobs/'+blob,
  'https://raw.githubusercontent.com/'+repo+'/'+revision+'/lab/large.bin']
 const controller=new AbortController()
 const timer=setTimeout(()=>controller.abort(),150000)
 try{
  await Promise.any(sources.map(url=>fetchFile(url,controller.signal)))
 }finally{clearTimeout(timer);controller.abort()}
}
function serve(req,res,db){
 if(req.method!=='GET')return false
 if(req.url==='/lab/v2/version'){
  res.setHeader('Content-Length',Buffer.byteLength(raw))
  res.end(raw);return true
 }
 if(req.url!=='/lab/v2/update/'+meta.sha256)return false
 const auth=req.headers.authorization||''
 const deny=status=>{res.writeHead(status);res.end('{}');return true}
 if(!/^Bearer [a-f0-9]{64}$/.test(auth)||
   !db.prepare('SELECT 1 FROM users WHERE session=? AND expires>?').get(
     crypto.createHash('sha256').update(auth.slice(7)).digest('hex'),Date.now()))return deny(401)
 let offset=0
 if(req.headers.range!==undefined){
  const match=/^bytes=(\d{1,9})-$/.exec(req.headers.range)
  if(!match||(offset=Number(match[1]))>=meta.wire||offset%524316!==0){
   res.setHeader('Content-Range','bytes */'+meta.wire);return deny(416)
  }
  res.statusCode=206;res.setHeader('Content-Range','bytes '+offset+'-'+(meta.wire-1)+'/'+meta.wire)
 }
 res.setHeader('Content-Type','application/octet-stream')
 res.setHeader('Content-Length',meta.wire-offset)
 res.setHeader('Accept-Ranges','bytes')
 pipeline(fs.createReadStream(path,{start:offset,end:meta.wire-1}),res).catch(()=>res.destroy())
 return true
}
module.exports={prepare,serve,valid}
