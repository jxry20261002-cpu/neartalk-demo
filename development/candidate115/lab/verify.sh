#!/usr/bin/env bash
# Run at development/ with NT_SERVICE pointing to the paired isolated service.
set -euo pipefail
umask 077
live=$(realpath "$NT_SERVICE")
export NODE_PATH="$live/lab/qa/tools/node_modules:$live/lab/qa/lab/node_modules:$live/lab/node_modules:$PWD/node_modules"
export NT105_BOUNDARIES="$live/lab/qa/tools/node_modules/@lzxue/l7-tianditu-data"
export NT_102_SERVICE="$live/compat102/lab/release.cjs"
export NT_VISUAL_DIR="$Z/visual"
mkdir -p "$Z"/{tmp,lab,visual}
cp -r candidate115/{stage,checks,policy} "$Z/"
cp candidate115/lab/{test,compile}.sh "$Z/lab/"
cp "$live/lab/qa/lab/node_modules/openpgp/dist/openpgp.min.js" "$Z/stage/assets/"
cmp "$Z/stage/assets/box.js" "$live/lab/qa/lab/box.js"
ln -s "$live" "$Z/api"
ln -s "$live/compat102" "$Z/legacy"
ln -s "$live/lab/qa/lab/fixtures" "$Z/lab/fixtures"
cp "$live/lab/release.cjs" "$Z/server115.cjs"
(cd "$Z" && python3 -B policy/render.py --check)
bash "$Z/lab/compile.sh"
tools=$ANDROID_HOME/build-tools/35.0.0
apk="$Z/NearTalk-115-lab-unsigned.apk"
"$tools/zipalign" -c 4 "$apk"
"$tools/aapt" dump badging "$apk" >"$Z/meta.txt"
grep -F "package: name='app.neartalk.lab04' versionCode='115' versionName='0.9.80'" "$Z/meta.txt"
diff -qr "$Z/stage/assets" "$Z/apk/assets"
cp -r candidate113/stage/assets "$Z/previous"
cp "$Z/stage/assets/openpgp.min.js" "$Z/previous/"
NT_CHANGES=1 bash "$Z/lab/test.sh" "$Z/apk/assets"
NT_113_ASSETS="$Z/previous" NT_INPLACE=1 bash "$Z/lab/test.sh" "$Z/apk/assets"
NT_RETRY_TEST=1 bash "$Z/lab/test.sh" "$Z/apk/assets"
NT_LOCAL_ONLINE=20 NT_STAFF_TEST=1 bash "$Z/lab/test.sh" "$Z/apk/assets"
NT_POLICY_ONLY=1 bash "$Z/lab/test.sh" "$Z/apk/assets"
NT_SKEW_TEST=1 bash "$Z/lab/test.sh" "$Z/apk/assets"
bash "$Z/lab/test.sh" "$Z/apk/assets"
if [[ -n "${NT_115_EXPORT:-}" ]]; then
  mkdir -p "$NT_115_EXPORT"
  cp "$apk" "$Z/server115.cjs" "$Z/meta.txt" "$NT_115_EXPORT/"
  cp -r "$Z/visual" "$NT_115_EXPORT/"
fi
