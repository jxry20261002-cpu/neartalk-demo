#!/bin/bash
set -euo pipefail
umask 077
node lab/nearby-test.cjs
node lab/interaction-test.cjs
node lab/quota-test.cjs
node lab/bandwidth-test.cjs
node lab/inspection-test.cjs
node lab/ops-test.cjs
node lab/retention-test.cjs
node lab/delta-test.cjs
NT_MEMBER_LIMIT=500 node lab/scale-test.cjs
node lab/unread-test.cjs
node lab/rate-test.cjs
node lab/room-photo-test.cjs
node lab/city-test.cjs
node lab/voice-preview-test.cjs
tmp=$(mktemp -d)
cp server/fixture.jpg server/fixture.m4a lab/full-test.cjs lab/net-test.cjs "$tmp/"
cp lab/release.cjs "$tmp/server.cjs"
expected=$(node -p "require('./lab/update.json').code")
cp lab/large.json lab/large-test.cjs "$tmp/"
mkdir "$tmp/db"
cp lab/large.bin "$tmp/db/ota-$(node -p "require('./lab/large.json').digest").bin"
cd "$tmp"
openssl req -new -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 1 -subj /CN=localhost -addext subjectAltName=IP:127.0.0.1 -keyout key.pem -out cert.pem
openssl rand -hex 16 >token
sed -i "s/0[.]0[.]0[.]0/127.0.0.1/" server.cjs
start(){
 node server.cjs & pid=$!
 # The server completes startup self-tests before binding the port.
 for ((attempt=0;attempt<100;attempt++)); do
  kill -0 "$pid"
  if curl --noproxy '*' -fs --max-time 1 --cacert cert.pem https://127.0.0.1:18443/health | grep -qx NTLAB03_OK; then break; fi
  sleep 0.15
 done
 curl --noproxy '*' -fsS --max-time 3 -H 'X-NT-Inspect: 1' -D headers --cacert cert.pem https://127.0.0.1:18443/health | grep -qx NTLAB03_OK
 grep -qi '^X-NT-Inspection: ready' headers
 curl --noproxy '*' -fsS --cacert cert.pem https://127.0.0.1:18443/lab/version | node -e 'const v=JSON.parse(require("fs").readFileSync(0));if(v.code!==+process.argv[1]||"body" in v)process.exit(1)' "$expected"
}
trap 'if [[ -n ${pid:-} ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" || true; fi; rm -rf -- "$tmp"' EXIT
start
node -e "const db=new(require('node:sqlite').DatabaseSync)('db/devices.sqlite');require('assert').equal(db.prepare('SELECT count(*) n FROM users').get().n,0)"
kill "$pid";wait "$pid"
start
node full-test.cjs
NODE_PATH="$OLDPWD/lab/node_modules" node net-test.cjs
node large-test.cjs

