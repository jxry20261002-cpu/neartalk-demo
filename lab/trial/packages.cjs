// One immutable set of upstream archives. Both sides verify every file before use.
'use strict'
const lock=require('./pinned.json'),c=require('node:crypto')
const entries=Object.entries(lock)
const total=entries.reduce((n,entry)=>n+entry[1][2],0)
function split(buf){
 if(buf.length!==total)throw Error('length')
 const verified=new Map()
 let offset=0
 for(const [name,[url,sum,len]] of entries){
  const chunk=buf.subarray(offset,offset+len)
  offset+=len
  const actual=name==='redislite'?c.hash('sha256',chunk):'sha512-'+c.hash('sha512',chunk,'base64')
  if(sum!==actual)throw Error('checksum')
  verified.set(name,chunk)
 }
 return verified
}
async function download(){
 const chunks=[]
 for(const [name,[url,sum,len]] of entries){
  if(new URL(url).origin!=='https://'+(name==='redislite'?'files.pythonhosted.org':'registry.npmjs.org'))throw Error('origin')
  const res=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(65000)})
  if(!res.ok)throw Error('upstream')
  const b=Buffer.from(await res.arrayBuffer())
  if(b.length!==len)throw Error('size')
  chunks.push(b)
 }
 const buf=Buffer.concat(chunks)
 split(buf)
 return buf
}
module.exports={split,total,download}
