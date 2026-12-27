// Keep a private, photo-free baseline. A missing or stale cursor always
// requests a complete view. Only the server decides who is visible.
let ntNextRead=0,ntNextPulse=0
let ntBaseline=null,ntPulseDue=false,ntRoomRevision=0
// The server shares a 400 ms send limit across rooms and DMs. Hold only
// unsent items. A rejected or ambiguous write is never automatically retried.
let ntSendAfter=0,ntOutboxTimer=0
function ntDeferQueuedSend(){
 const wait=ntSendAfter-performance.now()
 if(wait<=0)return false
 if(!ntOutboxTimer)ntOutboxTimer=setTimeout(()=>{
  ntOutboxTimer=0
  void pumpOutbox()
 },Math.ceil(wait))
 return true
}
function ntRoomChanged(){
 ntRoomRevision++
 ntPulseDue=false
}
async function rpc(op,args={},code=''){
 const delta=op==='sync'||op==='loc'||op==='send'
 const base=ntBaseline,startRevision=ntRoomRevision,startPeer=selected,startUser=data?.me?.id
 const send=()=>rawRpc(op,delta?{...args,delta:1,cursor:base?.cursor}:args,code)
 let r
 try{r=await send()}catch(e){
  // One bounded retry on a broken read. Never replay a mutation or a TLS rejection.
  if(![598,408].includes(e)||!['sync','pulse','image','voice','history','postImage'].includes(op))throw e
  if(e===408&&op==='pulse')throw e
  const safe=()=>foreground&&!document.hidden&&!pending&&startPeer===selected&&startUser===data?.me?.id&&ntBaseline===base
  if(!safe())throw e
  const prior=seq
  await new Promise(done=>setTimeout(done,100+Math.floor(Math.random()*200)))
  if(!safe()||seq!==prior)throw e
  r=await send()
 }
 if((op==='send'&&r.ack)||((op==='room'||op==='cityRoom')&&args.command==='send'&&!r.muted))
  ntSendAfter=performance.now()+410
 if(op==='logout'||op==='login'||op==='register'){
  ntBaseline=null;ntSendAfter=0;clearTimeout(ntOutboxTimer);ntOutboxTimer=0
 }
 if(!r.me||!Array.isArray(r.peers))return r
 ntBaseline=null
 if(r.base){
  if(!base||base.cursor!==r.base||base.uid!==r.me.id||!Array.isArray(r.removed))throw 503
  if(r.sameThread){
   if(!r.selected||base.selected!==r.selected||!base.messages)throw 503
   r.messages=base.messages
  }
  const merged=new Map(base.rows)
  for(const id of r.removed)merged.delete(id)
  for(const p of r.peers)merged.set(p.id,p)
  r.peers=[...merged.values()].sort((a,b)=>a.id-b.id)
 }
 if(delta&&r.cursor){
  const rows=new Map(r.peers.map(({jpeg,...p})=>[p.id,p]))
  ntBaseline={cursor:r.cursor,uid:r.me.id,rows,selected:r.selected,messages:r.messages}
 }
 // An event arriving during an older RPC still needs a follow-up read.
 if(r.scale||r.capabilities?.idlePulse){
  // Idle checks run on a 2.5 s timer. Leave room below the server's
  // 10 s quota window and the radar's 15 s freshness limit.
  ntNextRead=performance.now()+(r.scale&&!startPeer?20000:6000)+Math.random()*800
  ntNextPulse=performance.now()+6000
 }
 ntPulseDue=!!ntBaseline&&ntRoomRevision===startRevision
 return r
}
async function ntTick(){
 if(!foreground||document.hidden||pending||requesting)return
 if(!ntPulseDue||!ntBaseline||!window.ntStreamReady?.()||window.fullOpen?.())return sync()
 if(selected&&(!data?.capabilities?.idlePulse||ntBaseline.selected!==selected))return sync()
 if(data?.scale||data?.capabilities?.idlePulse){
  if(performance.now()>=ntNextRead)return sync()
  if(performance.now()<ntNextPulse)return
  ntNextPulse=performance.now()+6000
 }else ntPulseDue=false
 try{
  const r=await rpc('pulse',{target:null,read:null,readThrough:0})
  if(data&&r.pulse&&r.quota){data.quota=r.quota;sampleQuota(r.quota);updateQuotaUI()}
 }catch(e){
  // A failed heartbeat did not advance the server's read cursor.
  // Reconcile via a read; only a session change invalidates local state.
  ntPulseDue=false
  if(e===401||e===423){ntBaseline=null;location.reload();return}
  if(e===400&&foreground&&!document.hidden&&!pending&&!requesting)await sync()
 }
}
function ntSaveData(){
 return !!navigator.connection?.saveData
}
function ntCompressPhoto(img,w,h){
 const saver=ntSaveData(),limit=saver?65000:105000
 let scale=Math.min(1,(saver?800:1024)/Math.max(w,h))
 const canvas=document.createElement('canvas'),g=canvas.getContext('2d')
 let fitting=saver
 for(let i=0;i<8;i++){
  canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale))
  g.fillStyle='#fff';g.fillRect(0,0,canvas.width,canvas.height);g.drawImage(img,0,0,canvas.width,canvas.height)
  const src=canvas.toDataURL('image/jpeg',fitting?.65:i<2?.76:.62)
  if(!src.startsWith('data:image/jpeg;base64,'))return ''
  if(src.length<=limit)return src
  // Preserve the previous encoding for images already under budget.
  if(!fitting&&src.length>170000){scale*=.78;continue}
  fitting=true
  scale*=Math.max(.55,Math.min(.94,Math.sqrt(limit/src.length)))
 }
 return ''
}
function ntCachedMedia(id){
 const entry=chatImages.get(id)
 if(entry)rememberedPhoto(id,entry.peer,entry.src)
 return entry
}
