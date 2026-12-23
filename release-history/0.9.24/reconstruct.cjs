'use strict';
const fs=require('node:fs'), z=require('node:zlib'), c=require('node:crypto');
const [basePath,deltaPath,outPath,metaPath]=process.argv.slice(2);
const m=JSON.parse(fs.readFileSync(metaPath,'utf8'));
const hash=b=>c.createHash('sha256').update(b).digest('hex');
function check(b,msg){if(!b)throw Error(msg)}
const original=fs.readFileSync(basePath),gz=fs.readFileSync(deltaPath);
check(hash(original)===m.base,'Wrong original APK');
check(hash(gz)===m.delta,'Wrong delta');
check(Number.isSafeInteger(m.size)&&m.size>0&&m.size<=8*1024*1024,'Size');
const expanded=[original];
let expandedSize=original.length;
for(const [off,len,size] of m.sections){
 check([off,len,size].every(Number.isSafeInteger)&&off>=0&&len>0&&off+len<=original.length&&size>0&&expandedSize+size<=12*1024*1024,'Base section');
 const b=z.inflateRawSync(original.subarray(off,off+len),{maxOutputLength:size});
 check(b.length===size,'Base length');expanded.push(b);expandedSize+=size;
}
const base=Buffer.concat(expanded);
const ops=z.gunzipSync(gz,{maxOutputLength:12*1024*1024});
let pos=0,length=0;const chunks=[];
while(pos<ops.length){
 const type=ops[pos++];
 check(type===0||type===1,'Opcode');
 check(pos+(type===0?8:4)<=ops.length,'Header');
 let off=0;if(type===0){off=ops.readUInt32BE(pos);pos+=4}
 const len=ops.readUInt32BE(pos);pos+=4;
 check(len>0&&length+len<=m.size,'Output bounds');
 if(type===0){check(off+len<=base.length,'Copy bounds');chunks.push(base.subarray(off,off+len))}
 else{check(pos+len<=ops.length,'Literal bounds');chunks.push(ops.subarray(pos,pos+len));pos+=len}
 length+=len;
}
const out=Buffer.concat(chunks);
check(out.length===m.size&&hash(out)===m.target,'APK digest mismatch');
fs.writeFileSync(outPath,out,{mode:0o600,flag:'wx'});
console.log('APK verified: '+m.target);
