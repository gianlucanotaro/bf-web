#!/usr/bin/env bash
# Seed test items for ONE account (by its summoner name) so the item wire tests have something to use.
# Stops bf-server, backs the database up, inserts rows, starts the server again. Local testing only.
set -eu
[[ $# -ge 1 && $# -le 2 ]] || { echo "usage: $0 <summoner-name> [item:count,item:count]" >&2; exit 2; }
name=$1
extra=${2:-}
# Optional extra materials ("item:count,..."): digits only, so they can go into the SQL as-is.
extra_sql=""
if [[ -n "$extra" ]]; then
    [[ "$extra" =~ ^[0-9]+:[0-9]+(,[0-9]+:[0-9]+)*$ ]] || { echo "bad materials list" >&2; exit 2; }
    IFS=, read -ra parts <<< "$extra"
    for p in "${parts[@]}"; do extra_sql+="INSERT INTO seed VALUES (${p%%:*},1,${p##*:});"$'\n'; done
fi
for tool in docker sqlite3; do command -v "$tool" >/dev/null || { echo "Missing $tool" >&2; exit 1; }; done
root=$(cd "$(dirname "$0")/.." && pwd)
db="$root/work/server-src/bf-private-server/server/deploy/gme.sqlite"
[[ -f "$db" ]] || { echo "Missing database" >&2; exit 1; }
docker stop bf-server >/dev/null
trap 'docker start bf-server >/dev/null || exit 1' EXIT
cp "$db" "$root/work/gme.sqlite.bak-before-seed-items"
sqlite3 -bail "$db" <<SQL
BEGIN IMMEDIATE;
CREATE TEMP TABLE seed(item_id INTEGER, copies INTEGER, num INTEGER);
-- spheres (one row per copy), battle potions, a sell item and the Mooncake recipe's materials.
INSERT INTO seed VALUES (30000,2,1),(31000,1,1),(20000,1,20),(20400,1,5),(10000,1,30),(800010,1,2),(800011,1,2),(800014,1,2),(800015,1,1);
${extra_sql}
INSERT INTO user_items(user_id,item_id,item_num)
  SELECT u.id, s.item_id, s.copies*s.num FROM user_info u, seed s WHERE u.username='$name'
  ON CONFLICT(user_id,item_id) DO UPDATE SET item_num=item_num+excluded.item_num;
WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<3)
INSERT INTO user_warehouse_rows(user_id,item_id,item_num)
  SELECT u.id, s.item_id, s.num FROM user_info u, seed s, n WHERE u.username='$name' AND n.i<=s.copies;
UPDATE user_info SET karma=karma+100000, achieve_point=achieve_point+5000, level=MAX(level,60) WHERE username='$name';
-- Event tokens (every token the Bazaar pool uses) so the Event Bazaar has something to spend.
INSERT INTO user_event_tokens(user_id,token_id,count)
  SELECT u.id, t.id, 5000 FROM user_info u, (SELECT 8 id UNION SELECT 13 UNION SELECT 31 UNION SELECT 48 UNION SELECT 50 UNION SELECT 51 UNION SELECT 61) t WHERE u.username='$name'
  ON CONFLICT(user_id,token_id) DO UPDATE SET count=count+excluded.count;
COMMIT;
SQL
echo "seeded $name"
