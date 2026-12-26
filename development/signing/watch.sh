#!/usr/bin/env bash
# Start under a dedicated service manager on the initialized station only.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
test -f "${NT_AUTO_HOME:?}/state.json"
while true; do
  python3 -B auto.py once
  sleep 60
done
