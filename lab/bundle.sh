#!/bin/bash
set -eu
cd lab
npm ci --ignore-scripts --no-audit --no-fund
node_modules/.bin/esbuild server.cjs --bundle --minify --charset=utf8 --platform=node --target=node24 --outfile=release.cjs
test "$(wc -c < release.cjs)" -le 524288
