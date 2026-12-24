'use strict'
const assert=require('node:assert/strict')
const {create,counters}=require('./bandwidth.cjs')
const routes='lo 00000000 00 0001 0 0 0 00000000\n eth1 00000000 00 0000 0 0 1 00000000\n eth2 00000000 00 0003 0 0 20 00000000\n eth0 00000000 00 0003 0 0 10 00000000'
const dev=' eth2: 10 0 0 0 0 0 0 0 20\n  eth0: 123 4 0 0 0 0 0 0 456 0'
assert.deepEqual(counters(routes,dev),{name:'eth0',rx:123,tx:456})
assert.equal(counters('',dev),null)
assert.equal(counters(routes,'eth0: xyz'),null)
let raw={name:'eth0',rx:0,tx:0},t=0
const bw=create(()=>{if(!raw)throw Error();return raw})
function step(tx=0,rx=0,dt=5000){
 if(raw){raw.tx+=tx;raw.rx+=rx}
 t+=dt;bw.sample(t,t);return bw.snapshot()
}
assert.equal(step().state,'waiting')
assert.equal(step().out,0)
let r=step(1500000,625000)
assert.equal(r.out,2.4);assert.equal(r.in,1);assert.equal(r.pct,80);assert.equal(r.remaining,.6)
assert(!step(1500000).warning)
r=step(2500000);assert(r.warning);assert.equal(r.remaining,0);assert.equal(r.pct,133.3)
assert.equal(step(750000,0,6000).out,1)
assert(!bw.snapshot().warning)
raw=null
r=step();assert.equal(r.state,'missing');assert.equal(r.in,null);assert.equal(r.recent.at(-1),null)
raw={name:'eth1',tx:50,rx:30}
assert.equal(step().out,null)
raw.name='eth2'
assert.equal(step().out,null)
assert.equal(step(-1).out,null)
assert.equal(step(0,0,15000).out,null)
assert(!JSON.stringify(bw.snapshot()).includes('eth'))
for(let i=0;i<61;i++){t+=5000;bw.sample(t,t)}
assert.equal(bw.snapshot().recent.length,60)
assert.deepEqual(bw.snapshot().daily.at(-1),[4,1])
assert(bw.snapshot().recent.every(p=>p[0]===0))
assert(step(0,0,86400000).daily.every(p=>p===null))
console.log('PASS network sampling, rates, peaks, gaps, resets and sustained alerts')
