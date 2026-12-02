"""Re-point an already-patched Brave Frontier v2.19.6 APK (e.g. the BF Revive build) at another server.

The stock tools/patch_apk.py of bf-private-server only accepts the untouched v2.19.6
libgame.so (sha256 076c8e...). A client it has already patched (BF Revive used its --https
mode with a private root CA) has every gameplay patch applied and differs only in:
  * the /dls discovery host slot   (0x232711F, 20 bytes incl. NUL -> host[:port] <= 19 chars)
  * the MST re-download host slot  (0x23270E6, 57 bytes incl. NUL -> host[:port] <= 56 chars)
  * the pinned root PEM slot       (0x2318F2F, 0x5A6 bytes, PEM + NUL padding)
  * which "https://" sites are left alone
This tool rewrites only those sites, reusing the offsets and byte tables of patch_apk.py.

Modes (pick one):
  --http          Downgrade the game/login/endpoint prefixes to "http://" (patch_apk.py's
                  default-mode FIXED_PATCHES, verified ORIGINAL first). No certificate needed.
  --root-ca PEM   Keep https and pin this root CA instead of the current one. Your server's
                  certificate for --host must chain to it.

Every site is checked before writing; nothing is written on a mismatch. The output APK has
the old v1 signature files (META-INF/*.SF|RSA|EC|DSA, MANIFEST.MF) removed; rebuilding the
zip also drops the v2/v3 signing block. It is UNSIGNED: zipalign and apksigner it afterwards
(see work/APK_REPATCH.md).

Usage:
  python3 -I scripts/repoint_apk.py --apk IN.apk --out OUT-unsigned.apk --host 127.0.0.1:9960 --http
  python3 -I scripts/repoint_apk.py --apk IN.apk --out OUT-unsigned.apk --host api.example.net \\
      --cdn cdn.example.net --root-ca my-root-ca.pem
"""
import argparse
import hashlib
import importlib.util
import os
import re
import subprocess
import sys
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
DEFAULT_PATCHER = HERE.parent / 'work/server-src/bf-private-server/tools/patch_apk.py'

# The BF Revive V25 libgame.so this tool was verified against (informational; sites are
# checked individually, so another build patched by the same tool also works).
KNOWN_INPUTS = {
    '2eab8e305f720ef7e3262d96c179fc02b7718e7d0a1c09b20c0f2c5a05b5b314': 'BF Revive V25 (https mode, BF Revive Root CA)',
}
SIG_FILE = re.compile(r'^META-INF/(?:[^/]+\.(?:SF|RSA|EC|DSA)|SIG-[^/]*|MANIFEST\.MF)$', re.IGNORECASE)
HOST_RE = re.compile(r'[A-Za-z0-9.-]+(?::(\d{1,5}))?')


def valid_host(host: str) -> bool:
    m = HOST_RE.fullmatch(host)
    return bool(m) and (m.group(1) is None or 1 <= int(m.group(1)) <= 65535)


