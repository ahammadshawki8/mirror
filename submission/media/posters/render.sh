#!/bin/sh
# render.sh name...  -> ../posters-out/name.png at 2x
CH="/c/Program Files/Google/Chrome/Application/chrome.exe"
D=$(cd "$(dirname "$0")" && pwd -W)
mkdir -p ../png
for n in "$@"; do
  "$CH" --headless=new --hide-scrollbars --force-device-scale-factor=2 --window-size=1920,1080 --virtual-time-budget=3000 --screenshot="$D/../png/$n.png" "file:///$D/$n.html" 2>/dev/null
done
