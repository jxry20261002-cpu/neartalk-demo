// NearTalk 104 isolated prototype. OpenPGP RFC 9580 v6 certificates.
// The app must compare the full pair code out of band before any content is parsed.
(function(root){
'use strict'
const pg=root.openpgp
const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true})
const config={v6Keys:true,aeadProtect:true,preferredAEADAlgorithm:pg.enums.aead.gcm,
 preferredCompressionAlgorithm:pg.enums.compression.uncompressed,maxDecompressedMessageSize:155000,
 allowUnauthenticatedMessages:false,allowUnauthenticatedStream:false}
const hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('')
const sha=async bytes=>hex(await crypto.subtle.digest('SHA-256',bytes))
function b64(bytes){
 let result=''
 for(let i=0;i<bytes.length;i+=16384)result+=String.fromCharCode(...bytes.subarray(i,i+16384))
 return btoa(result)
}
const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
const check=ok=>{if(!ok)throw Error('Private message verification failed')}
async function identity(uid,stored){
 check(Number.isSafeInteger(uid)&&uid>0)
 const raw=stored?bytes(stored):(await pg.generateKey({type:'curve25519',userIDs:[{name:'NT-'+uid}],format:'binary',config})).privateKey
 const key=await pg.readPrivateKey({binaryKey:raw,config})
 check(key.isDecrypted()&&key.getUserIDs()[0]==='NT-'+uid)
 await key.verifyPrimaryKey()
 const pub=key.toPublic().write()
 return {uid,key,pub:b64(pub),stored:b64(raw),fp:await sha(pub)}
}
async function pair(me,id,pub){
 check(id!==me.uid&&Number.isSafeInteger(id)&&id>0&&typeof pub==='string'&&pub.length<=4096)
 const raw=bytes(pub),fp=await sha(raw),key=await pg.readKey({binaryKey:raw,config})
 check(!key.isPrivate()&&key.getUserIDs()[0]==='NT-'+id&&key.keyPacket.version===6&&b64(key.write())===pub)
 await key.verifyPrimaryKey()
 await key.getEncryptionKey()
 const code=await sha(enc.encode(JSON.stringify(['NearTalk/104',...[ [me.uid,me.fp],[id,fp] ].sort((a,b)=>a[0]-b[0])])))
 return {me,id,pub,fp,key,code}
}
async function seal(pair,args){
 const {me,id}=pair,{clientId,kind}=args
 check(id===args.target&&/^[0-9a-f]{32}$/.test(clientId))
 const payload=kind==='text'?enc.encode(args.text):bytes(kind==='image'?args.jpeg:args.audio)
 check(payload.length>0&&payload.length<=({text:2000,image:131072,voice:100000})[kind])
 const salt=args.salt||hex(crypto.getRandomValues(new Uint8Array(32)))
 check(/^[a-f0-9]{64}$/.test(salt))
 const header=enc.encode(JSON.stringify(['nt104',me.uid,id,clientId,kind,salt])+'\n')
 const plain=new Uint8Array(header.length+payload.length)
 plain.set(header);plain.set(payload,header.length)
 const packet=await pg.encrypt({message:await pg.createMessage({binary:plain}),encryptionKeys:[pair.key,me.key.toPublic()],signingKeys:me.key,format:'binary',config})
 return {target:id,clientId,kind,box:b64(packet),commitment:await sha(plain),toFP:pair.fp,fromFP:me.fp}
}
async function open(pair,row){
 const {me,id}=pair
 check(row.box?.length<=184000&&typeof row.box==='string')
 const message=await pg.readMessage({binaryMessage:bytes(row.box),config})
 check(message.packets.at(-1)?.version===2)
 const {data,signatures}=await pg.decrypt({message,decryptionKeys:me.key,verificationKeys:row.mine?me.key.toPublic():pair.key,expectSigned:true,format:'binary',config})
 check(signatures.length===1&&await signatures[0].verified)
 check(data.length<=132000&&await sha(data)===row.commitment)
 const n=data.indexOf(10)
 check(n>0&&n<200)
 const [version,a,b,nonce,kind,salt]=JSON.parse(dec.decode(data.subarray(0,n)))
 check(version==='nt104'&&a===(row.mine?me.uid:id)&&b===(row.mine?id:me.uid)&&nonce===row.nonce&&kind===row.kind&&/^[a-f0-9]{64}$/.test(salt))
 const raw=data.subarray(n+1)
 check(raw.length>0&&raw.length<=({text:2000,image:131072,voice:100000})[kind])
 const value=kind==='text'?dec.decode(raw):b64(raw)
 if(kind==='text')check(value.length<=500)
 if(kind==='image'){
  check(value.startsWith('/9j/')&&raw.at(-2)===255&&raw.at(-1)===217)
  const view=new DataView(raw.buffer,raw.byteOffset,raw.byteLength)
  let ok=false
  for(let i=2;i+9<raw.length;){
   check(raw[i++]===255)
   while(raw[i]===255)i++
   const tag=raw[i++],length=view.getUint16(i)
   check(length>=2&&i+length<=raw.length&&tag!==218&&tag!==217)
   if(tag===192||tag===194){
    const h=view.getUint16(i+3),w=view.getUint16(i+5)
    ok=length>=8&&raw[i+2]===8&&h>0&&w>0&&h<=1024&&w<=1024;break
   }
   i+=length
  }
  check(ok)
 }
 if(kind==='voice')check(dec.decode(raw.subarray(4,8))==='ftyp')
 return {value,evidence:()=>b64(data)}
}
root.NTBox=Object.freeze({identity,pair,seal,open})
})(globalThis)
