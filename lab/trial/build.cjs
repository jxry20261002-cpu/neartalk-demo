'use strict'
const c=require('node:crypto'),fs=require('node:fs'),zlib=require('node:zlib')
const key=c.randomBytes(32).toString('hex')
fs.writeFileSync(process.argv[2],key,{mode:0o600,flag:'wx'})
fs.writeFileSync(__dirname+'/ticket.json',JSON.stringify({proof:c.hash('sha256',key),deadline:Date.now()+2880000}))
for(const [src,dst] of [['schema.sql','schema.br'],['../console.js.txt','console.br']])
 fs.writeFileSync(__dirname+'/'+dst,zlib.brotliCompressSync(fs.readFileSync(__dirname+'/'+src)))
