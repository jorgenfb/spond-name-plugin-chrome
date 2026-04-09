#!/usr/bin/env bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIST_DIR="$ROOT_DIR/dist"
STAGING_DIR="$(mktemp -d)"
PACKAGE_NAME="${PACKAGE_NAME:-$(basename "$ROOT_DIR")}"

cleanup() {
  rm -rf "$STAGING_DIR"
}

trap cleanup EXIT

require_file() {
  local path="$1"

  if [[ ! -e "$ROOT_DIR/$path" ]]; then
    echo "Missing required path: $path" >&2
    exit 1
  fi
}

if ! command -v zip >/dev/null 2>&1; then
  echo "The 'zip' command is required to create the release archive." >&2
  exit 1
fi

MANIFEST_PATH="$ROOT_DIR/manifest.json"
require_file "manifest.json"

VERSION="$(sed -n 's/.*"version"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$MANIFEST_PATH" | head -n 1)"

if [[ -z "$VERSION" ]]; then
  echo "Could not read extension version from manifest.json" >&2
  exit 1
fi

INCLUDE_PATHS=(
  manifest.json
  content.css
  content.js
  games.js
  popup.css
  popup.html
  popup.js
  storage.js
  icons
)

for path in "${INCLUDE_PATHS[@]}"; do
  require_file "$path"
  cp -R "$ROOT_DIR/$path" "$STAGING_DIR/$path"
done

mkdir -p "$DIST_DIR"
OUTPUT_ZIP="$DIST_DIR/${PACKAGE_NAME}-${VERSION}.zip"
rm -f "$OUTPUT_ZIP"

(
  cd "$STAGING_DIR"
  zip -qr "$OUTPUT_ZIP" .
)

echo "Created release archive: $OUTPUT_ZIP"