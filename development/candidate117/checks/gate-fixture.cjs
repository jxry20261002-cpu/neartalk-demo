'use strict'
// Test only. Control admission windows independently of the system, message,
// TLS and session clocks. No environment switch exists in the shipped service.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
module.exports=async function(){
 const lab=path.resolve(__dirname,'../api/lab')
 const esbuild=require(path.join(lab,'node_modules/esbuild'))
 const plugin={name:'admission-fixture',setup(build){
  build.onLoad({filter:/[/]admission\.cjs$/},({path:file})=>{
   assert.equal(fs.realpathSync(file),fs.realpathSync(path.join(lab,'admission.cjs')))
   return {loader:'js',contents:fs.readFileSync(file,'utf8')+`
const originalGate=module.exports
module.exports=()=>originalGate(()=>require('node:fs').existsSync('gate.tick')?3000:require('node:fs').existsSync('gate.start')?2000:1000)`}
  })
 }}
 const result=await esbuild.build({entryPoints:[path.join(lab,'entry.cjs')],plugins:[plugin],platform:'node',target:'node24',bundle:true,external:['libsql','ioredis'],loader:{'.html':'text','.txt':'text'},charset:'utf8',write:false})
 const code=result.outputFiles[0].text
 assert(code.includes('gate.tick'))
 return code
}
