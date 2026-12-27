set -eu
cd "$Z/lab"
mkdir -p fixtures
ffmpeg -loglevel error -y -f lavfi -i 'testsrc2=size=720x540:rate=1' -frames:v 1 -q:v 2 -threads 1 fixtures/sample.jpg
ffmpeg -loglevel error -y -f lavfi -i 'sine=f=420:sample_rate=16000:duration=28' -ac 1 -b:a 24k -movflags +faststart fixtures/clip.m4a
wc -c fixtures/*
