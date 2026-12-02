"""Recover per-table AES keys for Brave Frontier .dat tables by trying candidate strings.
usage: python -I mst_bruteforce.py LIBGAME_SO ENC_DIR OUT_KEYS_JSON
Reads the .so as bytes only. Tables are base64(AES-128-ECB(json)), key = 8 chars zero-padded."""
import sys, re, json, base64, os, collections
from Crypto.Cipher import AES
so, encdir, outp = sys.argv[1:4]
blob = open(so, "rb").read()
# candidates: every 8-char window inside printable alnum runs (covers standalone and concatenated strings)
cands = set()
for m in re.finditer(rb"[A-Za-z0-9]{8,}", blob):
    s = m.group()
    for i in range(len(s) - 7): cands.add(s[i:i+8])
print("candidates:", len(cands))
groups = collections.defaultdict(list)
for f in sorted(os.listdir(encdir)):
    m = re.match(r"Ver(\d+)_([A-Za-z0-9]{8})(?:_(\d+))?\.dat$", f)
    if m: groups[m.group(2)].append(f)
ids = sorted(groups)
first = b""
for t in ids:
    raw = open(os.path.join(encdir, groups[t][0]), "rb").read().strip()
    first += base64.b64decode(raw[:24])[:16]
print("tables:", len(ids))
def looks(b):
    if b[:1] not in (b"[", b"{"): return False
    n = b[-1]
    if 1 <= n <= 15 and b[-n:] == bytes([n]) * n: b = b[:-n]  # whole table fits in one padded block
    return all(32 <= c < 127 for c in b)
hits = collections.defaultdict(set)
for k in cands:
    pt = AES.new(k.ljust(16, b"\0"), AES.MODE_ECB).decrypt(first)
    for j, t in enumerate(ids):
        if looks(pt[16*j:16*j+16]): hits[t].add(k)
keys = {}
for t in ids:
    for k in hits.get(t, ()):
        try:
            for f in groups[t]:
                raw = base64.b64decode(open(os.path.join(encdir, f), "rb").read().strip())
                pt = AES.new(k.ljust(16, b"\0"), AES.MODE_ECB).decrypt(raw)
                pt = pt[:-pt[-1]] if 1 <= pt[-1] <= 16 else pt
                json.loads(pt.rstrip(b"\0").decode("utf-8"))
            keys[t] = k.decode(); break
        except Exception:
            continue
print("recovered:", len(keys), "of", len(ids))
print("missing:", [t for t in ids if t not in keys])
json.dump({"keys": keys, "files": groups}, open(outp, "w"), indent=1)
