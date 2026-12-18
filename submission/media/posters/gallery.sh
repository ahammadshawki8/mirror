#!/bin/sh
# gallery.sh: renders the 3:2 Devpost gallery into ../gallery at 3600x2400
CH="/c/Program Files/Google/Chrome/Application/chrome.exe"
D=$(cd "$(dirname "$0")" && pwd -W)
G=$(cd "$(dirname "$0")/../gallery" && pwd -W)
shot() { # out page query
  "$CH" --headless=new --hide-scrollbars --force-device-scale-factor=2 --window-size=1800,1200 --virtual-time-budget=3000 --screenshot="$G/$1.png" "file:///$D/$2?$3" 2>/dev/null
}
enc() { node -e "console.log(new URLSearchParams(JSON.parse(process.argv[1])).toString())" "$1"; }
shot 01-cover cover.html ""
shot 05-hospital frame.html "$(enc '{"n":"Step 1","t":"Every hospital has its own site and its own agent","s":"Amber Hills in Amman: every waiting pair on one ring, and Kip ready in the side panel","u":"amber-hills.mirrorswap.workers.dev","img":"overview.png","h":"800"}')"
shot 06-register frame.html "$(enc '{"n":"Step 1","t":"Kip reads the report; code checks every value","s":"Names are removed before any model reads. The Mirror shows why this donor cannot give","u":"amber-hills.mirrorswap.workers.dev","img":"mirror.png","h":"800"}')"
shot 07-round frame.html "$(enc '{"n":"Step 2","t":"Four hospitals find swaps, privately","s":"Private set intersection: how many match, never who. 4 transplants alone, 10 together","u":"exchange.mirrorswap.workers.dev","img":"round.png","h":"800"}')"
shot 08-consent frame.html "$(enc '{"n":"Step 3","t":"Agent to agent, with consent","s":"Kip asks the Amber Hills policy agent about a donor, only after the visitor allows it","u":"exchange.mirrorswap.workers.dev","img":"crop-consent.png","h":"800"}')"
shot 09-declined frame.html "$(enc '{"n":"Step 3","t":"A hospital says no before anyone is promised","s":"Amber Hills declines on its own rule; the Exchange re-plans around it","u":"exchange.mirrorswap.workers.dev","img":"crop-declined.png","h":"800"}')"
shot 10-confirmed frame.html "$(enc '{"n":"Step 4","t":"Every hospital confirms, on its own site","s":"All say yes or nobody is promised. One surgery day and each kidney journey","u":"azulejo.mirrorswap.workers.dev","img":"crop-confirmed.png","h":"800"}')"
shot 11-family frame.html "$(enc '{"n":"Step 4","t":"The family hears it in their own language","s":"A private page in English, Arabic, Portuguese or Bangla that shows only their own progress","u":"amber-hills.mirrorswap.workers.dev/family.html","img":"crop-family.png","h":"800"}')"
shot 12-verify frame.html "$(enc '{"n":"Trust","t":"Anyone can re-run the decision","s":"Same input, same loops, same SHA-256 hash, in your own browser","u":"exchange.mirrorswap.workers.dev","img":"verify.png","h":"800"}')"
# posters: same layout, 100px more air above and below for 3:2
i=2; for p in 1-numbers 6-kip 2-flow 3-architecture 5-privacy 4-results; do
  sed 's#</head>#<style>html{width:1920px;height:1280px;overflow:hidden} html body{margin-top:100px;overflow:visible}</style></head>#' $p.html > g-$p.html
  case $p in 1-numbers) o=02-numbers;; 6-kip) o=03-kip;; 2-flow) o=04-flow;; 3-architecture) o=13-architecture;; 5-privacy) o=14-privacy;; 4-results) o=15-results;; esac
  "$CH" --headless=new --hide-scrollbars --force-device-scale-factor=1.875 --window-size=1920,1280 --virtual-time-budget=3000 --screenshot="$G/$o.png" "file:///$D/g-$p.html" 2>/dev/null
  rm g-$p.html
done