def load_patcher(path: Path):
    """Import bf-private-server's patch_apk.py for its offsets and byte tables (no side effects on import)."""
    if not path.is_file():
        raise SystemExit(f'patch_apk.py not found at {path}; pass --patcher')
    spec = importlib.util.spec_from_file_location('patch_apk', path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def slot_host(data: bytes, offset: int, size: int, what: str) -> bytes:
    """Current NUL-padded host in a slot; refuses anything that is not ASCII host[:port] + zeros."""
    slot = data[offset:offset + size]
    host = slot.split(b'\0', 1)[0]
    if not host or len(host) >= size or slot[len(host):] != bytes(size - len(host)) or not valid_host(host.decode('latin1')):
        raise SystemExit(f'{what} slot at {offset:#x} does not hold a NUL-padded host: {slot!r}')
    return host


def host_slot_patch(data: bytes, offset: int, size: int, host: str, flag: str, what: str):
    if not valid_host(host):
        raise SystemExit(f'{flag} must be host[:port] (no scheme/path), got {host!r}')
    enc = host.encode('ascii')
    if len(enc) >= size:
        raise SystemExit(f'{flag} {host!r} is {len(enc)} chars; the slot fits at most {size - 1}')
    current = slot_host(data, offset, size, what)
    return offset, data[offset:offset + size], enc.ljust(size, b'\0'), f'{what}: {current.decode()} -> {host}'


def load_root_pem(P, path: Path) -> bytes:
    # patch_apk.load_root_pem checks: one CA cert, ASCII, fits the slot, CA:TRUE + keyCertSign.
    return P.load_root_pem(path)


def build_patches(P, data: bytes, args) -> list:
    patches = [
        host_slot_patch(data, P.DISCOVERY_HOST_OFFSET, len(P.DISCOVERY_HOST_ORIGINAL), args.host, '--host', '/dls host'),
        host_slot_patch(data, P.REDOWNLOAD_HOST_OFFSET, len(P.REDOWNLOAD_HOST_ORIGINAL), args.cdn or args.host,
                        '--cdn', 'MST re-download host'),
    ]
    # Sanity: the gameplay patches of patch_apk.py must already be present (we only re-point).
    for off, orig, new, purpose in [*P.NEWS_PATCHES, *P.RESET_BUTTON_PATCHES, *P.NODL_PATCHES]:
        if data[off:off + len(new)] != new:
            raise SystemExit(f'{off:#x} ({purpose}) is not in the patched state; this does not look like a '
                             'patch_apk.py-patched client. Use patch_apk.py on an original APK instead.')
    http_literal = {off: new for off, orig, new, _ in P.FIXED_PATCHES}
    for off, expected, purpose in P.HTTPS_GUARDS:
        found = data[off:off + len(expected)]
        if args.http and found == http_literal.get(off):
            continue  # already downgraded by an earlier --http run
        if found != expected:
            raise SystemExit(f'guard mismatch at {off:#x} ({purpose})')
    if args.http:
        for off, orig, new, purpose in P.FIXED_PATCHES:
            found = data[off:off + len(orig)]
            if found == new:
                continue  # already http
            if found != orig:
                raise SystemExit(f'byte mismatch at {off:#x} ({purpose}): {found.hex()}')
            patches.append((off, orig, new, purpose))
    else:
        pem = load_root_pem(P, args.root_ca)
        slot = data[P.PEM_OFFSET:P.PEM_OFFSET + P.PEM_SLOT_LEN]
        cur_len = slot.index(b'\0')
        if (not slot.startswith(b'-----BEGIN CERTIFICATE-----') or slot[cur_len:] != bytes(len(slot) - cur_len)):
            raise SystemExit('pinned-root slot does not hold one NUL-padded PEM')
        for off, orig, new, purpose in P.FIXED_PATCHES:
            if data[off:off + len(orig)] != orig:
                raise SystemExit(f'{off:#x} ({purpose}) is not https; --root-ca needs the https prefixes intact')
        for off, orig, new, purpose in P.PURCHASE_HTTPS_PATCHES:
            if data[off:off + len(new)] != new:
                raise SystemExit(f'{off:#x} ({purpose}) not patched; expected an --https patched client')
        patches.append((P.PEM_OFFSET, slot, pem.ljust(P.PEM_SLOT_LEN, b'\0'), 'pinned root CA'))
    return patches


def apply(data: bytes, patches: list) -> bytes:
    out = bytearray(data)
    for off, orig, new, purpose in patches:
        assert len(orig) == len(new), purpose
        if bytes(out[off:off + len(orig)]) != orig:
            raise SystemExit(f'byte mismatch at {off:#x} ({purpose})')
        out[off:off + len(new)] = new
        shown = f'{len(new)} bytes' if len(new) > 24 else f'{orig.hex()} -> {new.hex()}'
        print(f'  patched {off:#09x}  {shown}  {purpose}')
    return bytes(out)


def rebuild_zip(src: Path, dst: Path, lib_name: str, lib: bytes) -> list:
    dropped = []
    tmp = dst.with_name(dst.name + '.tmp')
    with zipfile.ZipFile(src) as zin:
        names = [i.filename for i in zin.infolist()]
        if len(names) != len(set(names)):
            raise SystemExit('input APK has duplicate zip entry names; refusing')
        with zipfile.ZipFile(tmp, 'w') as zout:
            for info in zin.infolist():
                name = info.filename
                if SIG_FILE.match(name):
                    dropped.append(name)
                    continue
                data = lib if name == lib_name else zin.read(info)
                new_info = zipfile.ZipInfo(name, date_time=info.date_time)
                new_info.compress_type = info.compress_type
                new_info.external_attr = info.external_attr
                zout.writestr(new_info, data)
    os.replace(tmp, dst)  # only a complete archive ever appears at --out
    return dropped


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    ap.add_argument('--apk', type=Path, required=True)
    ap.add_argument('--out', type=Path, required=True, help='unsigned output APK')
    ap.add_argument('--host', required=True, help='host[:port] the client sends /dls to (<= 19 chars)')
    ap.add_argument('--cdn', help='host[:port] for the in-game MST re-download (default: --host)')
    mode = ap.add_mutually_exclusive_group(required=True)
    mode.add_argument('--http', action='store_true', help='downgrade game/login prefixes to http://')
    mode.add_argument('--root-ca', type=Path, help='root CA PEM to pin (keeps https)')
    ap.add_argument('--patcher', type=Path, default=DEFAULT_PATCHER, help='path to bf-private-server tools/patch_apk.py')
    args = ap.parse_args()
    if args.apk.resolve() == args.out.resolve() or (args.out.exists() and args.out.samefile(args.apk)):
        raise SystemExit('--out must differ from --apk (the input is never modified)')

    P = load_patcher(args.patcher)
    with zipfile.ZipFile(args.apk) as z:
        lib = z.read(P.LIB)
    digest = hashlib.sha256(lib).hexdigest()
    if digest == P.LIB_SHA256:
        raise SystemExit('this is the ORIGINAL v2.19.6 client; use tools/patch_apk.py from bf-private-server instead')
    print(f'{P.LIB} sha256 {digest} ({KNOWN_INPUTS.get(digest, "unknown build: checking every site")})')
    print(f'Re-pointing to {args.host} ({"plain http" if args.http else "https, pinned " + str(args.root_ca)}):')
    patched = apply(lib, build_patches(P, lib, args))
    args.out.parent.mkdir(parents=True, exist_ok=True)
    dropped = rebuild_zip(args.apk, args.out, P.LIB, patched)
    print(f'Wrote {args.out} (UNSIGNED; removed {", ".join(dropped) or "no v1 signature files"})')
    # -P 16: 16 KiB alignment for uncompressed .so entries (Android 15+ page-size rules); -p alone gives 4 KiB.
    print('Next: zipalign -f -P 16 4 OUT aligned.apk && zipalign -c -P 16 4 aligned.apk && apksigner sign --ks KEYSTORE --out signed.apk aligned.apk')
    return 0


if __name__ == '__main__':
    sys.exit(main())
