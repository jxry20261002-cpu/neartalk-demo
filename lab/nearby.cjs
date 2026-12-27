'use strict'
// Keep only the last coarse cell in memory. Heartbeats never renew a fix.
const ONLINE_MS=12000, FRESH_MS=15*60000, OFFLINE_MS=60*60000
function position(x,now){
 return {sky50:x.build>=100&&x.sky50===true,fixedAt:now,uncertain:x.coarse===true,directionEnabled:x.build>=97,xy:x.cell.map(n=>n/100),shareArea:x.shareArea===true,
  extended:x.offlineHour===true,freshUntil:now+FRESH_MS,offlineAt:now+ONLINE_MS}
}
function deadline(p){
 // Older clients consented to a maximum of 15 minutes from the fix.
 return p.extended&&p.offlineAt<=p.freshUntil?p.offlineAt+OFFLINE_MS:p.freshUntil
}
function pause(p,now){
 // Neither a delayed pause nor another pause may restart the clock.
 if(p)p.offlineAt=Math.min(p.offlineAt,now)
}
function active(pos,id,now){
 const p=pos.get(id)
 if(!p)return
 // On resume an outdated cell needs a new foreground fix.
 if(now>=p.freshUntil)pos.delete(id)
 else p.offlineAt=now+ONLINE_MS
}
module.exports={ONLINE_MS,position,deadline,pause,active}

// Input is the already quantized cell. Never return a bearing or coordinates.
function sector(a,b){
 if(!a||!b)return null
 const east=Math.sin((b[1]-a[1])*Math.PI/180)*Math.cos((a[0]+b[0])*Math.PI/360)
 const north=(b[0]-a[0])*Math.PI/180
 if(Math.hypot(east,north)<1e-12)return null
 return (Math.round(Math.atan2(east,north)*4/Math.PI)+8)%8
}
function band(km,build,extended=false){
 const bands=extended&&build>=100?[1,2,5,10,20,50]:build>=97?[1,2,5,10,20]:[2,5,10,15,20]
 return bands.find(n=>km<=n)||null
}
Object.assign(module.exports,{sector,band})
