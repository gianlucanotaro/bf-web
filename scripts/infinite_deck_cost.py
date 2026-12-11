#!/usr/bin/env python3
"""Make the squad Cost limit effectively infinite for every player: sets deck_cost (ziex06DY) to 99999 for every level in the server's
user_level_mst.json. The server reads the file at startup (team deck cost and the Initialize progression table), so restart bf-server after.
Local testing only. Usage: python3 scripts/infinite_deck_cost.py   (backs the file up to work/user_level_mst.json.bak first)"""
import json, shutil
from pathlib import Path

root = Path(__file__).resolve().parent.parent
path = root / 'work/server-src/bf-private-server/server/deploy/mst/user_level_mst.json'
backup = root / 'work/user_level_mst.json.bak'
if not backup.exists():
    shutil.copy(path, backup)
data = json.loads(path.read_text())
rows = next(v for v in data.values() if isinstance(v, list))
for row in rows:
    row['ziex06DY'] = '99999'
path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')))
print(f'deck_cost set to 99999 on {len(rows)} levels')
