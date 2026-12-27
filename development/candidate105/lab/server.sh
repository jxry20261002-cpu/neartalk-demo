set -eu
cd "$Z/api/lab"
rev=${GITHUB_SHA:-7791729b06ecfbf91b64b6af7a1d6de7df186b57}
blob=$(git hash-object large.bin)
node_modules/.bin/esbuild server.cjs --define:process.env.OTA_REVISION="\"$rev\"" --define:process.env.OTA_BLOB="\"$blob\"" --loader:.html=text --loader:.txt=text --external:libsql --bundle --minify --charset=utf8 --platform=node --target=node24 --outfile="$Z/server105.cjs"
test "$(wc -c < "$Z/server105.cjs")" -le 524288
