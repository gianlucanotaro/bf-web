# Deploy the Brave Frontier web client

> **Start with [SERVER_SETUP.md](../../SERVER_SETUP.md)**: `make_release.sh` + `install.sh` automate everything below. This file documents the manual steps.

Run this stack on a VPS with Docker Engine and Compose. Point the public DNS name in `WEB_HOST` at the VPS and allow inbound TCP 80 and 443. Publish an AAAA record only if the VPS is reachable on IPv6. Caddy obtains and renews a Let's Encrypt certificate and redirects HTTP to HTTPS. The browser fetches the API, downloads and client tables over the same HTTPS origin. The APK kit's 19-character hostname limit, private CA, and plain-HTTP download setup do not apply.

## Build on your development machine

From the repository root, with the server source under `work/server-src/bf-private-server`, the extracted game assets under `work/assets`, and the existing Python virtual environment ready:

```sh
.venv/bin/python scripts/gen_net_keys.py
.venv/bin/python scripts/gen_field_maps.py
.venv/bin/python scripts/build_webdata.py
cd webapp
npm ci
npm run build
```

The table generator uses the existing PyCryptodome environment and local `work/mst-keys.json` and `work/mst-name-map.json`. It writes to `webapp/public/data`, which Vite copies into `dist/data`. The npm build runs `python3 ../scripts/make_icons.py` before TypeScript and Vite. If running Vite directly, generate the icons from the repository root with `python3 scripts/make_icons.py` first. The generated icons, tables and request keys are git-ignored.

Use the existing `bf-server:prod` image if available. For a fresh image, follow the existing kit's build-context layout described in its [server build section](../README.md#4-build-ship-and-check-the-server). Stage the upstream `prod/` and `server/` trees with actual files (dereference symlinks) under `server/deploy/{mst,archive,system}`, and include `.vcpkg-downloads/`. On arm64, apply the same triplet substitution used in [ship.sh](../ship.sh) to the staged Dockerfile. Build from that context for the VPS architecture. For example, for the arm64 recipe:

```sh
mkdir -p .vcpkg-downloads
sed 's/x64-linux-release/arm64-linux/g' prod/Dockerfile > prod/Dockerfile.arm64
docker buildx build --platform linux/arm64 --load -f prod/Dockerfile.arm64 -t bf-server:prod .
```

## Ship and start

Run the following from the repository root and substitute your SSH destination and public hostname. The SSH user needs access to Docker and write access to `/opt/bf/{web,assets,balance}`. The parent kit's [VPS bootstrap](../README.md#3-bootstrap-the-vps) can prepare a fresh Ubuntu VPS. After bootstrap, run `sudo install -d -o deploy -g deploy -m 0755 /opt/bf/web` once on the VPS.

```sh
VPS=deploy@bf.example.net
WEB_HOST=bf.example.net

ssh "$VPS" 'mkdir -p /opt/bf/web/dist /opt/bf/web/webdata /opt/bf/assets /opt/bf/balance'
docker save bf-server:prod | ssh "$VPS" 'docker load'
rsync -rt --chmod=D755,F644 work/assets/content work/assets/mst "$VPS:/opt/bf/assets/"
rsync -rt --chmod=D755,F644 --exclude='/data/' --exclude='/index.html' webapp/dist/ "$VPS:/opt/bf/web/dist/"
rsync -rt --chmod=D755,F644 webapp/dist/data/ "$VPS:/opt/bf/web/webdata/"
rsync -rt --chmod=F644 webapp/dist/index.html "$VPS:/opt/bf/web/dist/"
rsync -rt deploy/web/Caddyfile deploy/web/compose.yaml "$VPS:/opt/bf/web/"
ssh "$VPS" 'mkdir -p /opt/bf/balance/server && test -e /opt/bf/balance/server/starter.json' ||
  rsync -rt --chmod=F644 deploy/web/balance/server/starter.json "$VPS:/opt/bf/balance/server/"

sed -e "s/API_HOST_PLACEHOLDER/$WEB_HOST/g" \
    -e "s/RESOURCE_HOST_PLACEHOLDER/$WEB_HOST/g" deploy/config.json |
  ssh "$VPS" 'cat > /opt/bf/web/config.json && chmod 644 /opt/bf/web/config.json'
printf 'WEB_HOST=%s\n' "$WEB_HOST" | ssh "$VPS" 'cat > /opt/bf/web/.env'
```

The starter pack (`deploy/web/balance/server/starter.json`: 100 gems, 10,000 zel, three healing potions) is what a new player receives as presents when the web client finishes the tutorial; the web client claims them at once. It is copied only when the server has none, so an edited pack is kept. `make_release.sh` and `install.sh` do the same. Restart the game container after changing it.

On a VPS already running the APK kit, stop that stack before starting the web stack to free ports 80 and 443. The web stack creates its own save volume. To reuse the APK save, back it up first, then set the top-level `volumes.bf-data` in the VPS web Compose file to `{external: true, name: bf_bf-data}` and keep the APK game container stopped.

From `/opt/bf/web` on the VPS:

```sh
docker compose config --quiet
docker compose run --rm --no-deps caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
docker compose up -d --wait
docker compose logs --tail=100 caddy
```

The site is **private by default**: the Caddyfile requires HTTP basic auth, because the original game art must not be served publicly. Create a hash with `docker compose run --rm --no-deps caddy caddy hash-password`, then set `BASIC_AUTH_HASH=<hash>` (and optionally `BASIC_AUTH_USER`, default `player`) in `/opt/bf/web/.env` next to `WEB_HOST`, and run `docker compose up -d caddy`. Caddy will not start without a hash. Share the password only with the other player.

Open `https://<WEB_HOST>/` and confirm that the title screen can reach the game server. Check `/dls` for a discovery response and `/data/index.json` for the table index. Keep the Docker volumes across updates to preserve saves and certificate state. On subsequent web releases, upload the new hashed assets before replacing `dist/index.html` so the page can load its bundles throughout the update.

## Cache and install checks

Caddy revalidates the HTML, service worker, manifest and icons. Vite bundles with hashed filenames are immutable. The service worker tries the network first for navigation and serves the cached shell when the host is unreachable. It caches the shell's built JS and CSS and uses cache-first for same-origin `/assets/*`. Game art, client tables and API requests stay on the network, so launching the shell offline may show the app's connection error.

Chrome's Lighthouse PWA audit is deprecated. Open the deployed HTTPS site in Chrome and use DevTools **Application → Manifest** to inspect installability and icon previews. Confirm the worker is active under **Application → Service workers**, try installing from Chrome's menu, then toggle **Offline** and reload after a successful online visit. Older Lighthouse versions with a **Progressive Web App** category can still run that category. [Chrome installability audit](https://developer.chrome.com/docs/lighthouse/pwa/installable-manifest)
