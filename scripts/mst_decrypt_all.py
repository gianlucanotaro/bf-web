"""Decrypt every .dat table with recovered keys. Multi-part tables are merged (newest version only).
usage: python -I mst_decrypt_all.py ENC_DIR KEYS_JSON OUT_DIR"""
import sys, os, re, json, base64
from Crypto.Cipher import AES
encdir, keysp, out = sys.argv[1:4]
k = json.load(open(keysp)); os.makedirs(out, exist_ok=True)
for tid, files in k["files"].items():
    key = k["keys"][tid].encode().ljust(16, b"\0")
    parsed = [(int(m.group(1)), int(m.group(2) or 0), f) for f in files for m in [re.match(r"Ver(\d+)_\w{8}(?:_(\d+))?\.dat", f)]]
    newest = max(v for v, _, _ in parsed)
    rows = []
    for v, part, f in sorted(p for p in parsed if p[0] == newest):
        pt = AES.new(key, AES.MODE_ECB).decrypt(base64.b64decode(open(os.path.join(encdir, f), "rb").read().strip()))
        pt = pt[:-pt[-1]] if 1 <= pt[-1] <= 16 else pt
        d = json.loads(pt.rstrip(b"\0").decode())
        rows += d if isinstance(d, list) else [d]
    json.dump({"version": newest, "rows": rows}, open(os.path.join(out, tid + ".json"), "w"), ensure_ascii=False)
print("decrypted", len(k["files"]))
