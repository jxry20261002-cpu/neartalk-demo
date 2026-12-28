'use strict'
// Admin-only records. There is deliberately no public placement or billing path.
module.exports=db=>{
 db.exec(`CREATE TABLE IF NOT EXISTS sky_merchants(
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, place TEXT NOT NULL,
  promo TEXT NOT NULL, km INTEGER NOT NULL, revision INTEGER NOT NULL,
  archived INTEGER NOT NULL DEFAULT 0, updated INTEGER NOT NULL)`)
 const list=()=>({enabled:false,items:db.prepare('SELECT id,title,place,promo,km,revision,archived FROM sky_merchants ORDER BY archived,updated DESC LIMIT 100').all()})
 const valid=(s,n)=>typeof s==='string'&&s.trim().length>0&&s.length<=n&&!/[\x00-\x1f\x7f<>]/.test(s)
 const change=(x,audit)=>{
  const {id,revision,km,title,place,promo,action}=x
  if(!Number.isSafeInteger(id)||id<0||!Number.isSafeInteger(revision)||revision<0||x.enabled!==undefined)return 400
  const archive=action==='archiveMerchant'
  if(!archive&&(!valid(title,30)||!valid(place,60)||!valid(promo,80)||![1,3,5,10].includes(km)))return 400
  if(!id&&(archive||revision))return 400
  db.exec('SAVEPOINT sky_draft')
  try{
   let r
   if(archive)r=db.prepare('UPDATE sky_merchants SET archived=1-archived,revision=revision+1,updated=? WHERE id=? AND revision=?').run(Date.now(),id,revision)
   else{
    const fields=[title.trim(),place.trim(),promo.trim(),km,Date.now()]
    r=id?db.prepare('UPDATE sky_merchants SET title=?,place=?,promo=?,km=?,updated=?,revision=revision+1 WHERE id=? AND revision=? AND archived=0').run(...fields,id,revision)
      :db.prepare('INSERT INTO sky_merchants(title,place,promo,km,updated,revision) SELECT ?,?,?,?,?,1 WHERE (SELECT count(*) FROM sky_merchants)<100').run(...fields)
   }
   if(r.changes)audit(action,id||Number(r.lastInsertRowid),revision+1)
   db.exec('RELEASE sky_draft')
   return r.changes?{ok:true}:id?409:429
  }catch(e){db.exec('ROLLBACK TO sky_draft;RELEASE sky_draft');throw e}
 }
 return {list,change}
}
