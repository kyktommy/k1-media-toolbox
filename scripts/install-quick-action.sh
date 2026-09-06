#!/bin/zsh
# Install the "Compress Image with k1" Finder Quick Action into ~/Library/Services.
set -e
PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
NAME="Compress Image with k1"
DEST="$HOME/Library/Services/$NAME.workflow/Contents"

mkdir -p "$DEST"
cp "$PROJECT_DIR/scripts/quick-action/Info.plist" "$DEST/Info.plist"
sed "s|__PROJECT_DIR__|$PROJECT_DIR|g" "$PROJECT_DIR/scripts/quick-action/document.wflow" > "$DEST/document.wflow"

# Services copied into ~/Library/Services start disabled (only visible under
# Quick Actions → Customize…). Enable it directly in the Services registry.
defaults write pbs NSServicesStatus -dict-add \
  "\"(null) - $NAME - runWorkflowAsService\"" \
  '{ presentation_modes = { ContextMenu = 1; FinderPreview = 1; ServicesMenu = 1; TouchBar = 0; }; }'

/System/Library/CoreServices/pbs -update 2>/dev/null || true
echo "Installed → $DEST"
echo "Finder → right-click image(s) → Quick Actions → Compress Image with k1"
