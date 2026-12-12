#!/usr/bin/env bash
# Render the Kertomus modes film from the raw screen recordings in video/.
#
# Three modes, 31.6 s, silent, 1920x1080: Chat, Agent, Writing, then a CTA card.
# Every frame comes from the recordings in this folder; nothing is generated.
#
# The Writing scene has two beats: the AI editor rephrases a paragraph and
# replaces it in one click, then the finished 268-word chapter is shown.
#
#   bash video/build-demo.sh
#
# Output:
#   video/kertomus-demo.mp4        1080p master
#   docs/kertomus-demo-720.mp4     light copy for the landing page
#   docs/kertomus-demo-poster.jpg  poster frame
set -euo pipefail

cd "$(dirname "$0")"
RAW1="2026-12-10 20-51-04.mp4"   # home, Chat mode
RAW2="2026-12-10 20-55-28.mp4"   # Agent mode, Writing board
RAW3="2026-12-12 21-57-32.mp4"   # Writing mode: rephrase, replace, chapter
WORK=".work"
mkdir -p "$WORK" ../docs

FONT_TITLE="C\\:/Windows/Fonts/georgiab.ttf"
FONT_SANS="C\\:/Windows/Fonts/segoeui.ttf"
FONT_BOLD="C\\:/Windows/Fonts/segoeuib.ttf"

# Clip in-points and lengths (seconds).
S1_IN=7.6;    S1_LEN=3.0     # intro, library
S2_IN=55.6;   S2_LEN=4.6     # Chat mode reply + tool popover
S3_IN=46.0;   S3_LEN=9.0     # Agent mode: thinking, tools, canon
S4_IN=13.0;   S4_LEN=8.5     # Writing: rephrase diff, Replace chapter, applied
S5_IN=58.0;   S5_LEN=0.4     # Writing: finished chapter (held 3.0 s longer)
S6_LEN=5.0                   # CTA card

# Cuts after 0.5 s crossfades.
O1=2.5
O2=6.6
O3=15.1
O4=23.1
O5=26.0
END=31.0

{
  echo "[0:v]trim=start=${S1_IN}:duration=${S1_LEN},setpts=PTS-STARTPTS,fps=30,scale=1920:1080,setsar=1[a0];"
  echo "[0:v]trim=start=${S2_IN}:duration=${S2_LEN},setpts=PTS-STARTPTS,fps=30,scale=1920:1080,setsar=1[a1];"
  echo "[1:v]trim=start=${S3_IN}:duration=${S3_LEN},setpts=PTS-STARTPTS,fps=30,scale=1920:1080,setsar=1[a2];"
  echo "[2:v]trim=start=${S4_IN}:duration=${S4_LEN},setpts=PTS-STARTPTS,fps=30,scale=1920:1080,setsar=1[a3];"
  echo "[2:v]trim=start=${S5_IN}:duration=${S5_LEN},setpts=PTS-STARTPTS,fps=30,scale=1920:1080,setsar=1,tpad=stop_mode=clone:stop_duration=3.0[a4];"
  echo "[3:v]trim=duration=${S6_LEN},setpts=PTS-STARTPTS,fps=30,setsar=1[a5];"
  echo "[a0][a1]xfade=transition=fade:duration=0.5:offset=${O1}[v1];"
  echo "[v1][a2]xfade=transition=fade:duration=0.5:offset=${O2}[v2];"
  echo "[v2][a3]xfade=transition=fade:duration=0.5:offset=${O3}[v3];"
  echo "[v3][a4]xfade=transition=fade:duration=0.5:offset=${O4}[v4];"
  echo "[v4][a5]xfade=transition=fade:duration=0.5:offset=${O5}[base];"
} > "$WORK/chain.txt"

# One lower-third caption: label / title / subline / window
write_text () {
  local label="$1" title="$2" sub="$3" from="$4" to="$5"
  local win="enable='between(t,${from},${to})'"
  cat <<EOF
drawtext=fontfile='${FONT_BOLD}':text='${label}':fontcolor=0xE3AE43:fontsize=24:x=96:y=48:${win},
drawtext=fontfile='${FONT_TITLE}':text='${title}':fontcolor=0xF4ECDC:fontsize=70:x=96:y=84:${win},
drawtext=fontfile='${FONT_SANS}':text='${sub}':fontcolor=0xD9CDB8:fontsize=30:x=96:y=170:${win},
EOF
}

