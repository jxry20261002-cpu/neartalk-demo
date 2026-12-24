#!/bin/bash
set -euo pipefail
umask 077
tmp=$(mktemp -d)
cp lab/server.cjs "$tmp/"
cd "$tmp"
mkdir db
openssl req -new -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 1 -subj /CN=localhost -addext subjectAltName=IP:127.0.0.1 -keyout key.pem -out cert.pem
openssl rand -hex 16 >token
sed -i "s/0.0.0.0/127.0.0.1/" server.cjs
start(){
 node server.cjs & pid=$!
 sleep 1
 kill -0 "$pid"
 curl --noproxy '*' -fsS --cacert cert.pem https://127.0.0.1:18443/health | grep -qx NTLAB03_OK
}
trap 'if [[ -n ${pid:-} ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" || true; fi; rm -rf -- "$tmp"' EXIT
start
cat >check.cjs <<'JS'
const fs=require('fs'),https=require('https'),assert=require('assert/strict')
const token=fs.readFileSync('token','utf8').trim()
function call(id,room,action='read',text='',seq,auth=token){
 return new Promise((ok,bad)=>{
 const req=https.request({host:'127.0.0.1',port:18443,path:'/sync',method:'POST',ca:fs.readFileSync('cert.pem'),headers:{Authorization:'Bearer '+auth,'Content-Type':'application/json'}},r=>{
 let s='';r.on('data',chunk=>s+=chunk);r.on('end',()=>ok(r.statusCode===200?JSON.parse(s):r.statusCode))
 })
 req.on('error',bad);req.end(JSON.stringify({id,room,action,text,seq}))
 })
}
;(async()=>{
 if(process.argv[2]){assert.equal((await call(1,'dm')).messages[0].text,'hi');console.log('PASS restart');return}
 assert.equal(await call(0,'group','read','',0,'bad'),401)
 await call(0,'group','send','hello')
 assert.equal((await call(1,'group')).messages[0].text,'hello')
 await call(1,'group','report','',1)
 assert.equal((await call(0,'admin')).messages.length,1)
 await call(0,'admin','hide','',1)
 assert.equal((await call(1,'group')).messages[0].text,'已由管理员撤回')
 await call(0,"group")
 await new Promise(r=>setTimeout(r,1200))
 assert((await call(0,'dm','send','hi')).left<3600)
 assert((await call(1,'group','send','加微')).error)
 console.log('PASS TLS/auth/group/report/dm/time')
})()
JS
node check.cjs
kill "$pid";wait "$pid"
start
node check.cjs restart
