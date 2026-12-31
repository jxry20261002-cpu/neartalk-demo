#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")"
service=$(realpath "${NT_SERVICE:-../service}")
live=$service
if [[ -d "$live/compat102/lab" ]]; then
  service="$live/compat102"
  export NT_SERVICE="$service"
fi
work=$(mktemp -d /tmp/nt.XXXXXXXX)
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
if [[ "$live" != "$service" ]]; then
  echo '::group::117 published Android update manifest and 113 compatibility checks'
  python3 - "$live/lab/published.json" <<'PY117'
from pathlib import Path
import json, sys
import xml.etree.ElementTree as ET

candidate = Path("candidate117")
release = json.loads((candidate / "update.json").read_bytes())
manifest = ET.parse(candidate / "stage/AndroidManifest.xml").getroot()
ns = "{http://schemas.android.com/apk/res/android}"
if (json.loads(Path(sys.argv[1]).read_bytes()) != release or
        manifest.get("package") != "app.neartalk.lab04" or
        manifest.get(ns + "versionName") != "0.9.81" or
        manifest.get(ns + "versionCode") != "117" or release["code"] != 117):
    raise SystemExit("Android release metadata mismatch")
PY117
  export Z="$work/mobile" NV_JAR="$work/android/nv.jar"
  export NODE_PATH="$live/lab/qa/tools/node_modules:$live/lab/qa/lab/node_modules:$live/lab/node_modules:$PWD/node_modules"
  export NT105_BOUNDARIES="$live/lab/qa/tools/node_modules/@lzxue/l7-tianditu-data"
  export NT_VISUAL_DIR="$Z/visual"
  mkdir -p "$Z"/{tmp,lab,visual}
  cp -r candidate113/{stage,checks,policy} "$Z/"
  cp candidate113/lab/{test,compile}.sh "$Z/lab/"
  cp "$live/lab/qa/lab/node_modules/openpgp/dist/openpgp.min.js" "$Z/stage/assets/"
  cmp "$Z/stage/assets/box.js" "$live/lab/qa/lab/box.js"
  ln -s "$live" "$Z/api"
  ln -s "$service" "$Z/legacy"
  ln -s "$live/lab/qa/lab/fixtures" "$Z/lab/fixtures"
  cp "$live/lab/release.cjs" "$Z/server113.cjs"
  (cd "$Z" && python3 -B policy/render.py --check)
  bash "$Z/lab/compile.sh"
  cp -r candidate105/stage/assets "$Z/previous"
  cp "$Z/stage/assets/openpgp.min.js" "$Z/previous/"
  NT_105_ASSETS="$Z/previous" NT_INPLACE=1 bash "$Z/lab/test.sh" "$Z/apk/assets"
  NT_RETRY_TEST=1 bash "$Z/lab/test.sh" "$Z/apk/assets"
  if [[ -n ${NT_102_ASSETS:-} ]]; then NT105_HISTORY=1 bash "$Z/lab/test.sh" "$Z/apk/assets"; fi
  NT_POLICY_ONLY=1 bash "$Z/lab/test.sh" "$Z/apk/assets"
  bash "$Z/lab/test.sh" "$Z/apk/assets"
  echo '::endgroup::'
fi
if [[ "$live" != "$service" && -d candidate117 ]]; then
  echo '::group::117 isolated build, upgrade from 115 and private notification checks'
  test -f "$live/lab/introductions.cjs" || { echo "117 needs the paired service source"; exit 1; }
  NT_SERVICE="$live" Z="$work/isolated117" bash candidate117/lab/verify.sh
  echo '::endgroup::'
fi
