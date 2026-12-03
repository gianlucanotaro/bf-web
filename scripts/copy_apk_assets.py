"""Copy the APK's built-in assets (fonts, layouts, base art, built-in sprites) into the web app.

usage: python -I scripts/copy_apk_assets.py [--src work/extracted-full/assets] [--out webapp/public/apk]

The APK ships some files that are not in the downloadable content (bitmap fonts *.fnt,
layout_*.csv, base.jpg, battle UI sprites ...). The web client loads them from /apk/<name>.
Output is game art: git-ignored (webapp/.gitignore: public/apk/), never committed.
Only data/image/font files are copied; nothing is executed.
"""
import argparse
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
KEEP = {'.png', '.jpg', '.jpeg', '.fnt', '.csv', '.sam', '.plist', '.txt', '.json', '.mp3', '.ttf'}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument('--src', type=Path, default=ROOT / 'work/extracted-full/assets')
    ap.add_argument('--out', type=Path, default=ROOT / 'webapp/public/apk')
    a = ap.parse_args()
    if not a.src.is_dir():
        print(f'{a.src} not found: unzip the APK copy into work/extracted-full first', file=sys.stderr)
        return 1
    a.out.mkdir(parents=True, exist_ok=True)
    n = 0
    for f in a.src.rglob('*'):
        if not f.is_file() or f.suffix.lower() not in KEEP:
            continue
        rel = f.relative_to(a.src)
        if '..' in rel.parts:
            continue
        dst = a.out / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        if not dst.exists() or dst.stat().st_size != f.stat().st_size:
            shutil.copyfile(f, dst)
            n += 1
    print(f'copied {n} file(s) to {a.out}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
