#!/bin/sh
# contact sheet: sheet.sh <name> [cols x rows] [every-nth]
n=$1; grid=${2:-4x3}; every=${3:-10}
ffmpeg -loglevel error -y -i video/public/captures/$n.mp4 -vf "select='not(mod(n\,$every))',scale=640:-1,tile=$grid" -frames:v 1 video/capture/sheet-$n.png && echo video/capture/sheet-$n.png
