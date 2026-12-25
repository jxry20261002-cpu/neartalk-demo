#!/usr/bin/env bash
# No release credentials. Throwaway application data, no signature or uploads.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
out=${1:?provide an empty absolute output directory}
[[ "$out" = /* && ! -e "$out" ]]
sdk=${ANDROID_HOME:-${ANDROID_SDK_ROOT:?set ANDROID_HOME}}
tools=$sdk/build-tools/35.0.0
sdkjar=$sdk/platforms/android-35/android.jar
mkdir -p "$out"/{src,classes,dex,assets,res}
if [[ -n ${NV_JAR:-} ]]; then
  cp "$NV_JAR" "$out/nv.jar"
else
  curl -fsSL --retry 3 --max-time 60 https://repo.maven.apache.org/maven2/com/neovisionaries/nv-websocket-client/2.14/nv-websocket-client-2.14.jar -o "$out/nv.jar"
fi
echo "eed0fb6f5ef5db17d087039f1e829cfe827363b2863265258a96f0ed323313b7  $out/nv.jar" | sha256sum -c
cp preview/multi/{UpdateBridge,UpdateFileProvider,BlockUpdate}.java preview/full/{Main,NoticeState,DraftVault}.java "$out/src/"
cp preview/full/AndroidManifest.xml "$out/"
cp -r app/res/{drawable,values} "$out/res/"
cp app/assets/{index.html,nine.css,nine.js,posts.js} preview/full/Apache-2.0.txt "$out/assets/"
echo 'nv-websocket-client 2.14, Copyright Takahiko Kawasaki, Apache License 2.0' > "$out/assets/NOTICE.txt"
node preview/full/assemble.cjs "$out/assets"
sed -i "s/__NEXT_PIN__//;s/__HOST__/127.0.0.1/;s/__PIN__/$(printf '%064d' 0)/" "$out/src/Main.java"
openssl rand 32 > "$out/assets/lab-update.bin"
node preview/radar/stage.cjs "$out"
for f in "$out"/assets/*.js; do node --check "$f"; done
javac --release 8 -encoding UTF-8 -classpath "$sdkjar:$out/nv.jar" -d "$out/classes" "$out"/src/*.java
"$tools/d8" --release --min-api 26 --lib "$sdkjar" --output "$out/dex" "$out/classes"/app/neartalk/lab04/*.class "$out/nv.jar"
"$tools/aapt" package -f -M "$out/AndroidManifest.xml" -S "$out/res" -A "$out/assets" -I "$sdkjar" -F "$out/raw.apk"
zip -qj "$out/raw.apk" "$out/dex/"*.dex
"$tools/zipalign" -f 4 "$out/raw.apk" "$out/verify.apk"
"$tools/zipalign" -c 4 "$out/verify.apk"
"$tools/aapt" dump badging "$out/verify.apk" > "$out/badging"
grep -E "^package: name='app.neartalk.lab04' versionCode='[0-9]+' versionName='[0-9.]+'.*" "$out/badging"
unzip -q "$out/verify.apk" 'assets/*' -d "$out/apk"
diff -qr "$out/assets" "$out/apk/assets"
javac -encoding UTF-8 -d "$out/check" preview/multi/BlockUpdate.java preview/full/tests/BlockTest.java
javac -encoding UTF-8 -d "$out/check" preview/full/NoticeState.java preview/full/tests/NoticeTest.java
java -cp "$out/check" app.neartalk.lab04.NoticeTest
node transfer.cjs "$out"
