;(()=>{
const host=$('ntOps')
let dispose
function leave(){
 if(host.hidden)return false
 dispose?.();dispose=null;host.hidden=true
 $('shell').inert=false;document.body.style.overflow=''
 return true
}
const originalClose=window.closeFull,originalOpen=window.fullOpen
window.closeFull=()=>{
 const shade=!host.hidden&&host.shadowRoot?.querySelector('.shade')
 if(shade){shade.remove();return true}
 return leave()||originalClose()
}
window.fullOpen=()=>!host.hidden||originalOpen()
$('opsLaunch').onclick=()=>{
 if(!data?.me?.admin||!host.hidden)return
 host.hidden=false
 $('shell').inert=true;document.body.style.overflow='hidden'
 dispose=mountNearOps(host,async args=>{
  await waitIdle()
  if(host.hidden||!data?.me?.admin)throw 403
  return rpc('operations',{...args,target:null,read:null,readThrough:0})
 },leave)
}
const oldRoom=window.openRoom
window.openRoom=(...args)=>{leave();oldRoom(...args)}
const update=window.updateFull
window.updateFull=d=>{
 update(d)
 $('opsLaunch').hidden=!d.me.admin
 if(!d.me.admin)leave()
 $('exitSection').hidden=!!d.me.admin
 $('exitRequest').hidden=!!d.me.admin
 const receipt=$('exitReceipt')
 const state={pending:'等待核验',review:'核验中',approved:'待本人确认',rejected:'申请已退回',cancelled:'已撤销'}[d.exit]
 receipt.hidden=!!d.me.admin||!state||!d.exitOpened
 receipt.replaceChildren()
 if(!receipt.hidden)receipt.append('注销申请 · '+state,document.createElement('br'),'本地时间 '+new Date(d.exitUpdated||d.exitOpened).toLocaleString('zh-CN'))
 const labels={pending:'撤销注销申请',review:'注销核验中',approved:'核验通过 · 确认注销',rejected:'申请已退回 · 重新申请'}
 show('exitRequest',labels[d.exit]||'申请注销账号')
 $('exitRequest').disabled=d.exit==='review'
 $('exitCancel').hidden=d.me.admin||!['review','approved'].includes(d.exit)
}
async function requestExit(cancel){
 const approved=!cancel&&data.exit==='approved',opened=data.exitOpened
 const number=data.me.number
 if(approved){
  if(!confirm('最终确认后账号将无法登录，公开资料将匿名化，动态和评论会隐藏。历史通信、举报和必要审计记录按规则保留。确认注销 '+number+'？'))return
  if(prompt('输入本人完整 NT 号以确认注销')!==number)return toast('号码未确认，账号未注销')
 }else if(!confirm(cancel?'撤销本次注销申请？':'提交后由组织者核验。最终确认前可撤销，提交申请不会注销账号。'))return
 try{
  await waitIdle()
  if(approved){
   const r=await rpc('confirmExit',{opened,number})
   if(r.closed){
    if(r.receipt?.closed)alert('注销已完成 · '+new Date(r.receipt.closed).toLocaleString('zh-CN')+'（本地时间）\n公开资料已匿名化，动态和评论已隐藏。历史通信和必要的审核记录仍会保留。')
    localStorage.removeItem(pref());location.reload()
   }
   return
  }
  const r=await rpc('exitRequest',{cancel})
  data.exit=r.exit;data.exitOpened=r.exitOpened;data.exitUpdated=r.exitUpdated;window.updateFull(data)
  toast(r.exit==='cancelled'?'已撤销':'已提交管理员核验')
 }catch{toast('提交未确认，请刷新后核对状态')}
}
$('exitRequest').onclick=()=>requestExit(data.exit==='pending')
$('exitCancel').onclick=()=>requestExit(true)
})()
