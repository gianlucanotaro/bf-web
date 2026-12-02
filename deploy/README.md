# Brave Frontier VPS deployment

One Ubuntu 24.04 arm64 VPS runs the game and Caddy. Caddy publishes ports 80 and 443. The game listens on the private Compose network at `game:9960`. Player saves live in the `bf_bf-data` Docker volume.

## 1. Pick the VPS and hostname

Use a small arm64 instance for two players. A starting size is 2 vCPU, 4 GB RAM and 20 GB disk, including space for the ~3.5 GB downloads, images and backups. Pick a lowercase DNS name whose full API address fits the client's **19-character limit, including any `:port`**. This kit uses the standard ports and expects the bare hostname, such as `api.example.net`.

Point the DNS A record at the VPS. Publish an AAAA record only if the VPS is also reachable on IPv6. If using Cloudflare DNS, set the record to **DNS only**. Allow inbound TCP 22, 80 and 443 in the provider firewall.

## 2. Create the private CA and leaf on the Mac

Before running the script, add `deploy/tls/*.key` to your local ignore rules in `.gitignore`.

```bash
export API_HOST=api.example.net
./deploy/make_ca.sh
```

The root is an EC P-256 CA valid for about 20 years. Back up `signing/bf-root-ca.key` offline and keep its mode at 0600. The client pins `signing/bf-root-ca.pem`. The script reuses the root pair on future runs and generates `deploy/tls/leaf.pem` and `deploy/tls/leaf.key` with a DNS SAN for `API_HOST`. It uses the repo minting tool with OpenSSL 3.4+ and otherwise signs directly with OpenSSL. Only the leaf pair goes to the VPS.

## 3. Bootstrap the VPS

Copy `deploy/bootstrap_vps.sh` and the SSH **public** key you want for the `deploy` account to the VPS. From the provider's initial account with sudo or the console, run the following as root, substituting the paths you copied.

```bash
bash /tmp/bootstrap_vps.sh /tmp/deploy.pub
```

Keep the current session open and confirm a second session can log in as `deploy` before closing it. Bootstrap installs Docker Engine and Compose from Docker's apt repo, disables root and password SSH login, enables UFW and unattended upgrades, and creates the `/opt/bf` directories. The `deploy` user belongs to the Docker group, which grants root-equivalent access. Docker-published ports can bypass UFW filtering. Keep the provider firewall limited to the three published/admin ports.

