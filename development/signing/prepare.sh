#!/usr/bin/env bash
# Execute only in a disposable job without signing credentials.
set -euo pipefail
umask 077
test -z "${NT_MATERIAL:-}"
out=$(realpath -m "$2")
mkdir "$out"
cd "$1/development"
mkdir "$out"/{src,assets,res}
cp preview/multi/{UpdateBridge,UpdateFileProvider,BlockUpdate}.java preview/full/{Main,NoticeState,DraftVault}.java "$out/src/"
cp preview/full/AndroidManifest.xml "$out/"
cp -r app/res/{drawable,values} "$out/res/"
cp app/assets/{index.html,nine.css,nine.js,posts.js} preview/full/Apache-2.0.txt "$out/assets/"
echo 'nv-websocket-client 2.14, Copyright Takahiko Kawasaki, Apache License 2.0' > "$out/assets/NOTICE.txt"
node preview/full/assemble.cjs "$out/assets"
node preview/radar/stage.cjs "$out"
for f in "$out"/assets/*.js;do node --check "$f";done
