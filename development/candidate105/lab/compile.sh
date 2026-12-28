set -euo pipefail
cd "$Z"
dst=$(mktemp -d "$Z/tmp/apk.XXXXXX")
cp -r stage/. "$dst/"
cd "$dst"
tools=$ANDROID_HOME/build-tools/35.0.0
sdkjar=$ANDROID_HOME/platforms/android-35/android.jar
# Only loopback. A synthetic ephemeral local certificate is used during validation.
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 1 -subj /CN=localhost -addext subjectAltName=IP:127.0.0.1 -keyout key.pem -out cert.pem 2>/dev/null
pin=$(openssl x509 -in cert.pem -outform DER|sha256sum|cut -d' ' -f1|tr a-f A-F)
sed -i "s/__HOST__/127.0.0.1/;s/__PIN__/$pin/;s/__NEXT_PIN__/$pin/" src/Main.java
mkdir classes dex
javac -proc:none --release 8 -encoding UTF-8 -classpath "$sdkjar:$NV_JAR" -d classes src/*.java
"$tools/d8" --release --min-api 26 --lib "$sdkjar" --output dex classes/app/neartalk/lab04/*.class "$NV_JAR"
"$tools/aapt" package -f -M AndroidManifest.xml -S res -A assets -I "$sdkjar" -F raw.apk
zip -qj raw.apk dex/*.dex
"$tools/zipalign" -f 4 raw.apk "$Z/NearTalk-106-lab-unsigned.apk"
"$tools/aapt" dump badging "$Z/NearTalk-106-lab-unsigned.apk" >info
head -1 info
unzip -oq "$Z/NearTalk-106-lab-unsigned.apk" 'assets/*' -d "$Z/apk"
