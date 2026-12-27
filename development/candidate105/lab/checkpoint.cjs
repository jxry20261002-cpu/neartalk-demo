'use strict'
// Only offline synthetic fixtures. The owner must stop all other writers.
const fs=require('node:fs')
module.exports=function checkpoint(db,source,target){
 const r=db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get()
 if(r.busy||r.log!==0||r.checkpointed!==0)throw Error('WAL is not drained')
 if(db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('Source integrity failed')
 db.close()
 if(fs.existsSync(source+'-wal')&&fs.statSync(source+'-wal').size!==0)throw Error('WAL changed')
 fs.copyFileSync(source,target,fs.constants.COPYFILE_EXCL)
 fs.chmodSync(target,0o600)
}
