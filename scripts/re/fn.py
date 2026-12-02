"""Annotated disassembly of functions in libgame.so (reads the file as data; never executes it).

usage: python -I scripts/re/fn.py LIBGAME_SO PATTERN [--max N] [--list]

PATTERN is a regex over demangled names (e.g. 'BattleUnit::getElementRevise').
For each match prints the arm64 disassembly with:
  - call targets (bl/b) resolved to demangled function names,
  - adrp+add / adrp+ldr pairs resolved to the C string or the float/double/int at that address,
  - fmov immediates as floats.
--list only prints matching names with address and size.
"""
import argparse
import re
import struct
import subprocess
import sys
from functools import lru_cache

from capstone import CS_ARCH_ARM64, CS_MODE_ARM, Cs
from elftools.elf.elffile import ELFFile


def load(path):
    f = open(path, 'rb')
    elf = ELFFile(f)
    data = open(path, 'rb').read()
    segs = [(s['p_vaddr'], s['p_offset'], s['p_filesz']) for s in elf.iter_segments() if s['p_type'] == 'PT_LOAD']
    syms = {}
    for secname in ('.dynsym', '.symtab'):
        sec = elf.get_section_by_name(secname)
        if not sec:
            continue
        for s in sec.iter_symbols():
            if s['st_info']['type'] == 'STT_FUNC' and s['st_value']:
                syms[s['st_value'] & ~1] = (s.name, s['st_size'])
    # Demangle in one batch.
    names = [n for n, _ in syms.values()]
    out = subprocess.run(['c++filt', '-n'], input='\n'.join(names), capture_output=True, text=True).stdout.split('\n')
    dem = dict(zip(names, out))
    funcs = {a: (dem.get(n, n), sz) for a, (n, sz) in syms.items()}
    rodata = [(s['sh_addr'], s['sh_addr'] + s['sh_size']) for s in elf.iter_sections()
              if s.name in ('.rodata', '.data.rel.ro', '.data', '.rodata.str1.1', '.rodata.cst4', '.rodata.cst8')]
    return data, segs, funcs, rodata


def v2o(segs, va):
    for v, o, sz in segs:
        if v <= va < v + sz:
            return o + (va - v)
    return None


def describe(data, segs, va, width):
    off = v2o(segs, va)
    if off is None:
        return None
    raw = data[off:off + 64]
    # C string?
    end = raw.find(b'\0')
    if end >= 3 and all(32 <= c < 127 for c in raw[:end]):
        return repr(raw[:end].decode())
    if width == 4:
        (f,) = struct.unpack('<f', raw[:4])
        (i,) = struct.unpack('<i', raw[:4])
        return f'f32 {f:g} / i32 {i}'
    if width == 8:
        (d,) = struct.unpack('<d', raw[:8])
        (q,) = struct.unpack('<q', raw[:8])
        return f'f64 {d:g} / i64 {q}'
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('so')
    ap.add_argument('pattern')
    ap.add_argument('--max', type=int, default=5)
    ap.add_argument('--list', action='store_true')
    a = ap.parse_args()
    data, segs, funcs, _ = load(a.so)
    rx = re.compile(a.pattern)
    hits = sorted((addr, n, sz) for addr, (n, sz) in funcs.items() if rx.search(n))
    if a.list:
        for addr, n, sz in hits:
            print(f'{addr:#x} {sz:6d} {n}')
        return 0
    md = Cs(CS_ARCH_ARM64, CS_MODE_ARM)
    md.detail = False
    for addr, name, size in hits[:a.max]:
        print(f'\n===== {name}  @{addr:#x} size {size}')
        off = v2o(segs, addr)
        code = data[off:off + size]
        page = {}  # reg -> adrp page
        for ins in md.disasm(code, addr):
            note = ''
            ops = ins.op_str
            if ins.mnemonic == 'adrp':
                reg, imm = ops.split(', ')
                page[reg] = int(imm.lstrip('#'), 16)
            elif ins.mnemonic in ('add',) and ', #' in ops:
                parts = [p.strip() for p in ops.split(',')]
                if len(parts) == 3 and parts[1] in page:
                    va = page[parts[1]] + int(parts[2].lstrip('#'), 16 if '0x' in parts[2] else 10)
                    d = describe(data, segs, va, 0)
                    note = d or f'&{va:#x}'
            elif ins.mnemonic.startswith('ldr') and '[' in ops:
                m = re.search(r'\[(x\d+), #(0x[0-9a-f]+|\d+)\]', ops)
                if m and m.group(1) in page:
                    va = page[m.group(1)] + int(m.group(2), 0)
                    width = 8 if ops.split(',')[0].strip().startswith(('x', 'd')) else 4
                    note = describe(data, segs, va, width) or f'&{va:#x}'
            elif ins.mnemonic == 'fmov' and '#' in ops:
                note = 'imm'
            elif ins.mnemonic in ('bl', 'b') and ops.startswith('#'):
                t = int(ops.lstrip('#'), 16)
                if t in funcs:
                    note = funcs[t][0]
            print(f'  {ins.address:#x}: {ins.mnemonic:8s} {ops:40s} {"; " + note if note else ""}')
    if len(hits) > a.max:
        print(f'\n({len(hits) - a.max} more matches; use --max or --list)')
    return 0


if __name__ == '__main__':
    sys.exit(main())
