#!/usr/bin/env bash
set -euo pipefail
if [[ $# == 0 ]]; then set -- verify; fi
exec python3 -B "$(dirname "$0")/auto.py" request "$@"
