 const report=$('menuReport')
 report.hidden=!!m.mine||!!m.recalled||!m.id
 report.onclick=()=>{
  hide('messageMenu')
  if(!confirm('仅将这条消息及相关图片或语音提交给管理员审核，确认举报？'))return
  $('report').click()
  $('reportSheet').dataset.mid=String(m.id);restoreReport('reportSheet','message:'+peer+':'+m.id)
  show('reportName',activePeer().name+' · 单条消息')
 }
