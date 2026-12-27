#!/bin/bash
# Rebuild the unpublished local web draft with the same reviewed text as Android.
set -eu
cd "$(dirname "$0")"
test -s source/assets/sky.webp && test -s source/assets/radar.mp4 && test -s source/assets/sea.webp && test -s source/assets/people.webp || { echo 'Restore the four local media files from the website project archive.' >&2; exit 1; }
mkdir -p site deliver proof
cp ../privacy.txt ../terms.txt .
python3 content.py
python3 build.py
