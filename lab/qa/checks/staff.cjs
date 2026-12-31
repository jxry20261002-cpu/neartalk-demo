'use strict'
const {fresh}=require('../lab/unit.cjs'),assert=require('node:assert/strict')
const {create,prune}=require('../../staff.cjs')
const {db,core,call}=fresh()
try{
 for(const i of [1,2,3])assert.equal(call(i,'sync').me.id,i)
 const config={NT_CN_REVIEW_UID:'2',NT_CN_AUDIT_UID:'3'}
 const none=create(db,{})
 assert.equal(none.limited(2,{action:'snapshot',admin:true}),403)
 assert.equal(create(db,config).role(2),undefined)
 db.exec('UPDATE members SET pw=randomblob(32) WHERE id IN (2,3)')
 const s=create(db,config)
 assert(!create(db,{...config,NT_CN_REVIEW_UID:'3'}).role(3))
 for(const id of [2,3]){
  for(const action of ['invite','pair','vip','archiveMerchant','approveExit','revoke','suspend','bandwidth'])
   assert.equal(s.limited(id,{action,kind:'social',id:1}),403)
  assert.equal(call(id,'manage',{command:'list'}),403)
  assert.equal(s.limited(id,{action:'details',kind:'member',id:1}),403)
 }
 const p=call(1,'post',{text:'测试动态',clientId:require('node:crypto').randomBytes(16).toString('hex')}).post
 db.prepare("INSERT INTO social_reports(author,kind,content_id,target,reason,note,ts) VALUES(3,'post',?,1,'其他','fixture',?)").run(p.id,Date.now())
 const snap=s.limited(2,{action:'snapshot'})
 assert.deepEqual(Object.keys(snap).sort(),['cases','scope'])
 const item={kind:'social',id:snap.cases[0].id}
 assert.equal(s.limited(3,{...item,action:'details'}),403)
 const d=s.limited(2,{...item,action:'details'})
 assert(!d.note&&!d.author);assert.equal(d.body,'测试动态')
 assert.equal(s.limited(3,{...item,action:'remove'}),403)
 assert(s.limited(2,{...item,action:'remove'}).ok)
 assert.equal(s.limited(2,{...item,action:'details'}),404)
 const summary=s.limited(3,{action:'snapshot'})
 assert.equal(summary.events[0].actor,2);assert.equal(summary.events[0].op,'remove')
 assert(!JSON.stringify(summary).includes('fixture'))
 assert(summary.events.every(e=>Object.keys(e).sort().join()==='actor,op,ts'))
 db.exec('INSERT INTO privileges(uid,suspended) VALUES(2,1)')
 assert.equal(s.limited(2,{action:'snapshot'}),403)
 const now=Date.now()
 for(const days of [90,180,199,200,201])db.prepare("INSERT INTO events40 VALUES(?,1,'fixture',?,0)").run(now-days*86400000,days)
 prune(db,now)
 assert.deepEqual(db.prepare("SELECT target FROM events40 WHERE op='fixture' ORDER BY target").all().map(r=>r.target),[90,180,199,200])
 console.log('PASS role binding, least privilege, social-only review, immutable actor IDs, suspension, 200-day cutoff')
}finally{core.vault.stop();db.close()}
