'use strict'
// Keep only the last coarse cell in memory. Heartbeats never renew a fix.
const ONLINE_MS=12000, FRESH_MS=15*60000, OFFLINE_MS=60*60000
function position(x,now){
 return {xy:x.cell.map(n=>n/100),shareArea:x.shareArea===true,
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
