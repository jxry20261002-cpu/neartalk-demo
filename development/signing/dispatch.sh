#!/usr/bin/env bash
set -euo pipefail
repo=jxry20261002-cpu/neartalk-signing
test "$(gh api repos/$repo --jq '.visibility')" = private
case "${1:-verify}" in
verify) gh workflow run sign.yml --repo "$repo" --ref main -f mode=verify -f source=b8a666be65da479cbb45079cd8f824a860124219 -f code=97 -f version=0.9.65 -f notes=验证专用 ;;
candidate)
  [[ "$2" =~ ^[a-f0-9]{40}$ && "$3" =~ ^[1-9][0-9]+$ && "$4" =~ ^0\.9\.[0-9]+$ && -n "$5" ]]
  gh workflow run sign.yml --repo "$repo" --ref main -f mode=candidate -f "source=$2" -f "code=$3" -f "version=$4" -f "notes=$5" ;;
*) exit 2;;
esac
