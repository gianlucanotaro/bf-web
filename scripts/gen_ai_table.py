#!/usr/bin/env python3
"""Write webapp/public/ai.json (minified) from the server's archive/ai.json: the monster AI rows the battle engine
evaluates (webapp/src/battle/ai.ts). Only the fields the selector reads are kept."""
import json, pathlib
ROOT = pathlib.Path(__file__).resolve().parent.parent
src = json.loads((ROOT / 'work/server-src/bf-private-server/server/deploy/archive/ai.json').read_text())
def row(x):
    a = x['action']
    return {'p': x['priority'], 'c': x['percent'], 't': x['act_target'], 's': x['search_term'],
            'sc': [[c['type'], c['parameter']] for c in x['self_conditions']],
            'pc': [[c['type'], c.get('target_id'), c.get('target_parameter')] for c in x['party_conditions']],
            'a': [a['type'], a['flag_changes'], 1 if a['unknown_bool'] else 0]}
out = {str(r['id']): [row(x) for x in r['actions']] for r in src}
(ROOT / 'webapp/public/ai.json').write_text(json.dumps(out, separators=(',', ':')))
print(len(out), 'ai records')
