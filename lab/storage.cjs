'use strict'
const fs=require('node:fs'),path=require('node:path')
module.exports=function open(file,create=false,readonly=false){
 const key=process.env.NT105_DB_KEY_FILE
 if(!key||!path.isAbsolute(key)||fs.realpathSync(key).startsWith(fs.realpathSync(path.dirname(file))+path.sep))throw Error('Separate database key required')
 const fd=fs.openSync(key,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK)
 let secret
 try{
  const st=fs.fstatSync(fd)
  if(!st.isFile()||st.size!==32||st.uid!==process.getuid()||(st.mode&0o077)||st.nlink!==1)throw Error('Unsafe DB key file')
  secret=fs.readFileSync(fd)
 }finally{fs.closeSync(fd)}
 if(!create&&!fs.existsSync(file))throw Error('Missing lab database')
 let db
 try{
  const Driver=process.cwd()==="/var/lib/ntlab03"?require("node:module").createRequire(process.cwd()+"/nt105/index.cjs")("libsql"):require("libsql")
  db=new Driver(readonly?require('node:url').pathToFileURL(fs.realpathSync(file)).href+'?mode=ro':file,{encryptionKey:secret.toString('hex')})
  db.prepare('SELECT count(*) FROM sqlite_master').get()
  db.exec(readonly?'PRAGMA query_only=ON; PRAGMA busy_timeout=100; PRAGMA cache_size=-4096':'PRAGMA busy_timeout=5000;PRAGMA temp_store=MEMORY;PRAGMA secure_delete=ON;PRAGMA cache_size=-8192')
  return db
 }catch(e){db?.close(); throw Error('Encrypted lab database not accessible')}
 finally{secret.fill(0)}
}
