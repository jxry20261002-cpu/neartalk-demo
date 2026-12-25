'use strict'
const gzip=require('node:util').promisify(require('node:zlib').gzip)
// Only compress negotiated sync responses, never login, invitations, keys,
// file downloads, or user-supplied credentials. Preserve legacy JSON clients.
module.exports=async function reply(req,res,op,value){
 const body=JSON.stringify(value)
 if((op==='sync'||op==='loc')&&value.me&&Array.isArray(value.peers)){
  res.setHeader('Vary','Accept-Encoding')
  const accepts=String(req.headers['accept-encoding']||'').split(',')
  if(body.length>=1024&&accepts.some(v=>/^gzip(?:\s*;\s*q=(?:1(?:\.0{0,3})?|0\.(?=\d*[1-9])\d{1,3}))?$/i.test(v.trim()))){
   const zipped=await gzip(body,{level:2})
   if(zipped.length+32<Buffer.byteLength(body)){
    res.setHeader('Content-Encoding','gzip')
    return res.end(zipped)
   }
  }
 }
 return res.end(body)
}