[Docker Engine installation on Ubuntu](https://docs.docker.com/engine/install/ubuntu/)

## 4. Build, ship, and check the server

On the Mac, start Docker Desktop with Buildx available. Keep the source and game data in the locations below, then run:

```bash
export VPS=deploy@api.example.net
./deploy/ship.sh
```

The build context follows the upstream layout. It stages `server/`, `prod/` and `.vcpkg-downloads/` from `work/server-src/bf-private-server`. The temporary production Dockerfile uses the repo's local-build `arm64-linux` vcpkg triplet for both install and CMake, and adds the `sqlite3` CLI to the runtime. The production Dockerfile bakes the decoded tables and server fixtures from `server/deploy/{mst,archive,system}` into `/app/{mst,archive,system}`.

The first deployment rsyncs `work/assets/{content,mst}` to `/opt/bf/assets`. These are **client downloads**, including the wire-format MST parts. Compose mounts them read-only at `/app/game_content`. The repo's `prod/config.json` and `server/deploy/config.docker.json` both set `document_root` to `./game_content`. Drogon and the game controller serve the mounted files. Optional server overlays go in `/opt/bf/balance`.

`ship.sh` renders both host fields in the production config from `API_HOST`. In `/dls`, `public_host` becomes the API host and `resource_host` becomes the `resource` host in the encrypted SREE reply. Both values are bare DNS names, without scheme, port, or trailing slash. The client uses HTTPS for discovery and the API, and prepends `http://` to the download host. Caddy forwards plain HTTP only for the download routes and preserves the request path. The repo deployment guide reserves cleartext API access for legacy HTTP builds. Caddy uses explicit TLS with the installed leaf pair, allows TLS 1.2, and disables automatic certificates and redirects. The ship script runs Caddy's runtime validation before starting the stack.

[Caddy global options](https://caddyserver.com/docs/caddyfile/options) · [TLS directive](https://caddyserver.com/docs/caddyfile/directives/tls) · [Path matchers](https://caddyserver.com/docs/caddyfile/matchers)

Check discovery over TLS and try one file from each download tree. Discovery should return JSON containing `SREE`. Plain HTTP discovery should return 404. Use known existing paths if your asset layout differs.

```bash
curl -fsS --tlsv1.2 --tls-max 1.2 --cacert signing/bf-root-ca.pem "https://$API_HOST/dls"
curl -fsS -o /dev/null "http://$API_HOST/content/wallpaper/title5_logo.jpg"
curl -fsS -o /dev/null "http://$API_HOST/mst/Ver562_6Sv01F4z.dat"
curl -sS -o /dev/null -w '%{http_code}\n' "http://$API_HOST/dls"
```

## 5. Build and install the client

From the project root on the Mac, have the project's Python virtual environment, Android SDK Build Tools, and the `bf-local` APK signing keystore ready. The build script expects `signing/bf-local.keystore` and its password in `signing/keystore.pass`. Keep those files private. The default build-tools location is `~/Library/Android/sdk/build-tools/36.1.0`. Use `BUILD_TOOLS` to point at a different installation.

```bash
scripts/build_client.sh "$API_HOST" --root-ca signing/bf-root-ca.pem
```

The MST repair host defaults to the same hostname. Sideload `build/bf-$API_HOST.apk` on both phones and allow the Phone permission if prompted. Android requires removing an installed BF Revive build signed with a different key before installing this one. Record any transfer code you need before uninstalling, since uninstalling removes local app data. Use the same APK signing key for later updates.

## 6. Schedule backups

As `deploy` on the VPS, test `/opt/bf/prod/backup.sh` after the game has opened its database. Add this line once via `crontab -e` for a nightly run at 03:00 VPS time.

```cron
0 3 * * * /opt/bf/prod/backup.sh
```

The script takes an online SQLite snapshot as uid 10001 inside the running game container, verifies it with `PRAGMA integrity_check`, then writes a gzip archive to `/opt/bf/backups` and expires snapshots after 14 days. The raw snapshot briefly uses container tmpfs space. For restore, decompress and check the chosen snapshot, then follow the repo's restore procedure with the game stopped and volume `bf_bf-data`. The restored `gme.sqlite` needs owner 10001 and mode 0600. Remove old WAL and SHM sidecars before starting the game.

[Upstream restore procedure](../work/server-src/bf-private-server/docs/DEPLOYMENT.md#backups-and-restore)

## 7. Update

Back up the save, then rerun `ship.sh` with the same `VPS` and `API_HOST`. It rebuilds and reloads the image, recreates the services and keeps the named volumes. Expect a short interruption. Use `SYNC_ASSETS=1 ./deploy/ship.sh` when download files change. The asset sync adds or updates files and retains existing files for clients that still request old versions.

To renew the leaf, temporarily retrieve the existing root key, move the old leaf pair out of `deploy/tls/`, and rerun `make_ca.sh` and `ship.sh`. Keep the same root and hostname so the installed APKs continue to trust the new leaf. Replacing the root requires rebuilding and reinstalling the APKs.

## Troubleshooting

- **TLS error**. Verify DNS targets the VPS directly, the leaf SAN matches the client hostname, and both phone and server clocks are correct. Use the TLS 1.2 curl check above.
- **502 or failed health check**. On the VPS run `cd /opt/bf/prod && docker compose ps` and `docker compose logs --tail=100 game caddy`. Check for missing baked tables and confirm the rendered config is readable by uid 10001.
- **Download stalls**. Test the exact request path over plain HTTP. Check `/opt/bf/assets/{content,mst}`, the rendered `resource_host`, and the leaf/API and MST repair hostnames used in the client build. Match stalled table parts against the actual filenames on disk.
- **Build runs out of memory**. Try `JOBS=1` and give Docker Desktop more memory if dependency builds still fail. The compiler runs on the Mac.
- **Backup fails**. Check that `game` is running, `/data/gme.sqlite` exists, and there is enough tmpfs and host disk space.

## Assumptions to verify

- Build the staged production recipe on arm64. The repo uses `arm64-linux` for local builds, and this kit applies that triplet to the production Release build. The dependencies and final image still need a real build.
- Validate Caddy 2.10 on the VPS and confirm TLS 1.2 discovery and plain HTTP downloads, including any double-slash paths the client emits. The Caddyfile was checked against the upstream deployment guide and Caddy directive docs.
- Test both phones through boot, table download and repair, guest login, and independent saves. Confirm the staged assets cover the requested tables and content paths.
- Run bootstrap on the intended fresh VPS, verify key-only deploy SSH from a second session, and run a backup and restore drill against a disposable copy of the save.
