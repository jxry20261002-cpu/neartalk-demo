#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")"
service=$(realpath "${NT_SERVICE:-../service}")
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
export TMPDIR=$work
# Dedicated paired integration branch only. Run in a disposable copy.
service="$work/paired"
mkdir "$service"
cp -R ../lab ../server "$service/"
export NT_SERVICE="$service"
export NT_REQUIRE_UNREAD=1
echo '::group::Paired lab service and client checks'
(cd "$service" && GITHUB_SHA=31faff3b2dc0e5ae4554ca68ab0f725377a610e4 bash lab/bundle.sh && bash lab/test.sh)
node quality.cjs
npm audit --prefix "$service/lab" --audit-level=high
echo '::endgroup::'
export NODE_PATH="$service/lab/node_modules${NODE_PATH:+:$NODE_PATH}" NT_SQLITE_44=1
export CHROME_BIN=${CHROME_BIN:-$(command -v google-chrome || command -v chromium)}
test -x "$CHROME_BIN"
test -s "$service/lab/release.cjs"
echo '::group::Android build and Java update checks'
bash build-ci.sh "$work/android"
echo '::endgroup::'
assets=$work/android/apk/assets
echo '::group::Cold startup and mobile interaction'
node preview/full/tests/splash.cjs "$assets"
node preview/full/check.cjs "$assets" "$service/lab/release.cjs"
echo '::endgroup::'
echo '::group::Offline delivery and duplicate suppression'
NT_RECOVERY_ONLY=1 node preview/full/check.cjs "$assets" "$service/lab/release.cjs" | tee "$work/recovery"
if grep -q 'OBSERVED reconnect: .* = [012] of 3' "$work/recovery"; then
  echo '::warning::断线后同步结果完整，但 1.2 秒内后台补发事件不足三条，待核实真机提醒'
  if [[ -n ${GITHUB_OUTPUT:-} ]]; then echo 'reminders=review' >> "$GITHUB_OUTPUT"; fi
fi
echo '::endgroup::'
