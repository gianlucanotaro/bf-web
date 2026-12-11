#!/usr/bin/env bash
# Install or update the Brave Frontier web stack on a Linux server (run as root).
#   /opt/bf/release/install.sh
# Safe to re-run: keeps saves, certificates and the password; rebuilds the server image
# only when it is missing or REBUILD=1. Settings can be given as env vars:
#   WEB_HOST=bf.example.com  BF_USER=player  BF_PASSWORD=...  REBUILD=1  JOBS=2
#   AUTH_MODE=authelia PROXY_NETWORK=<docker network of your proxy>   (no bundled Caddy, no shared password: see deploy/authelia/README.md)
set -euo pipefail

REL="$(cd "$(dirname "$0")" && pwd)"
BASE=/opt/bf
WEB="$BASE/web"
ASSETS="$BASE/assets"
say() { printf '\n==> %s\n' "$*"; }
die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }

[[ $EUID -eq 0 ]] || die "run as root (sudo $0)"
[[ -f "$REL/compose.yaml" && -d "$REL/web/dist" && -d "$REL/server-build" ]] || die "run from the unpacked release folder"
FREE_GB=$(( $(df -Pk /opt | awk 'NR==2{print $4}') / 1024 / 1024 ))
if ! docker image inspect bf-server:prod >/dev/null 2>&1 && (( FREE_GB < 12 )); then
  die "only ${FREE_GB} GB free on /opt; the one-time server build needs ~12 GB"
fi
[[ -d "$ASSETS/content" && -d "$ASSETS/mst" ]] || die "game art missing: run $REL/fetch_assets.sh (or rsync work/assets/{content,mst} from the Mac to $ASSETS/)"

# --- Docker -------------------------------------------------------------------------------
if ! command -v docker >/dev/null || ! docker compose version >/dev/null 2>&1; then
  if command -v dnf >/dev/null; then
    say "Installing Docker CE (RHEL/Rocky/Alma repo)"
    dnf -y -q install dnf-plugins-core
    dnf config-manager --add-repo https://download.docker.com/linux/rhel/docker-ce.repo
    dnf -y -q install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  else
    say "Installing Docker (official convenience script)"
    curl -fsSL https://get.docker.com | sh
  fi
fi
systemctl enable --now docker >/dev/null 2>&1 || true

# --- Settings -----------------------------------------------------------------------------
mkdir -p "$WEB" "$BASE/balance" "$BASE/backups"
touch "$WEB/.env"
getenv() { grep -E "^$1=" "$WEB/.env" | tail -1 | cut -d= -f2- | sed "s/^'//; s/'$//" || true; }
WEB_HOST="${WEB_HOST:-$(getenv WEB_HOST)}"
if [[ -z "$WEB_HOST" ]]; then
  read -rp "Domain name pointing at this server (e.g. bf.example.com): " WEB_HOST
fi
[[ "$WEB_HOST" =~ ^[A-Za-z0-9.-]+$ ]] || die "invalid domain: $WEB_HOST"
AUTH_MODE="${AUTH_MODE:-$(getenv AUTH_MODE)}"
umask 077
if [[ "$AUTH_MODE" == authelia ]]; then
  # Authelia in front of everything (your proxy): no shared password. Players are told apart by their Authelia user.
  PROXY_NETWORK="${PROXY_NETWORK:-$(getenv PROXY_NETWORK)}"
  [[ -n "$PROXY_NETWORK" ]] || die "set PROXY_NETWORK to the Docker network your reverse proxy is on (docker network ls)"
  docker network inspect "$PROXY_NETWORK" >/dev/null 2>&1 || die "Docker network '$PROXY_NETWORK' not found"
  SHIM_SECRET="${SHIM_SECRET:-$(getenv SHIM_SECRET)}"
  [[ -n "$SHIM_SECRET" ]] || SHIM_SECRET="$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')"
  printf "WEB_HOST=%s\nAUTH_MODE=authelia\nPROXY_NETWORK=%s\nSHIM_SECRET=%s\n" "$WEB_HOST" "$PROXY_NETWORK" "$SHIM_SECRET" > "$WEB/.env"
