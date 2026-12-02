#!/usr/bin/env bash
set -euo pipefail
umask 077
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

cd /opt/bf/prod
backups=/opt/bf/backups
exec 9>"$backups/.backup.lock"
flock -n 9 || exit 0
stamp=$(date -u +%Y%m%dT%H%M%SZ)
partial=$(mktemp "$backups/.gme-$stamp.XXXXXXXX")
trap 'rm -f "$partial"' EXIT

# The image's bf user reads the live database through SQLite's backup API.
# Stage and verify the uncompressed snapshot in the container's /tmp.
docker compose exec -T --user 10001:10001 game bash -euo pipefail -c '
    test -s /data/gme.sqlite
    scratch=$(mktemp -d /tmp/bf-backup.XXXXXXXX)
    trap '\''rm -rf "$scratch"'\'' EXIT
    snapshot="$scratch/gme.sqlite"
    sqlite3 -batch -bail -readonly -cmd ".timeout 10000" /data/gme.sqlite ".backup $snapshot"
    result=$(sqlite3 -batch -bail -readonly "$snapshot" "PRAGMA integrity_check;")
    if [[ $result != ok ]]; then
        printf "Backup integrity_check failed: %s\n" "$result" >&2
        exit 1
    fi
    cat "$snapshot"
' | gzip -c > "$partial"

gzip -t "$partial"
mv "$partial" "$backups/gme-$stamp.sqlite.gz"
find "$backups" -maxdepth 1 -type f -name 'gme-????????T??????Z.sqlite.gz' -mmin +20159 -delete
echo "Saved $backups/gme-$stamp.sqlite.gz"
