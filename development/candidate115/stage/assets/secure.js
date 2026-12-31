// Loaded before the account boot script. All private calls cross this boundary.
const NTPrivate=(()=>{
 const by=id=>document.getElementById(id)
 const panel=by('privatePanel')
 const state={pairs:new Map(),cache:new Map(),attempts:new Map()}
 let current=null,issue='',shown=null
 // Recheck the same ciphertext locally. A pending row stays locked and unread.
 const delayed=new Map(), exhausted=new Map()
 const stopDelayed=()=>{for(const j of delayed.values())clearTimeout(j.timer);delayed.clear()}
 function pendingRow(peer,row,error){
  const failed={...row,body:'[消息验证失败]',locked:true}
  if(!String(error?.message).includes('Signature creation time is in the future'))return failed
  const pair=state.pairs.get(peer),key=peer+':'+row.id
  if(exhausted.has(key)&&exhausted.get(key)===row.commitment)return failed
  const prior=delayed.get(key)
  if(prior&&prior.box===row.box&&prior.pair===pair&&prior.commitment===row.commitment)return prior.item
  if(!pair?.trusted||issue||delayed.size>=32)return failed
  const item={...failed,body:'[消息同步中…]'}
  const task={box:row.box,commitment:row.commitment,pair,item}
  delayed.set(key,task)
  const start=performance.now(),steps=[1100,2600,5500,8500]
  let i=0
  function active(){
   return delayed.get(key)===task&&threads.get(peer)?.items.get(row.id)===item&&
    state.pairs.get(peer)===pair&&pair.trusted&&!issue
  }
  function schedule(){
   task.timer=setTimeout(async()=>{
    if(delayed.get(key)!==task)return
    let rescheduled=false
    try{
     if(!active())return
     const result=await NTBox.open(pair,row)
     if(!active())return
     item.body=result.value
     delete item.locked
    }catch(e){
     if(!active())return
     if(String(e?.message).includes('Signature creation time is in the future')&&i<steps.length&&performance.now()-start<9000){
      schedule();rescheduled=true;return
     }
     if(exhausted.size>=64)exhausted.delete(exhausted.keys().next().value)
     exhausted.set(key,row.commitment)
     item.body=failed.body
    }finally{
     if(!active()&&item.locked)item.body=failed.body
     if(delayed.get(key)===task&&!rescheduled){
      delayed.delete(key)
      if(selected===peer&&threads.get(peer)?.items.get(row.id)===item)renderChat(true)
     }
    }
   },Math.max(0,start+steps[i++]-performance.now()))
  }
  schedule()
  return item
 }
 function reset(){
  stopDelayed();exhausted.clear()
  current=null;issue='';shown=null
  state.pairs.clear();state.cache.clear();state.attempts.clear()
  if(panel.open)panel.close()
 }
 function status(peer){
  const p=state.pairs.get(peer),el=by('privateStatus')
  el.disabled=!!p?.trusted&&!issue
  el.classList.toggle('secured',el.disabled)
  by('privateLabel').textContent=issue||(!p?'等待对方启用加密':p.trusted?'消息采用端对端加密':'发送前请核对安全码')
 }
 function display(){
  const p=state.pairs.get(selected)
  shown=p||null
  by('privateTitle').textContent=issue?'私聊已暂停':p?'核对安全码':'等待对方启用'
  by('privateHelp').textContent=issue?'无法确认设备身份。请保留原手机和应用数据，先通过可信渠道联系对方。换机后暂时无法恢复原设备的密钥。':(!p?'对方尚未准备好加密私聊。请双方更新到支持加密私聊的版本并登录后再试。':p.trusted?'已核对。设备发生变化时，请停止发送并重新确认身份。':'请和对方面对面，或用另一条可信渠道逐组比对。全部一致后再确认。')
  by('privateCode').textContent=p?p.code.toUpperCase().match(/.{4}/g).map((v,i)=>v+((i+1)%4?' ':'\n')).join('').trim():''
  by('privateTrust').hidden=!p||p.trusted||!!issue
  if(!panel.open)panel.showModal()
 }
 by('privateClose').onclick=()=>panel.close()
 panel.addEventListener('click',e=>{if(e.target===panel)panel.close()})
 by('privateStatus').onclick=display
 by('privateTrust').onclick=async()=>{
  const peer=selected,p=state.pairs.get(peer)
  if(!current||!p||shown!==p||issue||p.trusted)return panel.close()
  if(!Lab.privateSave(current.me.uid,'p'+peer,p.code))return toast('本机无法保存核对结果')
  p.trusted=true;panel.close();status(peer)
  ntBaseline=null;ntPulseDue=false;ntNextRead=0
  if(!requesting&&!pending)await sync()
 }
 function guard(peer=selected){
  if(state.pairs.get(peer)?.trusted&&!issue)return true
  if(peer===selected)display()
  return false
 }
 async function ready(r){
  if(!r.private104)throw 426
  const uid=r.me.id
  try{
   if(current?.me.uid!==uid){
    reset()
    const stored=Lab.privateRead(uid,'identity')
    if(stored===null||(!stored&&r.deviceKey))throw Error()
    const me=await NTBox.identity(uid,stored)
    if(!stored&&!Lab.privateSave(uid,'identity',me.stored))throw Error()
    if(r.deviceKey&&r.deviceKey!==me.fp)throw Error()
    const a=await rawRpc('privateKeys',{target:0,pub:me.pub})
    if(!a.private104||a.uid!==uid||a.fp!==me.fp)throw Error()
    current={me}
   }else if(r.deviceKey!==current.me.fp)throw Error()
   issue=''
  }catch(e){
   reset();issue='设备密钥不可用 · 发送已暂停'
   return
  }
  const id=r.selected
  if(!id)return
  const prior=state.pairs.get(id)
  if(prior&&(prior.pub===r.peerKey||r.peerKey==='same'))return
  state.pairs.delete(id)
  if(panel.open&&id===selected)panel.close()
  if(!r.peerKey)return
  try{
   const p=await NTBox.pair(current.me,id,r.peerKey)
   const pin=Lab.privateRead(current.me.uid,'p'+id)
   if(pin===null||(pin&&pin!==p.code))throw Error()
   p.trusted=!!pin
   state.pairs.set(id,p)
  }catch{issue='安全码异常 · 发送已暂停'}
 }
 async function read(peer,row){
  const p=state.pairs.get(peer)
  if(!p?.trusted||issue)throw 412
  const key=[p.code,row.mine,row.nonce,row.kind,row.commitment].join(':')
  const cached=state.cache.get(key)
  if(cached&&cached.box===row.box)return cached.data
  const d=await NTBox.open(p,row)
  if(row.kind==='text'){
   state.cache.set(key,{box:row.box,data:d,id:row.id})
   if(state.cache.size>48)state.cache.delete(state.cache.keys().next().value)
  }
  return d
 }
 async function media(op,args){
  const r=await transport(op,args)
  if(r.messageId!==args.messageId)throw 412
  if(r.legacy&&threads.get(args.target)?.items.get(r.messageId)?.legacy)return {legacy:r}
  if(r.kind!==op)throw 412
  return {d:await read(args.target,r),row:r}
 }
 async function rpc(op,args={},code=''){
  let sent
  if(op==='send'){
   const p=state.pairs.get(args.target)
   if(!guard(args.target))throw 412
   sent=args.clientId
   let box=state.attempts.get(sent)
   if(!box){
    box=await NTBox.seal(p,args)
    state.attempts.set(sent,box)
    if(state.attempts.size>16)state.attempts.delete(state.attempts.keys().next().value)
   }
   if(box.target!==args.target||box.toFP!==p.fp||box.fromFP!==p.me.fp)throw 412
   args=box
  }
  if(op==='report'&&args.reportMid){
   const m=threads.get(args.target)?.items.get(args.reportMid)
   if(!m||m.mine||m.recalled)throw 412
   if(!m.legacy){
   if(!guard(args.target))throw 412
   const d=m.kind==='text'?await read(args.target,m):(await media(m.kind,{messageId:m.id,target:args.target})).d
   args={...args,disclose:d.evidence()}
   }
  }
  if(op==='image'||op==='voice'){
   const {d,legacy}=await media(op,args)
   if(legacy)return legacy
   return {messageId:args.messageId,[op==='voice'?'audio':'jpeg']:d.value}
  }
  const r=await transport(op,args,code)
  if(['deleteMessage','clearChat','recall','block'].includes(op)){state.cache.clear();state.attempts.clear()}
  if(sent&&r.ack?.clientId===sent)state.attempts.delete(sent)
  if(['logout','confirmExit','login','register'].includes(op))reset()
  if(r.me)await ready(r)
  const peer=r.history?r.target:r.selected
  if(peer&&Array.isArray(r.messages)){
   const messages=[]
   for(const row of r.messages){
    if(row.legacy){messages.push(row);continue}
    if(row.recalled){for(const [k,v] of state.cache)if(v.id===row.id)state.cache.delete(k);messages.push(row);continue}
    if(!state.pairs.get(peer)?.trusted||issue){
     messages.push({...row,body:issue?'[本机无法解密]':'[请先核对安全码]',kind:'text',locked:true})
     continue
    }
    if(row.kind!=='text'){messages.push(row);continue}
    try{messages.push({...row,body:(await read(peer,row)).value})}
    catch(e){messages.push(pendingRow(peer,row,e))}
   }
   r.messages=messages
  }
  return r
 }
 return {rpc,guard,status,known:id=>state.pairs.get(id)?.fp,back:()=>{if(!panel.open)return false;panel.close();return true},
  ready:()=>!!current,hasPair:()=>!!state.pairs.get(selected),verified:()=>!!state.pairs.get(selected)?.trusted}
})()