else
  BF_USER="${BF_USER:-$(getenv BASIC_AUTH_USER)}"; BF_USER="${BF_USER:-player}"
  HASH="$(getenv BASIC_AUTH_HASH)"
  if [[ -z "$HASH" || -n "${BF_PASSWORD:-}" ]]; then
    if [[ -z "${BF_PASSWORD:-}" ]]; then
      read -rsp "Choose the site password (both players use it): " BF_PASSWORD; echo
      [[ ${#BF_PASSWORD} -ge 8 ]] || die "use at least 8 characters"
    fi
    HASH="$(docker run --rm caddy:2.10 caddy hash-password --plaintext "$BF_PASSWORD")"
  fi
  umask 077
  # Single quotes: Compose takes the bcrypt hash ($2a$...) literally.
  printf "WEB_HOST=%s\nBASIC_AUTH_USER=%s\nBASIC_AUTH_HASH='%s'\n" "$WEB_HOST" "$BF_USER" "$HASH" > "$WEB/.env"
fi
umask 022

# --- Files --------------------------------------------------------------------------------
say "Copying the web app and stack files to $WEB"
mkdir -p "$WEB/dist" "$WEB/webdata"
# New hashed bundles first, index.html last, so open pages keep working during an update.
cp -a "$REL/web/dist/." "$WEB/dist/"
cp -a "$REL/web/dist/index.html" "$WEB/dist/index.html"
rm -rf "$WEB/webdata" && cp -a "$REL/web/webdata" "$WEB/webdata"
cp "$REL/compose.yaml" "$REL/Caddyfile" "$WEB/"
if [[ "$AUTH_MODE" == authelia ]]; then
  [[ -f "$REL/compose.authelia.yaml" && -d "$REL/authelia" ]] || die "release is missing the Authelia files: rebuild it with deploy/web/make_release.sh"
  cp "$REL/compose.authelia.yaml" "$WEB/compose.yaml"
  mkdir -p "$WEB/authelia"
  cp "$REL/authelia/"* "$WEB/authelia/"
  # Pins for accounts made before Authelia (username -> device id). Kept if you already edited it.
  [[ -e "$WEB/authelia/legacy.json" ]] || echo '{}' > "$WEB/authelia/legacy.json"
  say "Building the identity shim"
  docker build -q -t bf-identity-shim:local "$WEB/authelia" >/dev/null
fi
# Starter pack: installed once. An edited /opt/bf/balance/server/starter.json is kept.
if [[ ! -e "$BASE/balance/server/starter.json" ]]; then
  [[ -f "$REL/balance/server/starter.json" ]] || die "release is missing balance/server/starter.json"
  install -d -m 755 "$BASE/balance/server"
  install -m 644 "$REL/balance/server/starter.json" "$BASE/balance/server/starter.json"
  echo "  installed the starter pack: $BASE/balance/server/starter.json"
fi
sed -e "s/API_HOST_PLACEHOLDER/$WEB_HOST/g" -e "s/RESOURCE_HOST_PLACEHOLDER/$WEB_HOST/g" \
  "$REL/config.template.json" > "$WEB/config.json"
chmod 644 "$WEB/config.json"
chmod -R a+rX "$WEB/dist" "$WEB/webdata" "$ASSETS"

# --- Server image -------------------------------------------------------------------------
# Default: download the prebuilt image from GitHub's registry (private; needs a one-time
# `docker login ghcr.io` with a read:packages token). Fallback / REBUILD=1: build locally.
IMAGE="${IMAGE:-ghcr.io/gianlucanotaro/bf-server:latest}"
if [[ "${REBUILD:-0}" != 1 && -n "$IMAGE" ]]; then
  say "Downloading the server image $IMAGE"
  if docker pull --platform "linux/$(uname -m | sed 's/x86_64/amd64/;s/aarch64/arm64/')" "$IMAGE"; then
    docker tag "$IMAGE" bf-server:prod
  elif docker image inspect bf-server:prod >/dev/null 2>&1; then
    echo "  pull failed; keeping the existing bf-server:prod image"
  else
    echo "  pull failed (not logged in? run: docker login ghcr.io -u <github-user>); building locally instead"
  fi
fi
if [[ "${REBUILD:-0}" == 1 ]] || ! docker image inspect bf-server:prod >/dev/null 2>&1; then
  case "$(uname -m)" in
    x86_64) TRIPLET=x64-linux-release ;;
    aarch64|arm64) TRIPLET=arm64-linux ;;
    *) die "unsupported CPU $(uname -m)" ;;
  esac
  MEM_GB=$(( $(awk '/MemTotal/ {print $2}' /proc/meminfo) / 1024 / 1024 ))
  JOBS="${JOBS:-$(( MEM_GB >= 8 ? 2 : 1 ))}"
  if (( MEM_GB < 6 )) && ! swapon --show | grep -q .; then
    say "Adding a 4 GB swap file (the C++ build needs memory)"
    fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
    grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  fi
  say "Building the game server image for $(uname -m) with $JOBS job(s) — this takes 30–90 minutes the first time"
  sed -e "s/x64-linux-release/$TRIPLET/g" -e "s#--mount=type=cache,target=/build#--mount=type=cache,id=bf-build-$TRIPLET,target=/build#" "$REL/server-build/prod/Dockerfile" > "$REL/server-build/prod/Dockerfile.local"
  DOCKER_BUILDKIT=1 docker build --build-arg "JOBS=$JOBS" -f "$REL/server-build/prod/Dockerfile.local" \
    -t bf-server:prod "$REL/server-build"
  say "Freeing build cache"
  docker builder prune -af >/dev/null || true
