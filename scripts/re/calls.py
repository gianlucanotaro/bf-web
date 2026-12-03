"""Summarise calls in fn.py output with their constant arguments.

usage: python -I scripts/re/fn.py SO 'Func' --max 1 | python -I scripts/re/calls.py [--grep REGEX]

Tracks, linearly (no control flow), w/x integer immediates (mov/movk/orr), float
registers (fmov #imm, fmov s,w, ldr literal f32) and string addresses (adrp+add
annotations), then prints each call with s0-s3 and any string in x0-x3.
Approximate by design: it's for reading layout constants (CCRect/ccp/setPosition).
"""
import re
import struct
import sys

grep = None
if '--grep' in sys.argv:
    grep = re.compile(sys.argv[sys.argv.index('--grep') + 1])

w = {}   # int regs
s = {}   # float regs
strs = {}
last_str = ''


def num(tok):
    return int(tok.lstrip('#'), 0)


for line in sys.stdin:
    m = re.match(r'\s+(0x[0-9a-f]+): (\S+)\s+(.*?)\s*(?:;\s*(.*))?$', line)
    if not m:
        if line.startswith('====='):
            print(line.rstrip())
        continue
    pc, op, args, note = m.groups()
    a = [x.strip() for x in args.split(',')] if args else []
    try:
        if op in ('mov', 'movz') and len(a) == 2 and a[1].startswith('#'):
            w[a[0][1:]] = num(a[1]) & 0xFFFFFFFFFFFFFFFF
        elif op == 'movk' and len(a) >= 2:
            sh = int(re.search(r'lsl #(\d+)', args).group(1)) if 'lsl' in args else 0
            r = a[0][1:]
            w[r] = (w.get(r, 0) & ~(0xFFFF << sh)) | (num(a[1]) << sh)
        elif op == 'fmov' and len(a) == 2 and a[1].startswith('#'):
            s[a[0]] = float(a[1].lstrip('#'))
        elif op == 'fmov' and len(a) == 2 and a[1] in ('wzr', 'xzr'):
            s[a[0]] = 0.0
        elif op == 'movi' and len(a) == 2 and a[0][0] in 'dv' and a[1] in ('#0', '#0000000000000000'):
            s['s' + re.sub(r'\D', '', a[0].split('.')[0])] = 0.0
        elif op == 'fmov' and len(a) == 2 and a[0][0] == 's' and a[1][0] == 's':
            if a[1] in s:
                s[a[0]] = s[a[1]]
        elif op in ('fadd', 'fsub', 'fmul', 'fdiv') and len(a) == 3 and a[0][0] == 's' and a[1] in s and a[2] in s:
            x, y = s[a[1]], s[a[2]]
            s[a[0]] = x + y if op == 'fadd' else x - y if op == 'fsub' else x * y if op == 'fmul' else (x / y if y else 0)
        elif op == 'fmov' and len(a) == 2 and a[1][0] in 'wx' and a[0][0] == 's':
            v = w.get(a[1][1:])
            if v is not None:
                s[a[0]] = struct.unpack('<f', struct.pack('<I', v & 0xFFFFFFFF))[0]
        elif op.startswith('ldr') and a and a[0][0] in 'sd' and note and note.startswith('f32'):
            s[a[0]] = float(note.split()[1])
        elif op == 'scvtf' and len(a) == 2:
            v = w.get(a[1][1:])
            if v is not None:
                if v & 0x80000000:
                    v -= 1 << 32
                s[a[0]] = float(v)
        elif op in ('add', 'adr') and note and note.startswith("'"):
            strs[a[0]] = note
            last_str = note
        elif op == 'mov' and len(a) == 2 and a[1][0] in 'sv' and a[0][0] in 'sv':
            pass
    except (ValueError, AttributeError):
        pass
    if op in ('bl', 'blr') and note or op == 'blr':
        fl = ' '.join(f'{r}={s[r]:g}' for r in ('s0', 's1', 's2', 's3') if r in s)
        st = ' '.join(f'{r}={strs[r]}' for r in ('x0', 'x1', 'x2', 'x3', 'x8') if r in strs)
        text = f'{pc} {note or op}  | {fl}  {st}  ~{last_str}'
        if not grep or grep.search(text):
            print(text)
        for r in [r for r in s if r not in {f's{i}' for i in range(8, 16)}]:
            del s[r]
        strs.clear()
