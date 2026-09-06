#!/bin/zsh
# Finder Quick Action body: ask for an output format, compress selected images
# via `k1 compress`, report with a notification. Receives selected paths as "$@".
export PATH="$HOME/.bun/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
cd "$(dirname "$0")/../.." || exit 1

format=$(osascript -e 'choose from list {"webp", "jpg", "png"} with title "Compress Image" with prompt "Output format (quality 85)" default items {"webp"}')
[[ -z "$format" || "$format" == "false" ]] && exit 0

if out=$(bun index.ts compress --format "$format" --quality 85 "$@" 2>&1); then
  osascript -e "display notification \"$out\" with title \"k1 · Compress Image\""
else
  osascript -e "display alert \"k1 · Compress Image failed\" message \"$out\" as critical"
fi
