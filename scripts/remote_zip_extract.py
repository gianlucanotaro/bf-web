"""Extract members under a prefix from a remote zip using HTTP range requests (via curl).
usage: python3 -I remote_zip_extract.py URL PREFIX OUTDIR"""
import re, sys, struct, zlib, zipfile, subprocess, os
url, prefix, out = sys.argv[1:4]
def rng(a, b):
    return subprocess.run(["curl", "-sf", "-r", f"{a}-{b}", url], capture_output=True, check=True).stdout
class RangeFile:
    def __init__(s):
        h = subprocess.run(["curl", "-sI", url], capture_output=True, text=True).stdout
        s.size = int(re.search(r"(?i)content-length: *(\d+)", h).group(1)); s.pos = 0
    def seekable(s): return True
    def tell(s): return s.pos
    def seek(s, off, wh=0):
        s.pos = off if wh == 0 else s.pos + off if wh == 1 else s.size + off; return s.pos
    def read(s, n=-1):
        if n < 0: n = s.size - s.pos
        if n == 0 or s.pos >= s.size: return b""
        d = rng(s.pos, min(s.pos + n, s.size) - 1); s.pos += len(d); return d
z = zipfile.ZipFile(RangeFile())
os.makedirs(out, exist_ok=True)
n = 0
for i in z.infolist():
    if i.is_dir() or not i.filename.startswith(prefix): continue
    name = os.path.basename(i.filename)
    if not name or name in (".", ".."): continue
    hdr = rng(i.header_offset, i.header_offset + 29)
    fnl, exl = struct.unpack("<HH", hdr[26:30])
    start = i.header_offset + 30 + fnl + exl
    raw = rng(start, start + i.compress_size - 1) if i.compress_size else b""
    data = zlib.decompress(raw, -15) if i.compress_type == 8 else raw
    assert len(data) == i.file_size and zlib.crc32(data) == i.CRC, i.filename
    open(os.path.join(out, name), "wb").write(data); n += 1
print("extracted", n)
