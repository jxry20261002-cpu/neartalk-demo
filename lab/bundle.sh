#!/bin/bash
set -eu
cd lab
npm ci --ignore-scripts --no-audit --no-fund
node_modules/.bin/esbuild server.cjs --bundle --platform=node --target=node24 --outfile=release.cjs
