// Exercise the packaged page, preserving its own timers and RPC implementations.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict')
const src=fs.readFileSync(path.join(process.argv[2],'nine.js'),'utf8')
function part(start,end){
 const a=src.indexOf(start),b=src.indexOf(end,a)
 assert(a>=0&&b>a,start)
 return src.slice(a,b)
}
const geo=part('let fixFailures=','function stopGeo')+part('function locateForSharing','window.nearResume=')+part('window.gotCell=','setInterval(geoTick,')
function run(foreground,ok,offline=false){
 let time=0,hits=0,submitted=0
 const ctx={foreground,data:{radius:20},document:{hidden:false},pending:false,requesting:false,geoSharing:()=>true,locating:false,queued:null,nextFix:0,Date:{now:()=>time},Geo:{allowed:()=>true,once(){hits++;ctx.window.gotCell(ok?[3022,12000]:null)}},window:{Lab:{offline:()=>offline}},geoLabel(){},toast(){},ntAllows50:()=>true,sync(){submitted++;return {then(cb){cb(true)}}}}
 vm.runInNewContext(geo,ctx)
 for(;time<3600000;time+=1000)ctx.geoTick()
 return [hits,submitted]
}
assert.deepEqual(run(true,true),[20,20])
assert.deepEqual(run(true,false),[9,0])
assert.deepEqual(run(false,true),[0,0])
assert.deepEqual(run(true,true,true),[0,0])
console.log('PASS simulated hour: 20 successful fixes, 9 failures, no automatic fixes in background or offline')
