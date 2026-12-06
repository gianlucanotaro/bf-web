#!/usr/bin/env python3
"""Scale the Daily Spin prizes (default x10) from the ORIGINAL table.

Reads work/daily_login.original.json (a copy of the server's archive/daily_login.json) and writes:
  - the server's deploy/archive/daily_login.json (what the server pays; reload = restart the server)
  - webapp/public/daily_login.json (what the wheel shows)
Both come from the same numbers, so the wheel and the payout agree. Counts are clamped to the server's
caps (DailySpin.cpp): gem 9999, ticket 99, zel/karma 99,999,999.
"""
import argparse, json, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
CAPS = {'gem': 9999, 'ticket': 99, 'zel': 99_999_999, 'karma': 99_999_999}

def scaled(days, factor):
    out = json.loads(json.dumps(days))
    for day in out:
        for space in day['spaces']:
            space['count'] = min(space['count'] * factor, CAPS.get(space['kind'], 10**9))
    return out

if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--factor', type=int, default=10)
    args = ap.parse_args()
    src = json.loads((ROOT / 'work/daily_login.original.json').read_text())
    out = scaled(src, args.factor)
    for target in (ROOT / 'work/server-src/bf-private-server/server/deploy/archive/daily_login.json', ROOT / 'webapp/public/daily_login.json'):
        target.write_text(json.dumps(out, ensure_ascii=False, indent=1) + '\n')
        print('wrote', target.relative_to(ROOT))
