#!/usr/bin/env bash
set -eu

for tool in docker sqlite3; do
    command -v "$tool" >/dev/null || { echo "Missing required command: $tool" >&2; exit 1; }
done

scripts_dir=$(cd "$(dirname "$0")" && pwd)
db="$scripts_dir/../work/server-src/bf-private-server/server/deploy/gme.sqlite"
sql="$scripts_dir/infinite_energy.sql"
[[ -f "$db" && -r "$sql" ]] || { echo "Missing game database or trigger SQL" >&2; exit 1; }

docker stop bf-server
# Restart on SQL failure as well, while preserving the sqlite3 exit status.
trap 'docker start bf-server || exit 1' EXIT
sqlite3 -bail "$db" < "$sql"
