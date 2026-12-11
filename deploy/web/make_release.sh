#!/usr/bin/env bash
# Build everything the server needs into one folder: release/bf-web/
#   deploy/web/make_release.sh
# Run on the development Mac from anywhere. See SERVER_SETUP.md.
# The game art (work/assets, 3.5 GB) is NOT included; it is copied to the server separately.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
SRV="$ROOT/work/server-src/bf-private-server"
OUT="${OUT:-$ROOT/release/bf-web}"
PY="$ROOT/.venv/bin/python"

need() { [[ -e "$1" ]] || { echo "missing: $1 ($2)" >&2; exit 1; }; }
need "$PY" "python venv: python3 -m venv .venv && .venv/bin/pip install pycryptodome"
need "$SRV/server" "server source checkout"
need "$SRV/server/deploy/mst" "decoded tables"
need "$SRV/server/deploy/archive" "curated data (bf-private-server-data/archive)"
need "$ROOT/work/mst-keys.json" "recovered table keys"
need "$ROOT/work/assets/content" "game art"

echo "==> Generating client keys, schemas and table data"
"$PY" -I "$ROOT/scripts/gen_net_keys.py"
"$PY" -I "$ROOT/scripts/gen_field_maps.py"
"$PY" -I "$ROOT/scripts/build_webdata.py"
[[ -f "$ROOT/scripts/copy_apk_assets.py" ]] && "$PY" -I "$ROOT/scripts/copy_apk_assets.py"

echo "==> Building the web app"
(cd "$ROOT/webapp" && npm ci --silent && npm run build)

echo "==> Staging $OUT"
rm -rf "$OUT"
mkdir -p "$OUT/web/dist" "$OUT/web/webdata" "$OUT/server-build/prod" "$OUT/server-build/.vcpkg-downloads"
rsync -a --exclude '/data/' "$ROOT/webapp/dist/" "$OUT/web/dist/"
rsync -a "$ROOT/webapp/dist/data/" "$OUT/web/webdata/"

# Server build context (layout expected by prod/Dockerfile). Symlinked data folders are
# dereferenced so Docker COPY sees real files.
rsync -a --exclude '.git' --exclude '/out/' --exclude '/deploy/log/' --exclude '/deploy/game_content/' \
  --exclude '/deploy/gme.sqlite*' --exclude '/deploy/mst' --exclude '/deploy/archive' --exclude '/deploy/system' \
  --exclude '/deploy/balance/' --exclude '/packet-generator/target/' \
  "$SRV/server/" "$OUT/server-build/server/"
for d in mst archive system; do
  mkdir -p "$OUT/server-build/server/deploy/$d"
  rsync -aL "$SRV/server/deploy/$d/" "$OUT/server-build/server/deploy/$d/"
done
cp "$SRV/prod/Dockerfile" "$SRV/prod/config.json" "$OUT/server-build/prod/"
[[ -d "$SRV/.vcpkg-downloads" ]] && rsync -a "$SRV/.vcpkg-downloads/" "$OUT/server-build/.vcpkg-downloads/"

cp "$ROOT/deploy/web/compose.yaml" "$ROOT/deploy/web/Caddyfile" "$ROOT/deploy/web/install.sh" "$ROOT/deploy/web/fetch_assets.sh" "$OUT/"
cp "$ROOT/deploy/config.json" "$OUT/config.template.json"
# Starter pack (server balance overlay): presents queued when a new player finishes the tutorial.
mkdir -p "$OUT/balance/server"
cp "$ROOT/deploy/web/balance/server/starter.json" "$OUT/balance/server/starter.json"
# Authelia mode (AUTH_MODE=authelia): compose file, identity shim and the proxy examples.
mkdir -p "$OUT/authelia"
cp "$ROOT/deploy/web/compose.authelia.yaml" "$OUT/"
cp "$ROOT/deploy/authelia/shim.mjs" "$ROOT/deploy/authelia/Dockerfile" "$ROOT/deploy/authelia/README.md" "$ROOT/deploy/authelia/Caddyfile.example" "$ROOT/deploy/authelia/nginx.example.conf" "$ROOT/deploy/authelia/legacy.example.json" "$OUT/authelia/"
chmod +x "$OUT/install.sh" "$OUT/fetch_assets.sh"
git -C "$ROOT" rev-parse --short HEAD > "$OUT/VERSION" 2>/dev/null || date +%Y%m%d > "$OUT/VERSION"

du -sh "$OUT" | awk '{print "==> Release ready: " $2 " (" $1 ")"}'
cat <<EOF

Next (see SERVER_SETUP.md):
  rsync -az --info=progress2 $OUT/ root@YOUR_SERVER:/opt/bf/release/
  rsync -az --info=progress2 $ROOT/work/assets/content $ROOT/work/assets/mst root@YOUR_SERVER:/opt/bf/assets/
  ssh root@YOUR_SERVER /opt/bf/release/install.sh
EOF
