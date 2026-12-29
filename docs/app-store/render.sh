#!/bin/sh
# Renders header.png and search-results.png; pass "guides" to outline the safe areas.
cd "$(dirname "$0")" || exit 1
out="${2:-.}"
shot() {
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless --hide-scrollbars --force-device-scale-factor=1 --force-color-profile=srgb \
    --user-data-dir="$(mktemp -d)" --window-size="$2" --screenshot="$out/$1.png" "file://$PWD/art.html#$1-$3" 2>/dev/null
}
shot header 3840,1646 "$1"
shot search-results 3840,2560 "$1"
