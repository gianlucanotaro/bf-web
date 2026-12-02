"""Build plain-JSON game tables for the web client.

usage: python -I scripts/build_webdata.py [--assets work/assets] [--out webapp/public/data]

For every client table whose file id is known (work/mst-name-map.json), take the
version the client would end up with: the newest content/<TABLE>/manifest.json
version if that folder exists (server-published overlays), else the version the
server announces in version_info_mst.json, read from the archive's mst/ folder.
Decrypts with the recovered keys (work/mst-keys.json, git-ignored) and writes
<out>/<table>.json = {"table", "file_key", "version", "rows"} plus <out>/index.json.

The output is game data derived from APK keys: it is git-ignored and must not be
committed. Field names stay obfuscated (as the client sees them); the web client
maps the ones it uses (see packet-generator/assets/mst/*.kdl).
"""
import argparse
import base64
import json
import re
import sys
from pathlib import Path

from Crypto.Cipher import AES

ROOT = Path(__file__).resolve().parents[1]
SRV = ROOT / 'work/server-src/bf-private-server/server'


def decrypt_part(path: Path, key: str):
    raw = base64.b64decode(path.read_bytes().strip())
    pt = AES.new(key.encode().ljust(16, b'\0')[:16], AES.MODE_ECB).decrypt(raw)
    if 1 <= pt[-1] <= 16 and pt[-pt[-1]:] == bytes([pt[-1]]) * pt[-1]:
        pt = pt[:-pt[-1]]
    data = json.loads(pt.rstrip(b'\0').decode('utf-8'))
    return data if isinstance(data, list) else [data]


def parts(folder: Path, file_key: str, version: int):
    pat = re.compile(rf'Ver{version}_{re.escape(file_key)}(?:_(\d+))?\.dat$')
    found = [(int(m.group(1) or 0), p) for p in folder.glob(f'Ver{version}_{file_key}*.dat')
             if (m := pat.match(p.name))]
    return [p for _, p in sorted(found)]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument('--assets', type=Path, default=ROOT / 'work/assets')
    ap.add_argument('--out', type=Path, default=ROOT / 'webapp/public/data')
    args = ap.parse_args()

    names = json.loads((ROOT / 'work/mst-name-map.json').read_text())['resolved']
    keys = json.loads((ROOT / 'work/mst-keys.json').read_text())['keys']
    rows = json.loads((SRV / 'deploy/mst/version_info_mst.json').read_text())['KeC10fuL']
    announced = {r['moWQ30GH']: int(r['d2RFtP8T']) for r in rows}

    args.out.mkdir(parents=True, exist_ok=True)
    index, skipped = {}, []
    for table, fkey in sorted(names.items()):
        if fkey not in keys:
            skipped.append((table, 'no key'))
            continue
        content = args.assets / 'content' / table
        manifest = content / 'manifest.json'
        if manifest.is_file():
            m = json.loads(manifest.read_text())
            version, folder = int(m['version']), content
        elif table in announced:
            version, folder = announced[table], args.assets / 'mst'
        else:
            skipped.append((table, 'not announced'))
            continue
        files = parts(folder, fkey, version)
        if not files:
            skipped.append((table, f'no files for v{version}'))
            continue
        data = [row for f in files for row in decrypt_part(f, keys[fkey])]
        name = table.lower()
        (args.out / f'{name}.json').write_text(
            json.dumps({'table': table, 'file_key': fkey, 'version': version, 'rows': data},
                       ensure_ascii=False, separators=(',', ':')))
        index[table] = {'file': f'{name}.json', 'version': version, 'rows': len(data)}
    (args.out / 'index.json').write_text(json.dumps(index, indent=1))
    print(f'wrote {len(index)} tables to {args.out}')
    for t, why in skipped:
        print(f'  skipped {t}: {why}', file=sys.stderr)
    return 0


if __name__ == '__main__':
    sys.exit(main())
