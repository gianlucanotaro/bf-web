#!/usr/bin/env bash
set -euo pipefail
umask 077

: "${VPS:?set VPS=deploy@your-host}"
: "${API_HOST:?set API_HOST to the short public DNS hostname}"
if [[ ${#API_HOST} -gt 19 || ! $API_HOST =~ ^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$ ]]; then
    echo "API_HOST must be a lowercase DNS hostname of at most 19 characters." >&2
    exit 1
fi

deploy_dir=$(cd "$(dirname "$0")" && pwd)
root=$(dirname "$deploy_dir")
repo="$root/work/server-src/bf-private-server"
openssl_bin=${OPENSSL:-openssl}
ssh_cmd=(ssh -o BatchMode=yes)

# Verify the leaf before the expensive build. The root is read locally only.
"$openssl_bin" verify -CAfile "$root/signing/bf-root-ca.pem" -purpose sslserver \
    -verify_hostname "$API_HOST" "$deploy_dir/tls/leaf.pem"
cmp -s <("$openssl_bin" pkey -in "$deploy_dir/tls/leaf.key" -pubout) \
    <("$openssl_bin" x509 -in "$deploy_dir/tls/leaf.pem" -noout -pubkey)
for dir in mst archive system; do
    [[ -d "$repo/server/deploy/$dir" ]] || { echo "Missing server/deploy/$dir" >&2; exit 1; }
done

"${ssh_cmd[@]}" -- "$VPS" 'test "$(uname -m)" = aarch64 && test -w /opt/bf/prod && docker info >/dev/null'
sync_assets=${SYNC_ASSETS:-0}
if [[ $sync_assets == 1 ]] || ! "${ssh_cmd[@]}" -- "$VPS" 'test -f /opt/bf/assets/.bf-upload-complete'; then
    sync_assets=1
    for dir in content mst; do
        [[ -d "$root/work/assets/$dir" ]] || { echo "Missing work/assets/$dir" >&2; exit 1; }
    done
fi

scratch=$(mktemp -d "$deploy_dir/.ship.XXXXXXXX")
trap 'rm -rf "$scratch"' EXIT
context="$scratch/context"
release="$scratch/release"
mkdir -p "$context/server" "$context/prod" "$context/.vcpkg-downloads" "$release/tls"

# Follow the repo build helper's context layout. Resolve links in the three
# baked data folders so Docker COPY also works with data staged via symlinks.
rsync -a --exclude .git --exclude /out/ --exclude /deploy/log/ \
    --exclude /deploy/game_content/ --exclude '/deploy/gme.sqlite*' \
    --exclude /deploy/mst --exclude /deploy/archive --exclude /deploy/system \
    --exclude /packet-generator/target/ --exclude /gimuserver/packets/all.hpp \
    --exclude /gimuserver/archive/archive.hpp \
    "$repo/server/" "$context/server/"
for dir in mst archive system; do
    mkdir -p "$context/server/deploy/$dir"
    rsync -aL "$repo/server/deploy/$dir/" "$context/server/deploy/$dir/"
done
if [[ -d "$repo/.vcpkg-downloads" ]]; then
    rsync -a "$repo/.vcpkg-downloads/" "$context/.vcpkg-downloads/"
fi
cp "$repo/prod/config.json" "$context/prod/config.json"

# Adapt the upstream production Dockerfile in staging. Keep the Release build
# and bake the reference tables as upstream does. Add the online backup CLI.
dockerfile="$repo/prod/Dockerfile"
grep -Fq -- '--triplet x64-linux-release' "$dockerfile"
grep -Fq -- 'DVCPKG_TARGET_TRIPLET=x64-linux-release' "$dockerfile"
grep -Fq -- 'ca-certificates tzdata' "$dockerfile"
sed -e 's/x64-linux-release/arm64-linux/g' \
    -e 's/ca-certificates tzdata/ca-certificates tzdata sqlite3/' \
    "$dockerfile" > "$context/prod/Dockerfile"

cp "$deploy_dir/compose.yaml" "$deploy_dir/Caddyfile" "$deploy_dir/backup.sh" "$release/"
install -m 0600 "$deploy_dir/tls/leaf.pem" "$deploy_dir/tls/leaf.key" "$release/tls/"
printf 'API_HOST=%s\n' "$API_HOST" > "$release/.env"
sed -e "s/API_HOST_PLACEHOLDER/$API_HOST/g" \
    -e "s/RESOURCE_HOST_PLACEHOLDER/$API_HOST/g" "$deploy_dir/config.json" > "$release/config.json"
# The game process runs as uid 10001 and reads the mounted config directly.
chmod 0644 "$release/config.json"

tag=bf-server:prod
docker buildx build --platform linux/arm64 --load \
    --build-arg "JOBS=${JOBS:-2}" -f "$context/prod/Dockerfile" -t "$tag" "$context"
[[ $(docker image inspect --format '{{.Os}}/{{.Architecture}}' "$tag") == linux/arm64 ]]
docker save "$tag" | "${ssh_cmd[@]}" -- "$VPS" 'docker load'

if [[ $sync_assets == 1 ]]; then
    "${ssh_cmd[@]}" -- "$VPS" 'rm -f /opt/bf/assets/.bf-upload-complete'
    rsync -rt --chmod=D755,F644 -e 'ssh -o BatchMode=yes' \
        "$root/work/assets/content" "$root/work/assets/mst" "$VPS:/opt/bf/assets/"
    "${ssh_cmd[@]}" -- "$VPS" 'touch /opt/bf/assets/.bf-upload-complete'
fi

# Upload only the runtime files and the leaf pair. Replace containers so new
# single-file mounts and renewed certificates take effect. Keep named volumes.
rsync -a -e 'ssh -o BatchMode=yes' "$release/" "$VPS:/opt/bf/prod/"
"${ssh_cmd[@]}" -- "$VPS" 'set -eu
    cd /opt/bf/prod
    docker compose config --quiet
    docker compose run --rm --no-deps caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
    docker compose up -d --force-recreate --wait --wait-timeout 120
    docker compose ps
'
