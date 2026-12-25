'use strict'
const fs=require('node:fs/promises'),path=require('node:path')
const {check,token,hash,schema}=require('./db.cjs')
async function store(){
 const dir=process.env.NT_MEDIA
 let oss
  check(dir&&path.isAbsolute(dir),503)
  await fs.mkdir(dir,{recursive:true,mode:0o700})
 const object=k=>schema+'/'+k
 async function save(db,slot,ref,data){
  const key=token()
  if(oss)await oss.put(object(key),data,{headers:{'x-oss-object-acl':'private','x-oss-forbid-overwrite':'true'}})
  else await fs.writeFile(path.join(dir,key),data,{flag:'wx',mode:0o600,flush:true})
  await db.query('INSERT INTO nt_files VALUES($1,$2,$3,$4,$5)',slot,ref,key,hash(data),data.length)
 }
 async function read(db,slot,ref){
  const row=await db.one('SELECT * FROM nt_files WHERE slot=$1 AND ref=$2',slot,ref)
  if(!row){
   const sql={image:'SELECT jpeg data FROM direct_media WHERE message_id=$1',voice:'SELECT audio data FROM direct_voice WHERE message_id=$1',post:'SELECT jpeg data FROM social_media WHERE post=$1'}
   const legacy=await db.one(sql[slot],ref)
   check(legacy?.data,404)
   return legacy.data
  }
  check(/^[a-f0-9]{64}$/.test(row.object_key),503)
  const data=oss?(await oss.get(object(row.object_key))).content:await fs.readFile(path.join(dir,row.object_key))
  check(data.length===row.bytes&&hash(data)===row.digest,503)
  return data
 }
 async function retire(db){
  const rows=await db.rows('SELECT object_key FROM nt_retired ORDER BY queued LIMIT 32 FOR UPDATE SKIP LOCKED')
  for(const {object_key:k} of rows){
   check(/^[a-f0-9]{64}$/.test(k),503)
   if(oss)await oss.delete(object(k))
   else await fs.unlink(path.join(dir,k)).catch(e=>{if(e.code!=='ENOENT')throw e})
   await db.query('DELETE FROM nt_retired WHERE object_key=$1',k)
  }
 }
 return {save,read,retire}
}
const MAX_PHOTO=128*1024, PAGE=40
function jpegBytes(value){
 if(typeof value!=='string'||value.length>Math.ceil(MAX_PHOTO/3)*4||!/^[/]9j[/][a-zA-Z0-9+/]+=*$/.test(value))return null
 const b=Buffer.from(value,'base64')
 if(b.length<100||b.length>MAX_PHOTO||b.toString('base64')!==value||b.readUInt16BE(0)!==0xffd8||b.readUInt16BE(b.length-2)!==0xffd9)return null
 // Bound decoded dimensions before storage; only ordinary baseline/progressive JPEG.
 let at=2
 while(at+4<b.length){
  if(b[at++]!==255)return null
  while(at<b.length&&b[at]===255)at++
  const mark=b[at++]
  if(mark===0xda||mark===0xd9||at+2>b.length)return null
  const len=b.readUInt16BE(at)
  if(len<2||at+len>b.length)return null
  if(mark===0xc0||mark===0xc2){
   if(len<8||b[at+2]!==8)return null
   const height=b.readUInt16BE(at+3),width=b.readUInt16BE(at+5)
   return width>=1&&height>=1&&width<=1024&&height<=1024&&width*height<=1048576?b:null
  }
  at+=len
 }
 return null
}
module.exports={store,jpegBytes}
