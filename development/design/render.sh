#!/usr/bin/env bash
# Build the same asset graph as build-ci.sh, without packaging or signing.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
service=$(realpath "${NT_SERVICE:-../service}")
test -f "$service/lab/release.cjs" || { echo "Build the isolated service with bash lab/bundle.sh first." >&2; exit 1; }
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
export TMPDIR="$work" NODE_PATH="$service/lab/node_modules${NODE_PATH:+:$NODE_PATH}" NT_SQLITE_44=1
export CHROME_BIN=${CHROME_BIN:-$(command -v google-chrome || command -v chromium)}
export NT_VISUAL_DIR=$(realpath -m "${NT_VISUAL_DIR:-build/visual}")
mkdir -p "$NT_VISUAL_DIR"
if [[ -n ${1:-} ]]; then
  assets=$(realpath "$1")
else
  mkdir -p "$work/src" "$work/assets"
  cp preview/full/Main.java "$work/src/"
  cp app/assets/{index.html,nine.css,nine.js,posts.js} "$work/assets/"
  node preview/full/assemble.cjs "$work/assets"
  node preview/radar/stage.cjs "$work"
  assets=$work/assets
fi
NT_VISUAL_ONLY=1 node preview/full/check.cjs "$assets" "$service/lab/release.cjs"
