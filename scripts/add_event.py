#!/usr/bin/env python3
"""Add a featured event (token, payouts and Event Bazaar offers) to the server's weekly rotation.

The server (gimuserver/gme/common/EventRotation.hpp) features ONE pool event per game week (Monday 08:00 UTC):
only that event pays its token and only its Bazaar shows and sells. The pool order is the calendar, so a new event is
appended at the end; --feature-now also moves `first_week` so the new event is the one featured this week.
The server reads the file at start-up: restart bf-server afterwards. Nothing is written without --write.

  scripts/add_event.py --name "Winter Festival" --token 99 --token-name "Snowflake" \\
      --offer 6:730312:300:2 --offer 4:10000:20:50:5 --payout 20000906:10:each --feature-now --write

--offer type:target:price:limit[:quantity]   type 4 item, 5 material, 6 unit, 7 sphere (quantity defaults to 1)
--payout mission:amount:mode                 mode each (every clear), daily (first clear per game day), run (first per week)
"""
import argparse, datetime as dt, json, shutil, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SERVER = ROOT / 'work/server-src/bf-private-server/server/deploy'


def load(path):
    return json.loads(Path(path).read_text())


def rows(doc):
    value = next(iter(doc.values())) if isinstance(doc, dict) else doc
    return value['rows'] if isinstance(value, dict) else value


def game_week_start(now):
    """Monday 08:00 UTC at or before `now`."""
    monday = (now - dt.timedelta(days=now.weekday())).replace(hour=8, minute=0, second=0, microsecond=0)
    return monday if monday <= now else monday - dt.timedelta(days=7)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--name', required=True)
    ap.add_argument('--token', type=int, required=True, help='event token id (the currency)')
    ap.add_argument('--token-name', help='name for a token that has no row in event_token_mst.json yet')
    ap.add_argument('--offer', action='append', default=[], metavar='type:target:price:limit[:qty]')
    ap.add_argument('--payout', action='append', default=[], metavar='mission:amount:mode')
    ap.add_argument('--feature-now', action='store_true', help='make this the event featured in the current game week')
    ap.add_argument('--deploy', default=str(SERVER), help='the server deploy directory')
    ap.add_argument('--write', action='store_true', help='write the files (otherwise: dry run)')
    a = ap.parse_args()
    deploy = Path(a.deploy)
    rot_path = deploy / 'archive/event_rotation.json'
    rot = load(rot_path)
    errors = []

    if a.token <= 0: errors.append('the token id must be positive')
    if any(e['token'] == a.token for e in rot['pool']): errors.append(f'token {a.token} already belongs to a pool event')
    tokens = load(deploy / 'mst/event_token_mst.json')
    token_rows = rows(tokens)
    has_name = any(r['Slkc395l'] == str(a.token) for r in token_rows)
    if not has_name and not a.token_name: errors.append(f'token {a.token} has no name in event_token_mst.json: pass --token-name')

    items = {int(r['kixHbe54']) for r in rows(load(deploy / 'mst/item_mst.json'))}
    units = {int(u['id']) for u in load(deploy / 'archive/unit.json')}
    used = {o['id'] for e in rot['pool'] for o in e['offers']} | {o['id'] for o in load(deploy / 'archive/event_exchange.json')}
    offers = []
    for spec in a.offer:
        parts = spec.split(':')
        try:
            kind, target, price, limit = (int(p) for p in parts[:4]); qty = int(parts[4]) if len(parts) > 4 else 1
        except (ValueError, IndexError):
            errors.append(f'offer "{spec}": expected type:target:price:limit[:quantity]'); continue
        if kind not in (4, 5, 6, 7): errors.append(f'offer "{spec}": type must be 4, 5, 6 or 7')
        elif kind == 6 and target not in units: errors.append(f'offer "{spec}": unit {target} is not in archive/unit.json')
        elif kind != 6 and target not in items: errors.append(f'offer "{spec}": item {target} is not in item_mst.json')
        if min(price, limit, qty) <= 0: errors.append(f'offer "{spec}": price, limit and quantity must be positive')
        oid = f'{a.token}-{kind}-{target}'
        if oid in used or any(o['id'] == oid for o in offers): errors.append(f'offer "{spec}": id {oid} is already used')
        label = next((u.get('name') for u in load(deploy / 'archive/unit.json') if u['id'] == target), None) if kind == 6 else \
            next((r['c7Z6xDB2'] for r in rows(load(deploy / 'mst/item_mst.json')) if int(r['kixHbe54']) == target), str(target))
        offers.append({'id': oid, 'token_id': a.token, 'name': label or str(target), 'price': price, 'limit': limit,
                       'reward_type': kind, 'target_id': target, 'quantity': qty, 'source': 'add_event.py'})
    payouts = []
    for spec in a.payout:
        try:
            mission, amount, mode = spec.split(':'); payouts.append({'mission': int(mission), 'amount': int(amount), 'mode': mode})
        except ValueError:
            errors.append(f'payout "{spec}": expected mission:amount:mode'); continue
        if mode not in ('each', 'daily', 'run') or int(amount) <= 0: errors.append(f'payout "{spec}": mode each/daily/run and a positive amount')
    if not offers and not payouts: errors.append('give at least one --offer or --payout')
    if errors:
        print('\n'.join('error: ' + e for e in errors), file=sys.stderr); return 1

    rot['pool'].append({'name': a.name, 'token': a.token, 'payouts': payouts, 'offers': offers})
    if a.feature_now:
        this_week = game_week_start(dt.datetime.now(dt.timezone.utc))
        first = (this_week - dt.timedelta(days=7 * (len(rot['pool']) - 1))).date()
        rot['first_week'] = first.isoformat()
    print(f'event "{a.name}": token {a.token}, {len(offers)} offer(s), {len(payouts)} payout(s); pool size {len(rot["pool"])}, first_week {rot["first_week"]}')
    if not a.write:
        print('dry run: nothing written (add --write, then restart bf-server)'); return 0
    shutil.copy(rot_path, rot_path.with_suffix('.json.bak'))
    rot_path.write_text(json.dumps(rot, indent=1, ensure_ascii=False) + '\n')
    if not has_name:
        tok_path = deploy / 'mst/event_token_mst.json'
        shutil.copy(tok_path, tok_path.with_suffix('.json.bak'))
        token_rows.append({'Slkc395l': str(a.token), 's35idar9': a.token_name})
        tok_path.write_text(json.dumps(tokens, indent=1, ensure_ascii=False) + '\n')
    print('written (backups: *.json.bak). Restart bf-server to load it.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
