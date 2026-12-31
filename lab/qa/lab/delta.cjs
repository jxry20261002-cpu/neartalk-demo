'use strict'
const {fresh,args}=require('./unit.cjs'),assert=require('node:assert/strict'),z=require('node:zlib')
function bytes(v){
 const b=Buffer.from(JSON.stringify(v)),gz=z.gzipSync(b,{level:3})
 return JSON.stringify(v).length>1024&&gz.length+48<b.length?gz.length:b.length
}
;(async()=>{
 const {call,core,db}=fresh()
 const a=await NTBox.identity(1),b=await NTBox.identity(2),ab=await NTBox.pair(a,2,b.pub),ba=await NTBox.pair(b,1,a.pub)
 for(const it of [a,b])call(it.uid,'privateKeys',{pub:it.pub})
 const hello=call(2,'send',await NTBox.seal(ba,{...args('text'),target:1})).ack.id
 assert(call(2,'deleteMessage',{target:1,messageId:hello}).me)
 const opts={target:1,delta:1,reuse:1}
 let prev=call(2,'sync',opts),full=0,delta=0,reused=0,mid
 for(let i=1;i<=25;i++){
  const msg={...args('text'),text:'实验室里第 '+i+' 条私聊，明天一起去公园吗？'}
  const r=call(1,'send',await NTBox.seal(ab,msg))
  assert(r.ack,'send '+i+' '+typeof r)
  mid=r.ack.id
  const view=call(2,'sync',{...opts,cursor:prev.cursor})
  assert.equal(view.base,prev.cursor)
  const old=new Map(prev.messages.map(m=>[m.id,m]))
  const rows=view.messages.map(v=>typeof v==='number'?(reused++,old.get(v)):v)
  assert.equal(rows.length,i)
  assert(rows.every(Boolean))
  assert.equal((await NTBox.open(ba,rows.at(-1))).value,msg.text)
  assert.equal(JSON.stringify(rows),JSON.stringify(core.vault.page(db.prepare('SELECT id,0 AS mine,body,ts,kind,recalled,NULL as clientId FROM direct WHERE sender=1 ORDER BY id').all())))
  delta+=bytes(view);full+=bytes({...view,messages:rows})
  prev={...view,messages:rows}
  await new Promise(r=>setTimeout(r,420))
 }
 assert.equal(reused,300)
 assert(delta<full)
 const retry=call(2,'sync',{...opts,cursor:'invalid'})
 assert(!retry.base&&retry.messages.length===25&&retry.messages.every(v=>v.box))
 const same=call(2,'sync',{...opts,cursor:retry.cursor})
 assert(same.sameThread)
 const inbox=call(2,'inbox')
 assert.equal(inbox.latest,mid);assert.equal(inbox.unread,25)
 assert(!JSON.stringify(inbox).includes('实验室'))
 assert.equal(core.unreadSnapshot(2,false,Date.now(),500,true)[0].unread,25)
 assert.equal(call(2,'inbox').unread,25)
 call(1,'recall',{target:2,messageId:mid})
 const recalled=call(2,'sync',{...opts,cursor:same.cursor})
 assert(recalled.messages.at(-1).recalled&&!recalled.messages.at(-1).box)
 assert.equal(call(2,'inbox').unread,24)
 console.log(JSON.stringify({samples:25,full,delta,reused,savedPercent:+(100*(1-delta/full)).toFixed(1)}))
 console.log('PASS exact reconstruction, unchanged thread, bad cursor fallback, recall and notification recovery counts')
 core.vault.stop();db.close()
})().catch(e=>{console.error(String(e.message).slice(0,160),e.stack.split('\n').slice(-3));process.exit(1)})
