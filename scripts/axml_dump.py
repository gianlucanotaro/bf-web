"""Minimal Android binary XML (AXML) reader: prints package, permissions, components.
usage: python3 -I axml_dump.py AndroidManifest.xml   (reads bytes only)"""
import sys, struct
d = open(sys.argv[1], "rb").read()
def u16(o): return struct.unpack_from("<H", d, o)[0]
def u32(o): return struct.unpack_from("<I", d, o)[0]
strings = []; pos = 8; out = []
stack = []
while pos < len(d):
    typ, hsz, sz = u16(pos), u16(pos + 2), u32(pos + 4)
    if typ == 0x0001:  # string pool
        n, flags, sstart = u32(pos + 8), u32(pos + 16), u32(pos + 20)
        utf8 = flags & 0x100
        for i in range(n):
            so = pos + sstart + u32(pos + 28 + 4 * i)
            if utf8:
                l = d[so]; so += 2 if l & 0x80 else 1
                l = d[so]; 
                if l & 0x80: l = ((l & 0x7f) << 8) | d[so + 1]; so += 2
                else: so += 1
                strings.append(d[so:so + l].decode("utf-8", "replace"))
            else:
                l = u16(so); strings.append(d[so + 2:so + 2 + 2 * l].decode("utf-16le", "replace"))
    elif typ == 0x0102:  # start element
        name = strings[u32(pos + 20)]
        acount = u16(pos + 28); attrs = {}
        for i in range(acount):
            a = pos + 36 + 20 * i
            an = strings[u32(a + 4)]; raw = u32(a + 8); dt = d[a + 15]; dv = u32(a + 16)
            attrs[an] = strings[raw] if raw != 0xFFFFFFFF else (dv if dt != 0x12 else bool(dv))
        stack.append(name)
        if name in ("manifest", "uses-permission", "activity", "service", "receiver", "provider", "uses-sdk", "application", "action", "uses-feature"):
            keep = {k: v for k, v in attrs.items() if k in ("package", "versionName", "versionCode", "name", "minSdkVersion", "targetSdkVersion", "exported", "label", "required")}
            print("  " * (len(stack) - 1) + name, keep)
    elif typ == 0x0103:
        stack.pop()
    pos += sz if typ != 0x0003 else hsz
