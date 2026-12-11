# DEPLOY (DRAFT) — self-hosting for 2 players

> **DRAFT.** Not yet tested end to end. Based on `work/server-src/bf-private-server/docs/DEPLOYMENT.md`, `prod/README.md`, `prod/compose.yaml`, `cdn-worker/README.md`.

## Web client (primary deployment)

Use the [web deployment kit](deploy/web/README.md) to run the browser client and game server on one VPS. Caddy serves the PWA and proxies the game API and downloads over HTTPS on one public hostname, with automatic Let's Encrypt certificates. To sign players in with Authelia (one Authelia user = one game account, no client change), use [deploy/authelia](deploy/authelia/README.md). The remaining instructions describe the legacy Android APK deployment.

## Pieces
| Piece | Where | Cost |
|---|---|---|
| Game API (C++/Drogon + SQLite) | one small Linux host, Docker Compose (`prod/compose.yaml`: `game` + `caddy`) | €0–4/mo |
| Game files (`content/` + `mst/`, ~3.5 GB) | Cloudflare R2 bucket + `bf-cdn` Worker (`cdn-worker/`) | free (R2 free tier 10 GB, no egress fees) |
| Backups | `bf-backup` Worker → R2 `bf-backups` | free |

## Resource estimate (2 players)
~1 vCPU, 1–2 GB RAM (the repo caps its test server at 1 CPU / 1.5 GB), ~5 GB disk (image, tables, archive, SQLite save of a few MB). CPU near idle: request/response HTTP, battles simulated on the phone.

## Host options
| Option | Pros | Cons |
|---|---|---|
| **Oracle Cloud Always Free ARM** (Ampere A1, up to 4 OCPU / 24 GB) | free, arm64 | sign-up/capacity can be fiddly; idle instances can be reclaimed |
| **Hetzner CAX11** (arm64, 2 vCPU / 4 GB, ~€4/mo) | reliable, arm64, simple | small monthly cost |
| Home Raspberry Pi 4/5 or Mac + Cloudflare Tunnel | no VPS | uptime depends on home; see Tunnel caveat |

**Recommendation: Hetzner CAX11** (or Oracle Free if you're happy to fight the sign-up). The repo's `docker/build.sh` uses vcpkg triplet `arm64-linux`, so an **arm64 host avoids cross-building**; `prod/Dockerfile` + `tools/build_prod_image.sh` builds `linux/amd64` instead (Rosetta emulation on Apple Silicon).

Tunnel caveat: in HTTPS mode the client pins a private root CA; Cloudflare's proxy/Tunnel presents its own certificate, which the client rejects. So the API host must terminate TLS itself ("DNS only" record) — or the APK is switched to plain-HTTP mode (see `work/APK_REPATCH.md`).

## Steps (outline)
1. **Host**: Ubuntu 24.04 arm64 VM; SSH keys, unprivileged deploy user, root/password login off, only 80/443 open; install Docker.
2. **DNS**: `api.<your-domain>` A record (**DNS only**) → VM; `cdn.<your-domain>` → `bf-cdn` Worker.
3. **TLS for the API** (HTTPS mode only): create your own root CA (`signing/bf-root-ca.pem`/`.key`, key offline; a new root means a new APK); `tools/mint_leaf_cert.sh api.<your-domain>` → `prod/tls/`. Keep TLS 1.2 enabled (client OpenSSL 1.1.0 has no TLS 1.3).
4. **Server image**: build on the arm64 host (or locally with `docker/build.sh` for arm64); copy `server/deploy/mst/`, `archive/` and `system/` into the build context; `docker build -f prod/Dockerfile -t bf-server:prod .`
5. **Config**: in `prod/config.json` set the public host and resource host returned by `/dls`; keep host names short (SREE ≤ 512 chars, `work/API.md`).
6. **Run**: `docker compose up -d game caddy` in `/opt/bf/prod`; check `curl http://api.<domain>/dls` returns `{"SREE":…}`.
7. **CDN**: `cd cdn-worker && npm ci`; create R2 bucket `bf-assets`; set your domain in the `wrangler.jsonc` files; deploy `bf-cdn`; upload `content/` + `mst/` once with `bf-asset-uploader` + `tools/upload_assets.py`, then delete the uploader Worker. Keep the CDN reachable over **plain HTTP** (asset loader hard-codes `http://`).
8. **Backups**: hourly SQLite online backup from a container as uid 10001, `PRAGMA integrity_check`, gzip, send via `bf-backup` (`cdn-worker/backup/`); token in a 0600 file. Restore: `docs/DEPLOYMENT.md#backups-and-restore`.

## Pointing the APK at your server
**Pending** — `scripts/repoint_apk.py` and `work/APK_REPATCH.md` are in progress. This APK is already patched (BF Revive), so the stock `tools/patch_apk.py` refuses it; the re-patch must rewrite the discovery host (`0x232711F`) and repair host (`0x23270E6`), and either swap the pinned root PEM (`0x2318F2F`) or switch to plain HTTP, then re-sign (needs Android SDK build-tools `zipalign`, `apksigner`, plus `keytool`). Install on both phones by sideloading the APK (not a browser "Add to Home screen"); allow the "Phone" permission on first launch.

## Not covered
In-app purchases, ads, Facebook login, push notifications.
