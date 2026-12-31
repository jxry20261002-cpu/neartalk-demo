'use strict'
// Sparse occupied cells, keyed by already quantized 0.01 degree coordinates.
// A crowded cell supports constant time resume, removal and insertion.
const nearby = require('../nearby.cjs')
const key = (y,x) => (9000+y)*36000 + ((x%36000)+36000)%36000
const cell = p => p.xy.map(n=>Math.round(100*n))
const shapes=new Map()
function offsets(y,km) {
  // Round latitude outwards. Recheck exact great-circle band before disclosure.
  const lat=Math.min(90,Math.ceil(Math.abs(y)/500)*5+1)
  const tag=lat*100+km
  if(shapes.has(tag))return shapes.get(tag)
  const cos=Math.cos(lat*Math.PI/180),r=km/1.10+0.01
  if(cos<0.20)return null
  const a=[]
  for(let i=-Math.floor(r);i<=r;i++){
    const end=Math.floor(Math.sqrt(r*r-i*i)/cos)
    for(let j=-end;j<=end;j++)a.push([i,j,i*i+(j*cos)**2])
  }
  a.sort((a,b)=>a[2]-b[2])
  if(shapes.size>=8)shapes.delete(shapes.keys().next().value)
  shapes.set(tag,a)
  return a
}
class Geo extends Map {
  buckets=new Map()
  address=new Map()
  // A global spatial generation is intentionally conservative. A move can
  // swap the last occupant into an earlier slot, even in a different page.
  epoch=0
  freshPrefix(ids,now){
    for(let i=0;i<ids.length;i++){
      const id=ids[i],p=super.get(id),a=this.address.get(id)
      if(!p||!a||!(p.freshUntil>now)||!(nearby.deadline(p)>now)||p.sky50!==a.sky50||
         key(Math.round(p.xy[0]*100),Math.round(p.xy[1]*100))!==a.key)return false
    }
    return true
  }
  get(id){
    const p=super.get(id)
    if(p&&nearby.deadline(p)<=Date.now()){this.delete(id);return}
    return p
  }
  has(id){return this.get(id)!==undefined}
  set(id,p){
    const k=key(...cell(p)),prev=this.address.get(id),old=super.get(id)
    if(prev?.key!==k){
      if(prev)this.delete(id)
      else this.epoch++
      let b=this.buckets.get(k)
      if(!b)this.buckets.set(k,b=[])
      this.address.set(id,{key:k,slot:b.length,sky50:p.sky50})
      b.push(id)
    }else if(prev.sky50!==p.sky50||old.xy[0]!==p.xy[0]||old.xy[1]!==p.xy[1]){
      // Equal cell keys at the dateline must not conceal an input change.
      prev.sky50=p.sky50
      this.epoch++
    }
    return super.set(id,p)
  }
  delete(id){
    const a=this.address.get(id)
    if(a){
      this.epoch++
      const b=this.buckets.get(a.key),v=b.pop()
      if(v!==id){b[a.slot]=v;this.address.get(v).slot=a.slot}
      if(!b.length)this.buckets.delete(a.key)
      this.address.delete(id)
    }
    return super.delete(id)
  }
  clear(){if(this.size)this.epoch++;super.clear();this.buckets.clear();this.address.clear()}
  // The cursor stays on the server. A live radar page is not a frozen
  // snapshot: movement may reorder the boundary. Client merges by ID.
  *walk(mine,km,cursor,now){
    const [y,x]=cell(mine),shape=offsets(y,km)
    // Polar fallback is outside SG. Enumerate occupied cells, never a world bitmap.
    const other=shape?null:[...this.buckets.keys()]
    for(let i=cursor?.[0]||0;i<(shape||other).length;i++){
      const k=shape?key(y+shape[i][0],x+shape[i][1]):other[i],b=this.buckets.get(k)
      if(!b)continue
      let j=i===cursor?.[0]?cursor[1]:0
      while(j<b.length){
        const id=b[j],fix=super.get(id)
        if(nearby.deadline(fix)<=now){this.delete(id);continue}
        yield {id,fix,at:[i,j],after:[i,++j]}
      }
    }
  }
}
module.exports={Geo}
