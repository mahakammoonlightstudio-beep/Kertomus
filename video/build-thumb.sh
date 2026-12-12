#!/usr/bin/env bash
# Build the YouTube thumbnail (1280x720) from a frame of the finished film.
# Nothing is generated: the picture is the real Writing screen, plus type.
#
#   bash video/build-thumb.sh
#
# Output: video/kertomus-thumb.png
set -euo pipefail

cd "$(dirname "$0")"
FRAME=.thumb-frame.png
OUT=kertomus-thumb.png
FILTER=.thumb-filter.txt

ffmpeg -hide_banner -v error -y -ss 24.6 -i kertomus-demo.mp4 -frames:v 1 "$FRAME"

cat > "$FILTER" <<'EOF'
[1:v]crop=900:865:420:215,scale=749:720,setsar=1[shot];
[0:v][shot]overlay=x=531:y=0[base];
[base]drawbox=x=531:y=0:w=4:h=720:color=0xE3AE43:t=fill,
drawtext=fontfile='C\:/Windows/Fonts/segoeuib.ttf':text='KERTUMUS  ·  31-SECOND DEMO':fontcolor=0xE3AE43:fontsize=20:x=56:y=112,
drawtext=fontfile='C\:/Windows/Fonts/georgiab.ttf':text='Chat.':fontcolor=0xF4ECDC:fontsize=76:x=52:y=150,
drawtext=fontfile='C\:/Windows/Fonts/georgiab.ttf':text='Agent.':fontcolor=0xF4ECDC:fontsize=76:x=52:y=234,
drawtext=fontfile='C\:/Windows/Fonts/georgiab.ttf':text='Writing.':fontcolor=0xF4ECDC:fontsize=76:x=52:y=318,
drawbox=x=56:y=430:w=120:h=5:color=0xE3AE43:t=fill,
drawtext=fontfile='C\:/Windows/Fonts/segoeui.ttf':text='One story. One window.':fontcolor=0xD9CDB8:fontsize=30:x=56:y=472,
drawtext=fontfile='C\:/Windows/Fonts/segoeuib.ttf':text='Free and open source':fontcolor=0xE3AE43:fontsize=24:x=56:y=552,
drawtext=fontfile='C\:/Windows/Fonts/segoeui.ttf':text='Windows · macOS · Linux':fontcolor=0x8C7F6C:fontsize=22:x=56:y=592
EOF

ffmpeg -hide_banner -v error -y \
  -f lavfi -i "color=c=0x15110d:s=1280x720:r=1:d=1" \
  -i "$FRAME" \
  -filter_complex "$(tr -d '\n' < "$FILTER")" \
  -frames:v 1 "$OUT"

rm -f "$FRAME" "$FILTER"
echo "done: $OUT"
