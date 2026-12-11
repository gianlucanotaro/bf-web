# Running Brave Frontier (web) on your server

The result: `https://your-domain/` serves the game as an installable web app (PWA), protected by one shared password for the two players. Everything runs on one Linux server in Docker: the game server (saves in SQLite), and Caddy (HTTPS certificate, web app, game files).

Three steps: **pack on the Mac → copy to the server → run `install.sh`**. Updates use the same three steps.

---

## What you need

| | |
|---|---|
| **Server** | Ubuntu 22.04/24.04, Debian 12, or Rocky/Alma/RHEL 9, x86_64 **or** ARM64. 2 vCPU, **4 GB RAM** (on x86_64 with 4 GB the installer adds a 4 GB swap file and builds with one job: expect 1.5–3 h once), **25 GB free disk** (art 3.5 GB + one-time build ~10 GB; the download needs ~7 GB extra while unpacking). |
| **Domain** | A domain or subdomain (e.g. `bf.example.com`) with an **A record** pointing at the server's IP. Any length. |
| **Ports** | 80 and 443 open to the internet (Let's Encrypt needs port 80). Port 22 for SSH. |
| **Access** | SSH as `root` (or a user with `sudo`). |
| **On the Mac** | This repo with its local working data (`work/assets`, `work/server-src`, `work/mst-keys.json`, `.venv`), Node 22, `rsync`. |

Typical cheap fits: Hetzner CAX11/CX22, an Oracle Cloud free ARM VM, or any 4 GB VPS.

> **Keep it private.** The game art is the original game's. The installer always turns on password protection; don't remove it or share the URL publicly.

---

## 1. Pack the release (on the Mac)

```sh
cd ~/code/bffffff
deploy/web/make_release.sh
```

This builds the web app and table data and writes **`release/bf-web/`** (~320 MB): the web app, the server's source and data for building, `compose.yaml`, `Caddyfile`, `install.sh`. The game art (`work/assets`, 3.5 GB) is copied separately in step 2.

## 2. Copy to the server

Replace `SERVER` with your server's IP or name:

```sh
SERVER=root@203.0.113.10
ssh $SERVER 'mkdir -p /opt/bf/release /opt/bf/assets'
rsync -az --delete --info=progress2 release/bf-web/ $SERVER:/opt/bf/release/
```

Then get the **game art** (3.5 GB) onto the server, first time only. Pick one:

- **A. Server downloads it itself (recommended, fastest):**
  ```sh
  ssh $SERVER /opt/bf/release/fetch_assets.sh
  ```
  It downloads the community archive (3.3 GB, resumable), checks it and unpacks it to `/opt/bf/assets`. It needs ~7 GB free while unpacking.
- **B. Copy it from the Mac** (if the archive is ever offline; slow on a home upload):
  ```sh
  rsync -az --info=progress2 work/assets/content work/assets/mst $SERVER:/opt/bf/assets/
  ```
  This is resumable: if it's interrupted, run the same line again.

The players never download or install art themselves: their browsers load it from your server as they play.

**Optional: skip the 30–90 min server build (ARM64 servers only).** If the server's CPU is ARM64 (`ssh $SERVER uname -m` prints `aarch64`), you can copy the server image you built and tested on the Mac instead:
```sh
docker save bf-server:prod | gzip | ssh $SERVER 'gunzip | docker load'
```
`install.sh` then finds the image and doesn't rebuild. On x86_64 servers, let `install.sh` build it.

## Server image (built on the Mac, downloaded by the server)

The game server is compiled on the Mac and stored privately in GitHub's container registry, so the server never builds it:

```sh
gh auth refresh -s write:packages,read:packages   # once, on the Mac
deploy/web/publish_image.sh                       # after make_release.sh; ~1 h the first time
```

On the server, log Docker into GitHub **once** with a token that has only `read:packages` (create it at https://github.com/settings/tokens/new):

```sh
ssh -t $SERVER 'sudo docker login ghcr.io -u <your-github-user>'
```

`install.sh` then downloads `ghcr.io/<user>/bf-server:latest`. If the download fails it falls back to building on the server.

## 3. Install (on the server)

```sh
ssh root@203.0.113.10
/opt/bf/release/install.sh
```

It asks for:
- **the domain** (e.g. `bf.example.com`)
- **a password** (8+ characters; both players use it, with the username `player`)

Then it:
1. installs Docker if it's missing,
2. copies the web app to `/opt/bf/web`,
3. **builds the game server image for the server's CPU**. This takes 30–90 minutes the first time only.
4. starts everything, gets the HTTPS certificate,
5. sets up a nightly save backup (`/opt/bf/backups`, kept 14 days),
6. checks that the site answers and asks for the password.

Non-interactive alternative:
```sh
WEB_HOST=bf.example.com BF_PASSWORD='choose-something-long' /opt/bf/release/install.sh
```

## 4. Play

Open `https://bf.example.com/` on the phone, log in (`player` + your password), then install it:
- **iPhone (Safari):** Share → *Add to Home Screen*
- **Android (Chrome):** ⋮ menu → *Install app*

Each phone/browser gets its own account automatically. The game keeps your account by a device id stored in the browser. Clearing the browser data starts a new account.

---

## Using Authelia instead of the shared password

If the server already runs a reverse proxy protected by [Authelia](https://www.authelia.com/), use that for login instead of the shared password. Each Authelia user gets their own game account, the same on every phone. Nothing changes in the web app or the game server: a tiny identity shim (`authelia/shim.mjs` in the release) swaps the browser's random device id for one derived from the signed-in user. Details, limits and the proxy examples are in `deploy/authelia/README.md` (copied to `/opt/bf/web/authelia/`).

**1. Install in Authelia mode** (instead of step 3). Find the Docker network your proxy container is on (`docker network ls`, `docker inspect <proxy-container>`), then:

```sh
ssh $SERVER 'AUTH_MODE=authelia WEB_HOST=bf.example.com PROXY_NETWORK=<proxy-network> /opt/bf/release/install.sh'
```

This starts only the game server and the identity shim (no bundled Caddy, nothing published on ports 80/443), copies the web app to `/opt/bf/web/dist` and the table data to `/opt/bf/web/webdata`, and creates a secret in `/opt/bf/web/.env` (`SHIM_SECRET`). **Keep that secret**: changing it gives every user a new account. Back up `/opt/bf/web/.env` with the saves.

**2. Add the site to your proxy.** Copy the matching example from `/opt/bf/web/authelia/` (`Caddyfile.example` or `nginx.example.conf`; for Traefik use the same routes with Authelia's forward-auth middleware) and change the host names. The routes are:

| Path | Goes to |
|---|---|
| `/whoami`, `/dls`, `/accounts/*`, `/bf/*`, `/content/*`, `/mst/*`, `//content/*`, `//mst/*` | `identity-shim:8080` (through Authelia) |
| `/data/*` | the folder `/opt/bf/web/webdata` |
| everything else | the folder `/opt/bf/web/dist` (single-page app: unknown paths serve `index.html`) |

If your proxy runs in a container, mount `/opt/bf/web/dist` and `/opt/bf/web/webdata` into it at the paths in the example, with read-only access. The whole host must be behind Authelia, and the proxy **must overwrite the `Remote-*` headers** with Authelia's answers (the examples do). Anyone who can reach the shim directly could otherwise sign in as any user. The `bf-web` network of the game is private: do not publish the game port.

**3. Check.** Signed in through the proxy, `https://bf.example.com/whoami` returns `{"user":"<your Authelia username>"}`. Then open the site and play. A second device signed in as the same user opens the same account.

**4. Existing players.** Accounts made before Authelia used a random device id stored in the browser (`bf.deviceId` in the browser's local storage). To keep an account, add `"<authelia username>": "<that device id>"` to `/opt/bf/web/authelia/legacy.json`, then `cd /opt/bf/web && docker compose restart identity-shim`. People without an entry get a new account.

**Updating** works as before (steps in "Updating"); pass `AUTH_MODE=authelia PROXY_NETWORK=...` again, or leave them out and the installer reads them from `/opt/bf/web/.env`.

## Updating

After new commits on the Mac:

```sh
deploy/web/make_release.sh
rsync -az --delete release/bf-web/ $SERVER:/opt/bf/release/
ssh $SERVER /opt/bf/release/install.sh          # keeps domain, password, saves
```

The server image is only rebuilt when it's missing. After changes to the **game server** itself (`work/server-src`), force it:

```sh
ssh $SERVER 'REBUILD=1 /opt/bf/release/install.sh'
```

Change the password: `ssh $SERVER 'BF_PASSWORD=new-password /opt/bf/release/install.sh'`.

## Day-to-day commands (on the server)

```sh
cd /opt/bf/web
docker compose ps                    # status
docker compose logs -f game          # game server log
docker compose logs -f caddy         # web/HTTPS log
docker compose restart               # restart everything
/opt/bf/backup.sh                    # backup now
ls -lh /opt/bf/backups               # backups
```

**Restore a backup** (stops the game for a moment):
```sh
cd /opt/bf/web && docker compose stop game
gunzip -c /opt/bf/backups/gme-YYYYMMDD-HHMM.sqlite.gz > /tmp/gme.sqlite
docker run --rm -v bf-web_bf-data:/data -v /tmp:/b alpine sh -c 'cp /b/gme.sqlite /data/gme.sqlite && chown 10001:10001 /data/gme.sqlite && rm -f /data/gme.sqlite-wal /data/gme.sqlite-shm'
docker compose start game
```

## Where things live

| Path | What |
|---|---|
| `/opt/bf/release/` | the uploaded release (input for `install.sh`) |
| `/opt/bf/web/` | running stack: `compose.yaml`, `Caddyfile`, `config.json`, `.env` (domain + password hash), `dist/` (web app), `webdata/` (tables) |
| `/opt/bf/assets/` | game art (`content/`, `mst/`) |
| `/opt/bf/backups/` | nightly save backups |
| Docker volume `bf-web_bf-data` | the live save database |
| Docker volume `bf-web_caddy-data` | HTTPS certificates |

## Troubleshooting

| Symptom | Fix |
|---|---|
| Browser shows a certificate error right after install | DNS not pointing at the server yet, or port 80 blocked. Check `dig +short bf.example.com` and the provider's firewall, then `docker compose restart caddy` and look at `docker compose logs caddy`. |
| Title screen says the server is unreachable | `docker compose ps`: is `game` healthy? Check `docker compose logs game`. |
| Image build is killed / "Killed signal" | Not enough RAM: `JOBS=1 REBUILD=1 /opt/bf/release/install.sh` (the installer adds swap on small servers). |
| Black/missing images | The art (step 2) is incomplete. Rerun `fetch_assets.sh` with `FORCE=1`, or rerun the rsync. |
| `install.sh` says "game art missing" | Do step 2's art part (A or B). |
| Port 80/443 already in use | Another web server is running on the box; stop it (`systemctl stop nginx apache2`). |

## Notes

- **Cost/resources for 2 players:** idle CPU, ~300 MB RAM in use after the build, ~5 GB disk.
- **Older notes:** `deploy/web/README.md` (manual steps behind these scripts) and `DEPLOY.md`/`deploy/` (the earlier Android-APK route, not needed for the web app).
