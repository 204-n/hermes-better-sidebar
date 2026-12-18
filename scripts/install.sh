#!/usr/bin/env bash
# Install hermes-better-sidebar into the local Hermes Desktop plugin folder.
# Usage: bash scripts/install.sh [git-repo-url]
set -euo pipefail
REPO="${1:-https://github.com/204-n/hermes-better-sidebar.git}"
HERMES_HOME_DIR="${HERMES_HOME:-${LOCALAPPDATA:-$HOME/.hermes}/hermes}"
[ -d "$HOME/.hermes" ] && [ -z "${HERMES_HOME:-}" ] && [ -z "${LOCALAPPDATA:-}" ] && HERMES_HOME_DIR="$HOME/.hermes"
DEST="$HERMES_HOME_DIR/desktop-plugins/hermes-better-sidebar"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
git clone --depth 1 "$REPO" "$TMP/repo" >/dev/null
mkdir -p "$DEST"
cp "$TMP/repo/desktop/plugin.js" "$DEST/plugin.js"
echo "installed: $DEST/plugin.js"
