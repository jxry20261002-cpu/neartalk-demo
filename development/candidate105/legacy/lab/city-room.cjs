'use strict'
// A city is a public discussion topic chosen by the member, not a claim of residence.
// Keep existing room keys 0/-1 separate from negative administrative codes.
const cities=require('./cities.json')
const centres={
 110000:[39.90,116.41],120000:[39.12,117.20],310000:[31.23,121.47],500000:[29.56,106.55],
 370100:[36.65,117.05],370200:[36.07,120.38],370300:[36.81,118.05],370400:[34.81,117.32],
 370500:[37.43,118.67],370600:[37.46,121.45],370700:[36.71,119.16],370800:[35.42,116.59],
 370900:[36.20,117.09],371000:[37.51,122.12],371100:[35.42,119.53],371300:[35.10,118.35],
 371400:[37.44,116.36],371500:[36.46,115.99],371600:[37.38,117.97],371700:[35.23,115.48]
}
// Conservative centre hints only, never automatically join, no reverse geocoder.
function suggest(fix,now){
 if(!fix||fix.uncertain||fix.freshUntil<=now||now-fix.fixedAt>180000)return null
 const [lat,lon]=fix.xy
 const nearest=Object.entries(centres).map(([code,[y,x]])=>[+code,Math.hypot((lat-y)*111,(lon-x)*111*Math.cos(lat*Math.PI/180))]).sort((a,b)=>a[1]-b[1])
 return nearest[0][1]<=30&&nearest[1][1]-nearest[0][1]>=8?nearest[0][0]:null
}
module.exports={cities,suggest}
