#!/usr/bin/env python3
"""Write webapp/public/lands.json: land id, name and its world-map position (2x px) from the decoded F_LAND_MST
(work/mst-dec/1M65tIPz.json). The typed LandMst only exposes id/name/order/gate/needs, so the map coordinates
(SnNtTh51 = x, M6C1aXfR = y in the 1280x960 world map) are shipped separately."""
import json, pathlib
ROOT = pathlib.Path(__file__).resolve().parent.parent
rows = json.loads((ROOT / 'work/mst-dec/1M65tIPz.json').read_text())['rows']
out = [{'land_id': int(r['9C64Qwe0']), 'name': r['y1pHwW54'], 'x': int(r['SnNtTh51']), 'y': int(r['M6C1aXfR'])}
       for r in rows if int(r['9C64Qwe0']) < 99]
(ROOT / 'webapp/public/lands.json').write_text(json.dumps(out, ensure_ascii=False, indent=1) + '\n')
print(len(out), 'lands')
