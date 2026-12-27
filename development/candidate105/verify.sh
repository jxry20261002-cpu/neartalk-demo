#!/bin/bash
# Offline validation of the candidate using the previous release as a fixture.
set -euo pipefail
umask 077
export Z="$(cd "$(dirname "$0")" && pwd)"
cd "$Z"
export NT_VISUAL_DIR="$Z/after" NT105_BOUNDARIES="$Z/tools/node_modules/@lzxue/l7-tianditu-data"
mkdir -p tmp after
# Chromium needs a short Unix socket path even on deep checkouts.
TMPDIR=$(mktemp -d /tmp/nt105.XXXXXXXX)
export TMPDIR
export NODE_PATH="$Z/tools/node_modules:$Z/lab/node_modules:$Z/api/lab/node_modules:$Z/../node_modules"
unset GITHUB_SHA
ref=7791729b06ecfbf91b64b6af7a1d6de7df186b57
git cat-file -e "$ref^{commit}"
git show "$ref:lab/core.cjs" | sed -e '${/^$/d;}' | cmp - legacy/lab/core.cjs
for file in update.json large.bin; do git show "$ref:lab/$file" > "api/lab/$file"; done
for sub in lab api/lab tools ..; do npm ci --prefix "$sub" --ignore-scripts --no-audit --no-fund; done
cp lab/node_modules/openpgp/dist/openpgp.min.js stage/assets/
cmp stage/assets/box.js lab/box.js
python3 policy/render.py --check
bash lab/fixtures.sh
node -e 'require("./api/lab/large.cjs").valid("./api/lab/large.bin").then(ok=>{if(!ok)throw Error("Incorrect baseline update")})'
bash lab/server.sh
(cd lab && NT105_TEST_STORAGE=1 npm test)
node checks/upgrade.cjs
if [[ -n ${NT_102_SERVICE:-} ]];then node checks/cutover.cjs;else echo 'SKIP cutover, supply NT_102_SERVICE for 102 bundle';fi
assets="$Z/stage/assets"
if [[ -n ${ANDROID_HOME:-} && -n ${NV_JAR:-} ]];then bash lab/compile.sh; assets="$Z/apk/assets";fi
if [[ -n ${NT_102_ASSETS:-} ]];then NT105_HISTORY=1 bash lab/test.sh "$assets";else echo 'SKIP mixed UI, supply NT_102_ASSETS for 102 client';fi
NT_POLICY_ONLY=1 bash lab/test.sh "$assets"
bash lab/test.sh "$assets"
