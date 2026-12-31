'use strict'
// Select relationships before loading public fields. The client may suggest
// IDs, never visibility. SQL rechecks both directions and suspensions.
const {maxPeer}=require('./limits.cjs')
const {visibleAuthor}=require('./scale/read/queries.cjs')
const eligible='m.id<>:me AND '+visibleAuthor
module.exports=function windowFor({all,id,x,now,mine,seen,pos,distance,online,overlay}){
 const related=overlay??require('./roster.cjs').overlay(all,id)
 const links=new Map(related.map(r=>[r.id,r]))
 const ids=new Set()
 const add=n=>{if(Number.isSafeInteger(n)&&n>0&&n<=maxPeer&&n!==id&&!links.get(n)?.blocked)ids.add(n)}
 for(const row of related)add(row.id)
 add(x.target);add(x.lookup)
 if(Array.isArray(x.keep))for(const peer of x.keep.slice(0,256))add(peer)
 if(mine)for(const p of pos.walk(mine,mine.sky50?50:20,null,now)){
  if(distance(mine.xy,p.fix.xy,x.build,mine.sky50&&p.fix.sky50)!==null)add(p.id)
 }
 const q=typeof x.search==='string'?x.search.trim().slice(0,32).toLowerCase():''
 const count=Number.isSafeInteger(x.contacts)?Math.max(0,Math.min(x.contacts,10000)):96
 const size=q?Math.max(96,count):count
 let more=false
 if(size){
  const page=all(`SELECT m.id FROM members m WHERE ${eligible}
    AND (:q='' OR instr(lower(COALESCE(NULLIF(m.nickname,''),NULLIF(m.login,''),'已注销用户')),:q)
      OR instr('nt'||(100000+m.id),:q)) ORDER BY m.id LIMIT :n`,{me:id,q,n:size+1})
  more=page.length>size
  for(const r of page.slice(0,size))add(r.id)
 }
 const rows=ids.size?all(`SELECT m.id,COALESCE(NULLIF(m.nickname,''),NULLIF(m.login,''),'已注销用户') nickname,
   m.bio,m.face,m.visible,CASE WHEN m.visible THEN m.age END age,m.gender,av.rev
   FROM members m LEFT JOIN portraits av ON av.id=m.id
   WHERE m.id IN (SELECT value FROM json_each(:ids)) AND ${eligible} ORDER BY m.id`,
   {me:id,ids:JSON.stringify([...ids])}).map(p=>({...p,unread:0,pinnedAt:0,chatRevision:0,...links.get(p.id)})):[]
 let onlineCount=1
 for(const [uid,t] of seen)if(uid!==id&&now-t<online&&!links.get(uid)?.blocked)onlineCount++
 return {rows,meta:{scale:true,onlineCount,moreContacts:more}}
}
