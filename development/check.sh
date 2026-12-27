#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")"
service=$(realpath "${NT_SERVICE:-../service}")
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
export TMPDIR=$work
export NODE_PATH="$service/lab/node_modules${NODE_PATH:+:$NODE_PATH}" NT_SQLITE_44=1
export CHROME_BIN=${CHROME_BIN:-$(command -v google-chrome || command -v chromium)}
test -x "$CHROME_BIN"
test -s "$service/lab/release.cjs"
echo '::group::Android build and Java update checks'
bash build-ci.sh "$work/android"
node preview/full/tests/notification-icons.cjs "$work/android/verify.apk" "${NT_VISUAL_DIR:-build/visual}"
echo '::endgroup::'
assets=$work/android/apk/assets
node preview/full/tests/power.cjs "$assets"
echo '::group::Cold startup and mobile interaction'
node preview/full/tests/splash.cjs "$assets"
node preview/full/check.cjs "$assets" "$service/lab/release.cjs"
echo '::endgroup::'
if [[ -f "$service/lab/interaction-test.cjs" ]]; then
  echo '::group::Nearby accuracy, private avatars and post activity'
  NT_INTERACTION_ONLY=1 node preview/full/check.cjs "$assets" "$service/lab/release.cjs"
  echo '::endgroup::'
fi
echo '::group::Offline delivery and duplicate suppression'
NT_REQUIRE_UNREAD=1 NT_RECOVERY_ONLY=1 node preview/full/check.cjs "$assets" "$service/lab/release.cjs" | tee "$work/recovery"
if grep -q 'OBSERVED reconnect: .* = [012] of 3' "$work/recovery"; then
  echo '::warning::断线后同步结果完整，但 1.2 秒内后台补发事件不足三条，待核实真机提醒'
  if [[ -n ${GITHUB_OUTPUT:-} ]]; then echo 'reminders=review' >> "$GITHUB_OUTPUT"; fi
fi
echo '::endgroup::'
echo '::group::Design tokens and screenshots from packaged assets'
node design/check.cjs
bash design/render.sh "$assets"
echo '::endgroup::'
