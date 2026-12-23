#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
: "${ANDROID_HOME:?Set ANDROID_HOME to your Android SDK}"
: "${NEARTALK_KEYSTORE:?Set a local keystore path, NOT in git}"
: "${PREVIEW_PASS:?Set via secure environment variable}"
B="${BUILD_TOOLS:-$ANDROID_HOME/build-tools/35.0.0}"
J="${ANDROID_JAR:-$ANDROID_HOME/platforms/android-35/android.jar}"
test -f app/GateConfig.java || { echo "Supply private app/GateConfig.java from authorized storage"; exit 2; }
test -f "$NEARTALK_KEYSTORE" || { echo "Signing key not found; refusing to generate a replacement"; exit 2; }
mkdir -p build/classes build/dex
rm -rf build/classes/app build/dex/classes.dex
javac -source 8 -target 8 -classpath "$J" -d build/classes app/*.java
"$B/d8" --min-api 26 --lib "$J" --output build/dex build/classes/app/neartalk/preview/*.class
rm -f build/unsigned.apk
"$B/aapt" package -f -M app/AndroidManifest.xml -S app/res -A app/assets -I "$J" -F build/unsigned.apk
zip -qj build/unsigned.apk build/dex/classes.dex
"$B/zipalign" -f 4 build/unsigned.apk build/aligned.apk
"$B/apksigner" sign --ks "$NEARTALK_KEYSTORE" --ks-key-alias "${NEARTALK_KEY_ALIAS:-preview}" --ks-pass env:PREVIEW_PASS --out build/NearTalk.apk build/aligned.apk
"$B/apksigner" verify --verbose --print-certs build/NearTalk.apk
if [ "${NEARTALK_DEV_BUILD:-0}" != 1 ]; then
 "$B/apksigner" verify --print-certs build/NearTalk.apk | grep -F 'certificate SHA-256 digest: 5ce7576cab1e5baf0d8885721451c53722ce88b61720b258df532bf0d988f6dd' >/dev/null || { rm -f build/NearTalk.apk build/NearTalk.apk.idsig; echo "Original signing certificate mismatch; do not distribute."; exit 3; }
fi
