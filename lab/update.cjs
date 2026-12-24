// Only the sealed download is included in the test server bundle.
const {createHash}=require('node:crypto')
const sha=b=>createHash('sha256').update(b).digest('hex')
module.exports=function updates(data,db){
 const {body,...meta}=data
 const raw=JSON.stringify(meta)
 const file=Buffer.from(body||'','base64')
 if(!Number.isSafeInteger(meta.code)||meta.code<57||Buffer.byteLength(raw)>2048)throw Error('Invalid version')
 if(meta.code===57){
  if(file.length||raw!=='{"code":57}')throw Error('Invalid baseline')
 }else if(!Number.isInteger(meta.size)||meta.size<1||meta.size>524288||
    !/^[a-f0-9]{64}$/.test(meta.sha256)||file.length!==meta.wire||file.length<=28||
    file.length>524288||sha(file)!==meta.digest)throw Error('Invalid update')
 return (req,res)=>{
  if(req.method!=='GET')return false
  if(req.url==='/lab/version'){
   res.setHeader('Content-Length',Buffer.byteLength(raw))
   res.end(raw);return true
  }
  if(!file.length||req.url!=='/lab/update/'+meta.sha256)return false
  const auth=req.headers.authorization||''
  if(!auth.startsWith('Bearer ')||auth.length!==71||
    !db.prepare('SELECT 1 FROM users WHERE session=? AND expires>?').get(sha(auth.slice(7)),Date.now())){
   res.writeHead(401);res.end('{}');return true
  }
  res.setHeader('Content-Type','application/octet-stream')
  res.setHeader('Content-Length',file.length)
  res.end(file);return true
 }
}
