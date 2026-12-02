import sys, hashlib
sys.path.insert(0, sys.argv[1]); import patch_apk as P
d = open(sys.argv[2], 'rb').read()
print('lib sha256', hashlib.sha256(d).hexdigest(), 'expected original', P.LIB_SHA256)
def st(off, orig, new):
    got = d[off:off+len(orig)]
    return 'ORIGINAL' if got == orig else 'PATCHED' if new is not None and got == new else 'OTHER'
groups = {
 'FIXED(http)': P.FIXED_PATCHES, 'PURCHASE_HTTPS': P.PURCHASE_HTTPS_PATCHES, 'NEWS': P.NEWS_PATCHES,
 'RESET': P.RESET_BUTTON_PATCHES, 'RETURN': P.RETURN_PATCHES, 'VORTEX': P.VORTEX_SCENE_PATCHES,
 'NAG': P.NAG_PATCHES, 'FUSION': P.FUSION_PATCHES, 'FUSION_SLOT': P.FUSION_SLOT_PATCHES,
 'NODL': P.NODL_PATCHES, 'TALL': P.TALL_PATCHES, 'OWN_HELPER': P.own_helper_patches()}
for g, ps in groups.items():
    for off, o, n, purpose in ps:
        print(f'{g:14s} {off:#09x} {st(off,o,n):8s} {purpose[:70]}')
for off, exp, purpose in P.HTTPS_GUARDS:
    print(f'{"HTTPS_GUARD":14s} {off:#09x} {"ORIGINAL" if d[off:off+len(exp)]==exp else "OTHER":8s} {purpose}')
slot = d[P.PEM_OFFSET:P.PEM_OFFSET+P.PEM_SLOT_LEN]
print('PEM slot', 'ORIGINAL GoDaddy' if hashlib.sha256(slot).hexdigest()==P.PEM_SLOT_SHA256 else 'REPLACED', 'pem_len', slot.index(b'\0'))
for name, off, o in [('discovery', P.DISCOVERY_HOST_OFFSET, P.DISCOVERY_HOST_ORIGINAL), ('redownload', P.REDOWNLOAD_HOST_OFFSET, P.REDOWNLOAD_HOST_ORIGINAL)]:
    s = d[off:off+len(o)]
    print(name, hex(off), 'slot', len(o), 'holds', s.split(b'\0')[0], 'ORIGINAL' if s == o else '', 'tail_zero' if s[len(s.split(b"\0")[0]):] == bytes(len(s)-len(s.split(b"\0")[0])) else 'TAIL-NONZERO')
