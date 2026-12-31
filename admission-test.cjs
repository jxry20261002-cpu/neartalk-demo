const assert=require('node:assert/strict')
async function test(){
 let now=1000
 const g=require('./lab/admission.cjs')(()=>now)
 for(let i=0;i<100;i++)assert.equal(g.permit(i,{},100),true)
 assert.equal(g.permit(500,{},33000),false)
 const res={},q=[g.permit(1,res,500)]
 assert.equal(g.permit(1,{},100),false)
 for(let uid=2;uid<=92;uid++)q.push(g.permit(uid,{},100,'sync'))
 assert.equal(g.permit(93,{},100,'pulse'),false)
 for(let uid=93;uid<=96;uid++)q.push(g.permit(uid,{},100,'send'))
 assert.equal(g.permit(97,{},100),false)
 res.destroyed=true
 now+=1000
 for(let i=0;i<5;i++)assert.equal(g.permit(i,{},100),true)
 assert.equal((await Promise.all(q)).filter(Boolean).length,95)
 const stale=g.permit(7,{},100);now+=1300
 assert.equal(g.permit(8,{},100),true);assert.equal(await stale,false)
 now+=1000
 for(let i=0;i<100;i++)assert.equal(g.permit(i,{},100),true)
 const sync=g.permit(2,{},100,'sync')
 const voice=g.permit(2,{},125000,'send')
 assert(sync instanceof Promise&&voice instanceof Promise)
 assert.equal(g.permit(2,{},200,'send'),false)
 assert.equal(g.permit(2,{},100,'pulse'),false)
 assert.equal(g.permit(2,{},100,'post'),false)
 assert.equal(g.permit(3,{},196609,'send'),false)
 assert.equal(g.permit(3,{},40000,'post'),false)
 const more=[3,4,5].map(id=>g.permit(id,{},196608,'send'))
 assert.equal(g.permit(6,{},41000,'send'),false)
 const heartbeat=g.permit(4,{},100,'pulse')
 const post=g.permit(7,{},200,'post')
 assert.equal(g.permit(7,{},100,'send'),false)
 now+=1000
 assert.equal(g.permit(10,{},100),true)
 assert((await Promise.all([sync,voice,heartbeat,post,...more])).every(Boolean))
 for(let i=0;i<92;i++)assert.equal(g.permit(i,{},100),true)
 const gone={},cancel=g.permit(11,gone,100000,'send')
 gone.destroyed=true
 const queued=g.permit(12,{},100000,'send')
 assert.equal(await cancel,false)
 assert.equal(g.stats.media,6);assert.equal(g.stats.overlap,2)
 g.stop()
 assert.equal(await queued,false)
 console.log('PASS one overlapping DM + sync/pulse, duplicate DM denied, 4 x 192 KiB bound, no bypass for posts, cleanup on disconnect and shutdown')
 console.log('PASS 100/s, 96 waiters, identity dedup, payload bound, expiry and disconnect')
}
test()