fi

# --- Firewall -----------------------------------------------------------------------------
if [[ "$AUTH_MODE" != authelia ]] && command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then
  ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null
fi
if [[ "$AUTH_MODE" != authelia ]] && command -v firewall-cmd >/dev/null && firewall-cmd --state >/dev/null 2>&1; then
  firewall-cmd -q --permanent --add-service=http --add-service=https && firewall-cmd -q --reload
fi
# SELinux (Rocky/RHEL): let containers read the bind-mounted folders.
if command -v selinuxenabled >/dev/null && selinuxenabled; then
  chcon -R -t container_file_t "$WEB" "$ASSETS" "$BASE/balance"
fi

# --- Start --------------------------------------------------------------------------------
say "Starting the stack"
cd "$WEB"
docker compose config --quiet
docker compose up -d --remove-orphans --wait --wait-timeout 180

# --- Nightly backup -----------------------------------------------------------------------
cat > "$BASE/backup.sh" <<'EOF'
#!/usr/bin/env bash
# Online SQLite backup of the save database, kept 14 days in /opt/bf/backups.
set -euo pipefail
ts=$(date +%Y%m%d-%H%M)
docker run --rm -v bf-web_bf-data:/data:ro -v /opt/bf/backups:/b alpine:3 sh -c \
  "apk add -q sqlite >/dev/null && sqlite3 /data/gme.sqlite \".backup /b/gme-$ts.sqlite\" && \
   sqlite3 /b/gme-$ts.sqlite 'PRAGMA integrity_check' | grep -qx ok && gzip /b/gme-$ts.sqlite"
find /opt/bf/backups -name 'gme-*.sqlite.gz' -mtime +14 -delete
EOF
chmod 755 "$BASE/backup.sh"
echo "17 4 * * * root $BASE/backup.sh >> $BASE/backups/backup.log 2>&1" > /etc/cron.d/bf-backup

# --- Check --------------------------------------------------------------------------------
if [[ "$AUTH_MODE" == authelia ]]; then
  say "Checking"
  sleep 3
  docker compose ps --format '  {{.Service}}: {{.State}} {{.Health}}'
  cat <<EOM

Done (Authelia mode). Next, in YOUR reverse proxy (see $WEB/authelia/README.md and the *.example files there):
  - serve the web client from      $WEB/dist     (everything that is not an API path)
  - serve the table data from      $WEB/webdata  at /data/*
  - send /whoami /dls /accounts /bf /content /mst to  identity-shim:8080  (the container is on the '$PROXY_NETWORK' network)
  - protect the host with Authelia and overwrite the Remote-* headers.
Existing players: put "authelia-username": "old-device-id" pairs in $WEB/authelia/legacy.json, then: cd $WEB && docker compose restart identity-shim
EOM
  exit 0
fi
say "Checking"
sleep 3
code=$(curl -s -o /dev/null -w '%{http_code}' --resolve "$WEB_HOST:443:127.0.0.1" -k "https://$WEB_HOST/" || true)
echo "  https://$WEB_HOST/ without password -> HTTP $code (401 = password protection works)"
docker compose ps --format '  {{.Service}}: {{.State}} {{.Health}}'
cat <<EOF

Done. Open https://$WEB_HOST/ on your phone, log in as '$BF_USER', then
"Add to Home Screen" (iPhone: Share menu; Android: Chrome menu → Install app).
If the certificate is not ready yet, check: cd $WEB && docker compose logs caddy
EOF
