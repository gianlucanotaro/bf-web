"""Find code that references a string in libgame.so (adrp + add/ldr pairs), reading the file as data.

usage: python -I scripts/re/xref.py LIBGAME_SO STRING [STRING ...]

Prints, for each string, every referencing instruction address and the demangled
function containing it. Pair with scripts/re/fn.py to read that function.
"""
import bisect
import re
import struct
import subprocess
import sys

from elftools.elf.elffile import ELFFile


def main() -> int:
    so, *needles = sys.argv[1:]
    data = open(so, 'rb').read()
    elf = ELFFile(open(so, 'rb'))
    segs = [(s['p_vaddr'], s['p_offset'], s['p_filesz'], s['p_flags']) for s in elf.iter_segments() if s['p_type'] == 'PT_LOAD']
    o2v = lambda off: next((v + off - o for v, o, sz, _ in segs if o <= off < o + sz), None)
    text = elf.get_section_by_name('.text')
    t_off, t_va, t_sz = text['sh_offset'], text['sh_addr'], text['sh_size']

    funcs = {}
    for sec in ('.dynsym', '.symtab'):
        s = elf.get_section_by_name(sec)
        if s:
            for sym in s.iter_symbols():
                if sym['st_info']['type'] == 'STT_FUNC' and sym['st_value']:
                    funcs[sym['st_value']] = sym.name
    starts = sorted(funcs)
    names = [funcs[a] for a in starts]
    dem = subprocess.run(['c++filt', '-n'], input='\n'.join(names), capture_output=True, text=True).stdout.split('\n')

    targets = {}
    for n in needles:
        for m in re.finditer(re.escape(n.encode()) + b'\0', data):
            # Only whole strings (preceded by NUL).
            if m.start() == 0 or data[m.start() - 1] == 0:
                va = o2v(m.start())
                if va is not None:
                    targets[va] = n
    if not targets:
        print('no such strings')
        return 1

    pages = {}
    hits = []
    words = struct.unpack_from(f'<{t_sz // 4}I', data, t_off)
    for i, w in enumerate(words):
        pc = t_va + i * 4
        if (w & 0x9F000000) == 0x90000000:  # adrp
            rd = w & 31
            immlo = (w >> 29) & 3
            immhi = (w >> 5) & 0x7FFFF
            imm = (immhi << 2) | immlo
            if imm & (1 << 20):
                imm -= 1 << 21
            pages[rd] = (pc & ~0xFFF) + (imm << 12)
        elif (w & 0xFF800000) == 0x91000000:  # add x, x, #imm
            rn = (w >> 5) & 31
            if rn in pages:
                imm = (w >> 10) & 0xFFF
                if (w >> 22) & 1:
                    imm <<= 12
                va = pages[rn] + imm
                if va in targets:
                    hits.append((targets[va], pc))
    for n, pc in hits:
        k = bisect.bisect_right(starts, pc) - 1
        fn = dem[k] if k >= 0 else '?'
        print(f'{n}\t{pc:#x}\t{fn}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
