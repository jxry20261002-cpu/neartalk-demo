'use strict'
// A bounded compatibility run. Only random session digests go into the temporary service.
const fs=require('node:fs'),crypto=require('node:crypto')
const file=process.argv[2]
const keys=Array.from({length:151},()=>crypto.randomBytes(32).toString('hex'))
fs.writeFileSync(file,JSON.stringify(keys),{mode:0o600,flag:'wx'})
const config={until:Date.now()+3600000,digests:keys.map(k=>crypto.createHash('sha256').update(k).digest('hex'))}
fs.writeFileSync('lab/cap-local.json',JSON.stringify(config),{mode:0o600,flag:'wx'})
