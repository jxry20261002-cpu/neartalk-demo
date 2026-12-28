const assert=require('node:assert/strict'),preview=require('./voice-preview.cjs')
function sample(version,ms,scale=1000){
 const buf=Buffer.alloc(60)
 buf.writeUInt32BE(60);buf.write('moov',4)
 buf.writeUInt32BE(52,8);buf.write('mvhd',12);buf[16]=version
 const pos=version?36:28
 buf.writeUInt32BE(scale,pos)
 if(version)buf.writeBigUInt64BE(BigInt(ms),pos+4)
 else buf.writeUInt32BE(ms,pos+4)
 return buf
}
for(const v of [0,1]){
 assert.equal(preview(sample(v,11100)),'[语音] 12″')
 assert.equal(preview(sample(v,30040)),'[语音] 30″')
 for(const buf of [sample(v,12000,0),sample(v,0),sample(v,32000),sample(v,1).subarray(0,29),sample(2,1000),Buffer.alloc(100)])assert.equal(preview(buf),'[语音]')
}
console.log('PASS voice list duration, legacy fallback and malformed movie headers')
