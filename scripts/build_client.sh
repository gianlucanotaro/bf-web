#!/usr/bin/env bash
# Build a signed BF client pointed at our server.
#   scripts/build_client.sh HOST[:PORT] [--http | --root-ca PEM] [--cdn HOST]
# Output: build/bf-<host>.apk (signed with signing/bf-local.keystore).
# Uses scripts/repoint_apk.py on bfrevivedV25.apk (never modified), then zipalign -P 16 + apksigner.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BT="${BUILD_TOOLS:-$HOME/Library/Android/sdk/build-tools/36.1.0}"
KS="$ROOT/signing/bf-local.keystore"
PASS_FILE="$ROOT/signing/keystore.pass"
HOST="${1:?usage: build_client.sh HOST[:PORT] [--http | --root-ca PEM] [--cdn HOST]}"; shift
MODE=("$@"); [[ ${#MODE[@]} -eq 0 ]] && MODE=(--http)

[[ -f "$KS" && -f "$PASS_FILE" ]] || { echo "missing $KS or $PASS_FILE (see DEPLOY.md)" >&2; exit 1; }
SAFE="${HOST//[:\/]/_}"
OUT="$ROOT/build"; mkdir -p "$OUT"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT

"$ROOT/.venv/bin/python" -I "$ROOT/scripts/repoint_apk.py" \
    --apk "$ROOT/bfrevivedV25.apk" --out "$TMP/unsigned.apk" --host "$HOST" "${MODE[@]}"
"$BT/zipalign" -f -P 16 4 "$TMP/unsigned.apk" "$TMP/aligned.apk"
"$BT/zipalign" -c -P 16 4 "$TMP/aligned.apk"
"$BT/apksigner" sign --ks "$KS" --ks-key-alias bf-local --ks-pass "file:$PASS_FILE" \
    --out "$OUT/bf-$SAFE.apk" "$TMP/aligned.apk"
"$BT/apksigner" verify "$OUT/bf-$SAFE.apk"
echo "Signed: $OUT/bf-$SAFE.apk"
