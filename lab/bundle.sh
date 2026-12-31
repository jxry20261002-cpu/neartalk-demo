#!/bin/bash
set -eu
cd lab
# Never roll an older repository update back onto a newer running service.
if [[ "${GITHUB_JOB:-}" == deploy ]]; then
  node -e 'require("node:assert/strict").deepEqual(require("./large.json"),require("./published.json"),"Refusing deployment: encrypted update does not match the published release record")'
fi
npm ci --ignore-scripts --no-audit --no-fund
node -e 'require("./large.cjs").valid("large.bin").then(ok=>{if(!ok)throw Error("Encrypted update does not match manifest")})'
revision=${GITHUB_SHA:-$(git rev-parse HEAD)}
blob=$(git hash-object large.bin)
node_modules/.bin/esbuild entry.cjs --define:process.env.OTA_REVISION="\"$revision\"" --define:process.env.OTA_BLOB="\"$blob\"" --loader:.html=text --loader:.txt=text --bundle --external:libsql --external:ioredis --minify --charset=utf8 --platform=node --target=node24 --outfile=release.cjs
test "$(wc -c < release.cjs)" -le 524288
