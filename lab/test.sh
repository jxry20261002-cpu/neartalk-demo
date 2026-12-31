#!/bin/bash
# 102 legacy suite in isolation, followed by the actual encrypted service and OTA.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
root=$PWD
export TMPDIR=$(mktemp -d /tmp/ntqa.XXXXXXXX)
trap 'rm -rf -- "$TMPDIR"' EXIT
(cd compat102 && GITHUB_SHA=7791729b06ecfbf91b64b6af7a1d6de7df186b57 bash lab/bundle.sh && bash lab/test.sh)
for dir in lab/qa/{lab,tools};do npm ci --prefix "$dir" --ignore-scripts --no-audit --no-fund;done
export NT_102_SERVICE=$root/compat102/lab/release.cjs NT105_BOUNDARIES=$root/lab/qa/tools/node_modules/@lzxue/l7-tianditu-data
export NODE_PATH=$root/lab/qa/lab/node_modules:$root/lab/qa/tools/node_modules:$root/lab/node_modules
(cd lab/qa/lab && NT105_TEST_STORAGE=1 npm test)
node lab/qa/checks/upgrade.cjs
node lab/qa/checks/cutover.cjs
node admission-test.cjs
node roster-test.cjs
node lab/qa/lab/clock-test.cjs
NT105_TEST_STORAGE=1 node lab/qa/lab/introductions.cjs
NT105_TEST_STORAGE=1 node lab/qa/lab/activity.cjs
node owner-test.cjs
node lab/qa/checks/staff.cjs
node lab/qa/checks/recovery.cjs
node registration-test.cjs
