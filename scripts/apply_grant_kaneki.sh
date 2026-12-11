#!/usr/bin/env bash
# Give every account 5 maxed Omni Ken Kaneki (scripts/grant_kaneki.sql). Stops bf-server, backs the database up, runs the SQL, starts it again.
set -eu
for tool in docker sqlite3; do command -v "$tool" >/dev/null || { echo "Missing required command: $tool" >&2; exit 1; }; done
root=$(cd "$(dirname "$0")/.." && pwd)
db="$root/work/server-src/bf-private-server/server/deploy/gme.sqlite"
sql="$root/scripts/grant_kaneki.sql"
[[ -f "$db" && -r "$sql" ]] || { echo "Missing game database or SQL" >&2; exit 1; }
docker stop bf-server >/dev/null
trap 'docker start bf-server >/dev/null || exit 1' EXIT
cp "$db" "$root/work/gme.sqlite.bak-before-kaneki"
sqlite3 -bail "$db" < "$sql"
echo "granted"
