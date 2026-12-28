'use strict'
const {memberLimit}=require('./limits.cjs')
// Only bounded, hourly aggregates of threshold crossings. Never persist requests,
// identifiers, addresses, text, or samples from individual devices.
const HOUR=3600000, WEEK=168*HOUR
const media=[['social_media','动态图片',64],['direct_media','私聊图片',96],
 ['direct_voice','私聊语音',64],['room_media','群聊图片',96]]
const labels={
 cpu:'CPU 分钟均值 ≥ 85%',loop:'事件循环分钟均值 ≥ 85%',mem:'内存使用率 ≥ 90%',
 disk:'磁盘使用率 ≥ 85%',diskMissing:'磁盘数据不可用',net:'出口连续三次达到 3 Mbps 的 80%',
 netMissing:'网卡采样不可用',failed:'服务错误或连接中断',users:'账号编号使用量 ≥ 80%',
 posts:'动态容量 ≥ 80%',...Object.fromEntries(media.map(([key,name])=>[key,name+'容量 ≥ 80%']))
}
function capacity(one){
 const storage=media.map(([key,name,mb])=>({key,name,cap:mb*1048576,
  used:one('SELECT COALESCE(SUM(raw_bytes),0) n FROM '+key).n}))
 const users=one('SELECT COALESCE(MAX(id),0) n FROM users').n
 const posts=one('SELECT COUNT(*) n FROM social_posts WHERE hidden=0').n
 return {storage,users,posts}
}
function create(db){
 let checked=0,lastPrune=null,problem=false,active=[]
 let samples=0,cpu=0,loop=0,high=false,received=false,failed=false
 function observe(load,busy,network){
  samples++;cpu+=load||0;loop+=busy||0
  high=high||network.warning
  received=received||network.state==='ok'
 }
 function inspect(now,read){
  try{
   if(lastPrune===null)db.exec('CREATE TABLE IF NOT EXISTS inspection_hour(hour INTEGER,kind TEXT,last INTEGER,hits INTEGER,PRIMARY KEY(hour,kind)) WITHOUT ROWID')
   const {mem,disk,storage,posts,users}=read()
   const codes=[]
   if(samples>=10){
    if(cpu/samples>=85)codes.push('cpu')
    if(loop/samples>=85)codes.push('loop')
    if(!received)codes.push('netMissing')
   }
   if(high)codes.push('net')
   if(failed)codes.push('failed')
   if(mem>=90)codes.push('mem')
   if(disk==null)codes.push('diskMissing')
   else if(disk>=85)codes.push('disk')
   if(users>=memberLimit*.8)codes.push('users')
   if(posts>=800)codes.push('posts')
   for(const m of storage)if(m.used>=m.cap*0.8)codes.push(m.key)
   const hour=Math.floor(now/HOUR)*HOUR
   if(hour!==lastPrune){
    db.prepare('DELETE FROM inspection_hour WHERE hour<=? OR hour>?').run(hour-WEEK,hour)
    lastPrune=hour
   }
   if(codes.length){
    const record=db.prepare('INSERT INTO inspection_hour VALUES(?,?,?,1) ON CONFLICT(hour,kind) DO UPDATE SET last=excluded.last,hits=hits+1')
    for(const kind of codes)record.run(hour,kind,now)
   }
   active=codes.map(k=>labels[k]);checked=now;problem=false
  }catch{
   // Diagnostics must not take down the chat service if storage is unavailable.
   problem=true
  }finally{
   samples=cpu=loop=0;high=received=failed=false
  }
 }
 function ready(now){return !problem&&checked>0&&now>=checked&&now-checked<150000}
 function report(now){
  let history=[]
  try{
   history=db.prepare('SELECT kind,MAX(last) latest,SUM(hits) hits FROM inspection_hour WHERE hour>? GROUP BY kind ORDER BY latest DESC')
    .all(now-WEEK).filter(r=>Object.hasOwn(labels,r.kind)).map(r=>({label:labels[r.kind],last:r.latest,hits:r.hits}))
  }catch{problem=true}
  return {checked,ok:ready(now),active,history}
 }
 return {inspect,observe,ready,report,failure(){failed=true}}
}
module.exports={create,capacity}
