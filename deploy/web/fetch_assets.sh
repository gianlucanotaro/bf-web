#!/usr/bin/env bash
# Download the game art straight onto the server (instead of rsyncing it from the Mac).
#   /opt/bf/release/fetch_assets.sh
# Source: the community preservation archive used by the decompfrontier project
# (assets.zip, ~3.3 GB → /opt/bf/assets/{content,mst}, ~3.5 GB).
# Needs ~7 GB free during extraction; the zip is deleted afterwards.
set -euo pipefail

URL="${ASSETS_URL:-https://pub-4d7a00307627488aa260526c1e97239f.r2.dev/assets.zip}"
DEST="${DEST:-/opt/bf/assets}"
TMP="${TMP:-/opt/bf/tmp}"
die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }

[[ $EUID -eq 0 ]] || die "run as root"
if ! command -v unzip >/dev/null; then
  if command -v dnf >/dev/null; then dnf install -y -q unzip curl; else apt-get update -qq && apt-get install -y -qq unzip curl >/dev/null; fi
fi
if [[ -d "$DEST/content" && -d "$DEST/mst" && -z "${FORCE:-}" ]]; then
  echo "$DEST already has content/ and mst/ (set FORCE=1 to re-download)."; exit 0
fi
mkdir -p "$DEST" "$TMP"

echo "==> Downloading $URL (resumable; rerun if interrupted)"
curl -fL -C - --retry 5 -o "$TMP/assets.zip" "$URL"

echo "==> Checking archive paths"
# Every entry must stay under assets/ (no absolute paths or ..); never trust archive paths blindly.
bad=$(unzip -Z1 "$TMP/assets.zip" | grep -vE '^assets/' | head -1 || true)
trav=$(unzip -Z1 "$TMP/assets.zip" | grep -E '(^/|(^|/)\.\.(/|$))' | head -1 || true)
[[ -z "$bad" && -z "$trav" ]] || die "unexpected path in archive: ${bad:-$trav}"

echo "==> Extracting to $DEST"
rm -rf "$TMP/x" && mkdir -p "$TMP/x"
unzip -q "$TMP/assets.zip" -d "$TMP/x"
find "$TMP/x" -type l -delete   # no symlinks from the archive
rm -rf "$DEST/content" "$DEST/mst"
mv "$TMP/x/assets/content" "$TMP/x/assets/mst" "$DEST/"
chmod -R a+rX "$DEST"
rm -rf "$TMP"
du -sh "$DEST" | awk '{print "==> Done: " $1 " in " $2}'