# Mode chips, top right. Filled gold for the active mode.
chip () {
  local name="$1" x="$2" w="$3"
  echo "drawtext=fontfile='${FONT_BOLD}':text='${name}':fontcolor=0x8C7F6C:fontsize=22:x=${x}:y=46:enable='lt(t,26.5)',"
  echo "drawtext=fontfile='${FONT_BOLD}':text='${name}':fontcolor=0xE3AE43:fontsize=22:x=${x}:y=46:enable='between(t,${4},${5})',"
  echo "drawbox=x=${x}:y=76:w=${w}:h=3:color=0xE3AE43:t=fill:enable='between(t,${4},${5})',"
}

{
  echo "[base]"
  echo "drawbox=x=0:y=0:w=iw:h=215:color=0x15110d:t=fill:enable='lt(t,26.5)',"
  echo "drawbox=x=96:y=215:w=96:h=4:color=0xE3AE43:t=fill:enable='lt(t,26.5)',"
  chip "CHAT"   1424 56 2.7 6.7
  chip "AGENT"  1516 74 6.7 15.6
  chip "WRITING" 1620 88 15.6 26.0
  write_text "ONE STUDIO"        "Three modes."   "One story. One window. No tabs." 0.25 2.7
  write_text "01 / 03  ·  CHAT"  "Chat."          "Any model. Any language. Plain answers until you allow tools." 2.7 6.7
  write_text "02 / 03  ·  AGENT" "Agent."         "It reads your Story Bible with tools, then answers." 6.7 15.6
  write_text "03 / 03  ·  WRITING" "Writing."     "Ask the AI editor to rephrase. Replace the paragraph in one click." 15.6 23.6
  write_text "03 / 03  ·  WRITING" "Your chapter." "268 words. Your voice. You keep the final say." 23.6 26.0

  # Progress bar: one short step per half second, so it fills as the film plays.
  echo "drawbox=x=0:y=1072:w=iw:h=8:color=0x2A2118:t=fill:enable='lt(t,26.5)',"
  for i in $(seq 0 65); do
    local_start=$(awk -v i="$i" 'BEGIN{printf "%.2f", i*31.0/66}')
    echo "drawbox=x=$((i*1920/66)):y=1072:w=32:h=8:color=0xE3AE43:t=fill:enable='gte(t,${local_start})*lt(t,26.5)',"
  done

  echo "drawtext=fontfile='${FONT_TITLE}':text='Kertomus':fontcolor=0xF4ECDC:fontsize=96:x=(w-text_w)/2:y=336:enable='between(t,26.6,31.1)',"
  echo "drawbox=x=(iw-120)/2:y=480:w=120:h=4:color=0xE3AE43:t=fill:enable='between(t,26.6,31.1)',"
  echo "drawtext=fontfile='${FONT_SANS}':text='Chat. Agent. Writing. One story.':fontcolor=0xF4ECDC:fontsize=36:x=(w-text_w)/2:y=532:enable='between(t,26.6,31.1)',"
  echo "drawtext=fontfile='${FONT_BOLD}':text='Free and open source  ·  Windows  ·  macOS  ·  Linux':fontcolor=0xE3AE43:fontsize=24:x=(w-text_w)/2:y=606:enable='between(t,26.6,31.1)',"
  echo "drawtext=fontfile='${FONT_SANS}':text='Try it at mahakammoonlightstudio-beep.github.io/Kertomus':fontcolor=0xD9CDB8:fontsize=24:x=(w-text_w)/2:y=660:enable='between(t,26.6,31.1)',"
  echo "fade=t=in:st=0:d=0.35,fade=t=out:st=30.3:d=0.7,format=yuv420p[out]"
} > "$WORK/captions.txt"

printf '%s\n' "$(cat "$WORK/chain.txt") $(cat "$WORK/captions.txt")" > "$WORK/filter.txt"

ffmpeg -hide_banner -v error -y \
  -i "$RAW1" -i "$RAW2" -i "$RAW3" \
  -f lavfi -i "color=c=0x15110d:s=1920x1080:r=30:d=${S6_LEN}" \
  -filter_complex "$(cat "$WORK/filter.txt")" -map "[out]" -an \
  -c:v libx264 -preset slow -crf 20 -movflags +faststart \
  kertomus-demo.mp4

ffmpeg -hide_banner -v error -y -i kertomus-demo.mp4 \
  -vf "scale=1280:720" -an -c:v libx264 -preset slow -crf 26 -movflags +faststart \
  ../docs/kertomus-demo-720.mp4

ffmpeg -hide_banner -v error -y -ss 25.0 -i kertomus-demo.mp4 -frames:v 1 -q:v 3 \
  ../docs/kertomus-demo-poster.jpg

echo "done: $(du -h kertomus-demo.mp4 ../docs/kertomus-demo-720.mp4 | awk '{printf "%s ", $1}')"
