#!/bin/bash
set -eu
cd lab
npm ci --ignore-scripts --no-audit --no-fund
node -e 'require("./large.cjs").valid("large.bin").then(ok=>{if(!ok)throw Error("Encrypted update does not match manifest")})'
revision=${GITHUB_SHA:-$(git rev-parse HEAD)}
blob=$(git hash-object large.bin)
node_modules/.bin/esbuild server.cjs --define:process.env.NT_TEMP_QA="\"yes\"" --define:process.env.OTA_REVISION="\"$revision\"" --define:process.env.OTA_BLOB="\"$blob\"" --loader:.html=text --loader:.txt=text --bundle --minify --charset=utf8 --platform=node --target=node24 --outfile=release.cjs
test "$(wc -c < release.cjs)" -le 524288
