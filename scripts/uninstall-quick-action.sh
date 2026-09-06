#!/bin/zsh
# Remove the "Compress Image with k1" Finder Quick Action from ~/Library/Services.
set -e
DEST="$HOME/Library/Services/Compress Image with k1.workflow"

if [[ ! -d "$DEST" ]]; then
  echo "Not installed: $DEST"
  exit 0
fi

rm -rf "$DEST"
/System/Library/CoreServices/pbs -update 2>/dev/null || true
echo "Removed → $DEST"
