#!/usr/bin/env bash
set -euo pipefail
# Copies built plugin artifacts into an Obsidian vault for local QA.
#
# Usage:
#   export SLICK_MERMAID_VAULT=/path/to/your/VaultFolder
#   npm run vault:sync
#
# Then reload Slick Mermaid in Obsidian (or restart the app) so diagram JS
# changes in main.js are picked up.

ROOT="${SLICK_MERMAID_VAULT:-}"
if [[ -z "$ROOT" ]]; then
  echo "Set SLICK_MERMAID_VAULT to your vault root (directory that contains .obsidian)." >&2
  exit 1
fi

DEST="${ROOT%/}/.obsidian/plugins/slick-mermaid"
mkdir -p "$DEST"
cp -f main.js manifest.json styles.css "$DEST/"
echo "Synced plugin to $DEST"
