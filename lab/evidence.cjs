'use strict'
// Separate moderator evidence encryption key. No device secrets here.
const fs=require('node:fs'),c=require('node:crypto')
function key(){
 const path=process.env.NT104_CASE_FILE
 if(!path||!fs.statSync(path).isFile()||(fs.statSync(path).mode&0o077))throw Error('Missing private case key')
 const raw=fs.readFileSync(path)
 if(raw.length!==32)throw Error('Invalid case key')
 return raw
}
const context=(caseId,mid,kind)=>Buffer.from(JSON.stringify(['case104',caseId,mid,kind]))
exports.protect=(caseId,d)=>{
 const iv=c.randomBytes(12),a=c.createCipheriv('aes-256-gcm',key(),iv)
 a.setAAD(context(caseId,d.id,d.kind))
 const body=d.kind==='text'?Buffer.from(d.body):d.media
 const packed=Buffer.concat([iv,a.update(body),a.final(),a.getAuthTag()])
 return [caseId,d.id,d.kind,'[已封存]',packed]
}
exports.open=(caseId,d)=>{
 if(!d?.kind)return d
 const raw=Buffer.from(d.media)
 const a=c.createDecipheriv('aes-256-gcm',key(),raw.subarray(0,12))
 a.setAAD(context(caseId,d.mid,d.kind));a.setAuthTag(raw.subarray(-16))
 const plain=Buffer.concat([a.update(raw.subarray(12,-16)),a.final()])
 return {...d,body:d.kind==='text'?plain.toString():d.kind==='voice'?'[语音]':'[图片]',media:d.kind==='text'?null:plain}
}
