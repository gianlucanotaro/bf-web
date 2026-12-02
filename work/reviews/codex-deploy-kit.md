Created the VPS deploy kit entirely under `deploy/`. No secrets were generated, and Docker, Git, and the APK build were never run.

- [compose.yaml](/Users/rsdf/code/bffffff/deploy/compose.yaml), [Caddyfile](/Users/rsdf/code/bffffff/deploy/Caddyfile), and [config.json](/Users/rsdf/code/bffffff/deploy/config.json) define the game and Caddy stack, private-CA HTTPS, and same-host HTTP downloads from read-only assets.
- [make_ca.sh](/Users/rsdf/code/bffffff/deploy/make_ca.sh), [bootstrap_vps.sh](/Users/rsdf/code/bffffff/deploy/bootstrap_vps.sh), and [ship.sh](/Users/rsdf/code/bffffff/deploy/ship.sh) cover certificate creation, VPS setup, and build and deployment. `ship.sh` adapts a temporary copy of the upstream Dockerfile for arm64 and keeps the reference tables baked into the image.
- [backup.sh](/Users/rsdf/code/bffffff/deploy/backup.sh) takes integrity-checked SQLite snapshots and retains them for 14 days. [README.md](/Users/rsdf/code/bffffff/deploy/README.md) covers deployment order, client installation, cron, updates, and troubleshooting.

Shell syntax, Compose YAML parsing, and the commented game config passed static checks. The Caddyfile was reviewed against the repo deployment guide and Caddy documentation.

**Assumptions to verify**

- The staged arm64 production image builds successfully.
- Caddy 2.10 validates on the VPS and serves TLS 1.2 discovery and plain HTTP downloads, including any double-slash paths the client emits.
- Both phones can boot, download and repair tables, log in, and maintain independent saves.
- Key-only SSH works after bootstrap, and a backup can be restored into a disposable save volume.