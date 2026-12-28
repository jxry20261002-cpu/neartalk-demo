'use strict'
// Only ephemeral, synthetic data. No bridges, storage, account or provider calls.
const flow=$('flow'),drawer=$('drawer'),shell=$('shell')
const icon=d=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`
const backIcon=icon('m15 5-7 7 7 7'),closeIcon=icon('M6 6l12 12M18 6 6 18')
const priceFen=990,price=(priceFen/100).toFixed(2),days=30,day=86400000
const channels=['微信支付','支付宝'],accounts=['免费用户','时长用完','会员 27 天'],results=['付款成功','取消付款','失败后重试','延迟到账']
const date=t=>new Date(t+8*3600000).toISOString().slice(0,16).replace('T',' ')
const text=(id,value)=>$(id).textContent=value
let now,expires,account,outcome,method,order,screen,seq=0,layer='',draft,notice='',navDepth=0
text('myName','陈遥')
text('ntNumber','NT100086')
text('myFace','陈')
text('myNoticeStatus','已开启')
for(const el of shell.querySelectorAll('button:not(#openMembership),details'))el.inert=true
function reset(a,b){
 now=Date.now()
 account=a
 outcome=b
 expires=a===2?now+27*day:0
 order=null
 method=0
 notice=''
 home()
}
// Keep one browser-back entry for the prototype, even after repeated retries.
function push(){
 if(navDepth)return
 try{history.pushState({step:1},'');navDepth=1}catch{navDepth=0}
}
function home(){
 screen='home'
 flow.hidden=true
 flow.innerHTML=''
 shell.inert=false
 const vip=expires>now,empty=account===1
 text('myTier',vip?'内测会员':'免费用户')
 $('freeQuota').hidden=vip
 $('activeMembership').hidden=!vip
 text('freeRemaining',empty?'00:00':'42:36')
 $('myBenefits').style.setProperty('--quota-percent',empty?'0%':'71%')
 $('quotaProgress').setAttribute('aria-valuenow',empty?'0':'71')
 text('quotaState',empty?'今日已用完 · 零点恢复，仍可收消息':'每天 60 分钟 · 零点恢复')
 text('memberRemaining',Math.ceil((expires-now)/day))
 text('vipExpiry',date(expires).slice(5).replace('-','/')+' 到期（北京时间）')
 $('scenes').disabled=false
}
function page(type,title,body,actions){
 screen=type
 shell.inert=true
 flow.hidden=false
 $('scenes').disabled=type==='busy'
 flow.innerHTML=`<div class="heading">${type==='busy'?'<span></span>':`<button id="back" aria-label="返回">${backIcon}</button>`}<h1>${title}</h1></div>
 <div class="content">${body}</div><div class="bar">${actions}</div>`
 flow.scrollTop=0
 if($('back'))$('back').onclick=leave
}
function leave(){
 if(screen==='busy')return
 if(screen==='failed'){order=null;checkout();return}
 if(screen==='success')order=null
 home()
}
function checkout(){
 if(order?.state==='pending'){receipt();return}
 const renew=expires>now,action=renew?'续期':'开通',end=Math.max(now,expires)+days*day
 const bubbles='<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="white" stroke="none" d="M3 16l1-3C-2 5 11-1 16 7c-6 0-10 5-8 9l-3-1zM20 21l-3-1c-9 2-11-10-2-11 7-1 10 6 5 10z"/><path stroke="#11b76b" stroke-width="2.6" d="M6 8h.1m4 0h.1m3 6h.1m4 0h.1"/></svg>'
 const options=channels.map((c,i)=>`<button class="channel" id="ch${i}" aria-pressed="${method===i}"><span class="badge ${i?'':'wx'}" aria-hidden="true">${i?'支':bubbles}</span>${c}<i></i></button>`).join('')
 page('checkout','会员权益',`
 <div class="hero">${shell.querySelector('.quota-sky').outerHTML.replaceAll('quotaWind','planWind').replaceAll('quotaBreeze','planBreeze')}
 <div class="name">${$('activeMembership').querySelector('svg').outerHTML}NearTalk 月度会员</div>
 <div class="amount"><span>¥</span>${price}<small>/ 30 天</small></div>
 <p>有效期内不限时畅聊</p></div>
 <p class="hint">${icon('M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2')}<span>${renew?`剩余 ${Math.ceil((expires-now)/day)} 天，续期从原到期日顺延`:account===1?'今日时长已用完，开通后可继续发送消息':'付款成功后立即生效'}<br>预计到期　${date(end)}（北京时间）</span></p>
 <h3>选择付款方式</h3><div class="panel">${options}</div>
 <details><summary>会员到期后还能聊天吗？</summary><p>到期后恢复当天剩余的免费时长。每天可在前台使用 60 分钟，北京时间零点恢复。用完后仍可接收和阅读消息，浏览动态、点赞和评论。</p></details>`,
 `<p class="sub" role="status">${notice||'单次购买 · 不自动续费'}</p><button class="primary" id="pay">模拟${action}　¥${price}</button>`)
 notice=''
 channels.forEach((_,i)=>$('ch'+i).onclick=()=>{
  method=i
  channels.forEach((_,j)=>$('ch'+j).setAttribute('aria-pressed',String(i===j)))
 })
 $('pay').onclick=()=>{
  if(drawer.open)return
  order={id:'SIM-'+String(++seq).padStart(5,'0'),method,renew,end,state:'created',attempt:0}
  confirmOrder()
 }
}
function details(rows){
 return '<dl>'+rows.map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')+'</dl>'
}
function sheet(kind,title,body){
 layer=kind
 drawer.innerHTML=`<div class="handle"></div><button class="close" id="dismiss" aria-label="关闭">${closeIcon}</button><h2 id="sheetTitle">${title}</h2>${body}`
 $('dismiss').onclick=dismiss
 drawer.showModal()
 push()
}
function dismiss(){
 if(layer==='confirm'){
  if(screen==='failed')order.state='failed'
  else order=null
 }
 layer=''
 drawer.close()
}
drawer.addEventListener('cancel',e=>{e.preventDefault();dismiss()})
drawer.onclick=e=>{if(e.target===drawer&&e.clientY<drawer.getBoundingClientRect().top)dismiss()}
let y
drawer.onpointerdown=e=>{y=e.target.classList.contains('handle')?e.clientY:null}
drawer.onpointerup=e=>{if(y!==null&&e.clientY>y+42)dismiss();y=null}
function cancelOrder(){
 order=null
 notice='已取消付款 · 不扣款，不自动续费'
 checkout()
}
function confirmOrder(){
 sheet('confirm','确认订单',`<div class="amount"><span>¥</span>${price}</div><p class="sub">模拟付款，不会扣款或自动续费</p>
 ${details([['商品','NearTalk 月度会员 · 30 天'],['付款方式',channels[order.method]+'（模拟）'],['到期时间',date(order.end)+' 北京时间']])}
 <button id="confirm" class="primary">确认模拟付款</button><button class="plain" id="cancel">取消付款</button>`)
 $('cancel').onclick=()=>{dismiss();cancelOrder()}
 $('confirm').onclick=async()=>{
  const o=order
  if(!o||o.state!=='created')return
  o.state='busy'
  o.attempt++
  layer=''
  drawer.close()
  page('busy','模拟付款','<div class="result" role="status"><h2>正在确认付款…</h2><p class="sub">请勿重复提交</p></div>','<p class="sub">不会发起真实交易</p>')
  await new Promise(resolve=>setTimeout(resolve,650))
  if(order!==o)return
  if(outcome===1){outcome=0;cancelOrder();return}
  if(outcome===2&&o.attempt===1)o.state='failed'
  else if(outcome===3)o.state='pending'
  else settle(o)
  receipt()
 }
}
function settle(o){
 if(order!==o||!['pending','busy'].includes(o.state))return
 expires=o.end
 o.state='success'
}
function receipt(){
 const o=order,ok=o.state==='success',wait=o.state==='pending'
 const title=ok?(o.renew?'续期成功':'开通成功'):wait?'正在确认到账':'付款未成功'
 const mark=ok?'m5 12 5 5 9-10':wait?'M12 5v7l5 3':'M12 5v9m0 4v1'
 const info=ok?`会员剩余 ${Math.ceil((expires-now)/day)} 天，已可不限时畅聊`:wait?'权益暂未更新，请查询结果，无需再次付款。':'本次未扣款，会员权益未变。'
 const rows=[['商品','NearTalk 月度会员 · 30 天'],['订单金额','¥'+price],['付款方式',channels[o.method]+'（模拟）'],['模拟订单号',o.id]]
 if(ok)rows.splice(1,0,['到期时间',date(expires)+' 北京时间'])
 page(o.state,'付款结果',`<div class="result" role="status"><span class="seal ${o.state}">${icon(mark)}</span><h2>${title}</h2><p class="sub">${info}</p></div><div class="panel receipt">${details(rows)}</div>`,
 `<button id="next" class="primary">${ok?'完成':wait?'查询付款结果':'重新付款'}</button>${ok?'':`<button id="later" class="secondary">${wait?'稍后再查':'更换付款方式'}</button>`}`)
 $('next').onclick=()=>{
  if(ok){order=null;home()}
  else if(wait){settle(o);receipt()}
  else{o.state='created';confirmOrder()}
 }
 if(!ok)$('later').onclick=leave
}
$('openMembership').onclick=()=>{push();checkout()}
$('scenes').onclick=()=>{
 draft=[account,outcome]
 const choices=(list,i)=>list.map((s,j)=>`<button data-set="${i}" data-val="${j}" aria-pressed="${draft[i]===j}">${s}</button>`).join('')
 sheet('scenes','切换场景',`<h3>模拟账号</h3><div class="choices">${choices(accounts,0)}</div><h3>付款结果</h3><div class="choices results">${choices(results,1)}</div>
 <p class="sub">重新体验会清空本次模拟订单</p><br><button id="apply" class="primary">重新体验</button>`)
 for(const el of drawer.querySelectorAll('[data-set]'))el.onclick=()=>{
  draft[+el.dataset.set]=+el.dataset.val
  for(const b of el.parentNode.children)b.setAttribute('aria-pressed',String(b===el))
 }
 $('apply').onclick=()=>{dismiss();reset(...draft)}
}
function goBack(){
 if(drawer.open)dismiss()
 else if(screen!=='home')leave()
}
window.onpopstate=e=>{
 navDepth=e.state?.step||0
 if(navDepth)return
 goBack()
 if(screen!=='home')push()
}
window.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();goBack()}}
reset(0,0)
