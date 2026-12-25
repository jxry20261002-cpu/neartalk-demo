// Fetch a fixed list of versioned, checksum-pinned packages only. No user URL,
// install scripts, root privileges, system packages, or public database listeners.
'use strict'
const fs=require('node:fs'),c=require('node:crypto'),path=require('node:path')
const {promisify}=require('node:util'),run=promisify(require('node:child_process').execFile)
const lock=require('./pinned.json')
module.exports=async function install(root,check){
 const opts={cwd:root,timeout:30000,env:{PATH:'/usr/bin:/bin',HOME:root,LANG:'C'}}
 const pkgs=Object.entries(lock).reverse()
 let finished=0
 async function worker(){
  while(pkgs.length){
   const [name,[url,sum]]=pkgs.shift(),wheel=name==='redislite'
   const host=wheel?'files.pythonhosted.org':'registry.npmjs.org'
   if(new URL(url).origin!=='https://'+host||name.includes('..'))throw Error('invalid lock')
   const dest=wheel?root:path.join(root,'node_modules',name)
   const file=path.join(dest,'.archive')
   fs.mkdirSync(dest,{recursive:true,mode:0o700})
   for(let attempt=0;attempt<2;attempt++){
    check()
    try{
     const res=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(65000)})
     if(!res.ok)throw Error('package unavailable')
     const fd=await fs.promises.open(file,'w',0o600)
     const h=c.createHash(wheel?'sha256':'sha512')
     let n=0
     try{
      for await(const chunk of res.body){
       check();n+=chunk.length
       if(n>32000000)throw Error('size')
       h.update(chunk);await fd.writeFile(chunk)
      }
     }finally{await fd.close()}
     if((wheel?h.digest('hex'):'sha512-'+h.digest('base64'))!==sum)throw Error('checksum')
     break
    }catch(e){if(attempt||e.message==='checksum')throw e}
   }
   check()
   if(wheel){
    await run('/usr/bin/python3',['-c',"import zipfile;open('redis-server','xb').write(zipfile.ZipFile('.archive').read('redislite/bin/redis-server'))"],opts)
    fs.chmodSync(root+'/redis-server',0o700)
   }else{
    await run('/usr/bin/tar',['--no-same-owner','--no-same-permissions','-xzf',file,'--strip-components=1','-C',dest],opts)
    if(name.startsWith('@embedded-postgres/')){
     for(const pair of JSON.parse(fs.readFileSync(dest+'/native/pg-symlinks.json'))){
      if(![pair.source,pair.target].every(x=>/^native\/lib\/[a-zA-Z0-9._-]+$/.test(x)))throw Error('bad link')
      if(!fs.existsSync(dest+'/'+pair.target))fs.symlinkSync(path.basename(pair.source),dest+'/'+pair.target)
     }
    }
   }
   fs.unlinkSync(file);finished++
  }
 }
 const results=await Promise.allSettled(Array.from({length:4},worker))
 for(const v of results)if(v.status==='rejected')throw v.reason
 return finished
}
