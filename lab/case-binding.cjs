'use strict'
module.exports=function binding(){
 const fs=require('node:fs'),c=require('node:crypto')
 const p=process.env.NT104_CASE_FILE,stat=fs.lstatSync(p)
 if(!stat.isFile()||stat.nlink!==1||stat.uid!==process.getuid()||(stat.mode&0o077)||stat.size!==32)throw Error('Unsafe case file')
 const key=fs.readFileSync(p)
 try{
  if(key.equals(fs.readFileSync(process.env.NT105_DB_KEY_FILE)))throw Error('Independent keys required')
  return c.createHmac('sha256',key).update('neartalk-105-case-key-binding').digest('hex')
 }finally{key.fill(0)}
}
