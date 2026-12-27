'use strict'
// Local CGCS2000 polygons. Reject ambiguous cells rather than using a nearest centre.
const fs=require('node:fs'),path=require('node:path'),cities=require('./cities.json')
const parts=[],coverage=new Set()
for(const layer of ['cities','provinces']){
 const src=path.join(process.env.NT105_BOUNDARIES,layer+'.json')
 for(const f of JSON.parse(fs.readFileSync(src,'utf8').replace(/^\uFEFF/,'' )).features){
  const code=Number(String(f.properties.gb).slice(-6))
  if(!cities[code]||([110000,120000,310000,500000].includes(code)!==(layer==='provinces')))continue
  const g=f.geometry
  for(const rings of g.type==='Polygon'?[g.coordinates]:g.type==='MultiPolygon'?g.coordinates:[]){
   let west=180,east=-180,south=90,north=-90
   for(const [x,y] of rings[0]){
    west=Math.min(west,x);east=Math.max(east,x);south=Math.min(south,y);north=Math.max(north,y)
   }
   parts.push({code,rings,west,east,south,north});coverage.add(code)
  }
 }
}
function locate(x){
 if(['code','city','previous'].some(k=>Object.hasOwn(x,k))||x.mock!==false||
   !Number.isInteger(x.ageMs)||x.ageMs<0||x.ageMs>60000||
   !Number.isInteger(x.accuracy)||x.accuracy<=0||x.accuracy>500||
   !Number.isInteger(x.latCell)||!Number.isInteger(x.lngCell)||
   x.latCell<300||x.latCell>5400||x.lngCell<7300||x.lngCell>13600)return 0
 const lng=x.lngCell/100,lat=x.latCell/100,margin=1200+x.accuracy
 const sx=111000*Math.cos(lat*Math.PI/180),sy=110500
 let city=0
 for(const p of parts){
  if(lng<p.west||lng>p.east||lat<p.south||lat>p.north)continue
  let inside=true
  for(let r=0;r<p.rings.length;r++){
   const ring=p.rings[r]
   let odd=false
   for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const ax=(ring[i][0]-lng)*sx,ay=(ring[i][1]-lat)*sy
    const bx=(ring[j][0]-lng)*sx,by=(ring[j][1]-lat)*sy
    const dx=bx-ax,dy=by-ay,len=dx*dx+dy*dy
    if(!len)continue
    const t=Math.min(1,Math.max(0,-(ax*dx+ay*dy)/len))
    if((ax+t*dx)**2+(ay+t*dy)**2<=margin*margin)return 0
    if((ay>0)!==(by>0)&&ax-ay*dx/dy>0)odd=!odd
   }
   if(odd!==(r===0)){inside=false;break}
  }
  if(inside){
   if(city&&p.code!==city)return 0
   city=p.code
  }
 }
 return city
}
module.exports={locate,coverage}
