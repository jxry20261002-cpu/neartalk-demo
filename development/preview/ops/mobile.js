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
window.closeFull=()=>leave()||originalClose()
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
 $('exitRequest').hidden=!!d.me.admin
 show('exitRequest',d.exit==='pending'?'撤销注销申请':d.exit==='review'?'注销申请核验中':'申请注销账号')
 $('exitRequest').disabled=d.exit==='review'
}
$('exitRequest').onclick=async()=>{
 const cancel=data.exit==='pending'
 if(!confirm(cancel?'撤销本次申请？':'提交后由组织者人工核验，再联系你确认数据删除范围。提交申请不会立刻删除账号，核验前可撤销。'))return
 try{
  await waitIdle()
  const r=await rpc('exitRequest',{cancel})
  data.exit=r.exit;window.updateFull(data)
  toast(cancel?'已撤销':'已提交管理员核验')
 }catch{toast('提交未确认，请刷新后核对状态')}
}
})()
