'use strict'
// Read bounded movie-header metadata once at send time. No audio in list responses.
module.exports=function voicePreview(buf){
 const fallback='[语音]'
 function box(start,end,type){
  for(let p=start;p+8<=end;){
   const length=buf.readUInt32BE(p)
   if(length<8||length>end-p)return
   if(buf.toString('latin1',p+4,p+8)===type)return [p+8,p+length]
   p+=length
  }
 }
 const movie=box(0,buf.length,'moov')
 const header=movie&&box(...movie,'mvhd')
 if(!header)return fallback
 const [p,end]=header,version=buf[p]
 if(version!==0&&version!==1)return fallback
 const scaleAt=p+(version?20:12)
 if(scaleAt+(version?12:8)>end)return fallback
 const scale=buf.readUInt32BE(scaleAt)
 const ticks=version?Number(buf.readBigUInt64BE(scaleAt+4)):buf.readUInt32BE(scaleAt+4)
 const duration=ticks/scale
 if(!Number.isFinite(duration)||duration<=0||duration>31)return fallback
 return fallback+' '+Math.min(30,Math.ceil(duration))+'″'
}
