# Re-pointing the BF Revive APK at our own server

Input: `bfrevivedV25.apk` (Brave Frontier Global 2.19.6.0, `sg.gumi.bravefrontier`, versionCode 11014182,
minSdk 16 / targetSdk 30). All analysis was done on copies in `work/`. Nothing from the APK was executed.

## What BF Revive did

The APK was patched by bf-private-server's own `tools/patch_apk.py` in **`--https` mode with a private
root CA**, then signed with a key named `BF-LOCAL` (v1 `META-INF/BF-LOCAL.SF/.RSA` plus a v2 signing block).

- `libgame.so` sha256 is `2eab8e30…b314`, not the original `076c8ed1…ad95`. That's why the stock
  `patch_apk.py` refuses this APK.
- **Pinned root** (slot `0x2318F2F`, 680-byte PEM): `O=BF Revive, CN=BF Revive Root CA`,
  self-signed, EC P-256, `CA:TRUE pathlen:0`, keyCertSign/cRLSign. Valid from 2026-10-15 to 2046-10-10.
  SHA-256 fingerprint `FB:8E:07:B8:…:DE:51`. Only the public certificate is in the APK; the key is not.
- **Hosts:** the only BF Revive strings in the whole APK are two slots in `libgame.so`:
  - `0x232711F` `/dls` discovery host = `api.bfrevive.net` (20-byte slot, so **max 19 chars**)
  - `0x23270E6` MST re-download host = `cdn.bfrevive.net` (57-byte slot, max 56 chars)
- There are no BF Revive hosts or IPs in `classes.dex`, `resources.arsc`, `res/` or `assets/`.
- The other host strings are leftovers that the patched flow doesn't use: `api-sl.gl.gumi.sg`,
  `api-prod-player.bfww.gumi.sg`, `ios.bfww.gumi.sg`, `dv5bk1m8igv7v.cloudfront.net` and an old S3 bucket.
  Also present: a BF Revive Discord invite and an "add an email and password" string. Those come from
  extra BF Revive changes that aren't in the public tool, and they don't affect networking.
- The manifest has no `usesCleartextTraffic` and no `networkSecurityConfig`. Game traffic goes through
  native libcurl in `libgame.so`, which the Java cleartext policy doesn't cover. That's why the stock
  plain-HTTP mode and the plain-HTTP asset downloads work.

### Patch-site table (constants from `patch_apk.py`)

| Group | Sites | State in BF Revive lib |
|---|---|---|
| Discovery / re-download host slots | 2 | OTHER: `api.bfrevive.net` / `cdn.bfrevive.net`, NUL-padded |
| FIXED_PATCHES (`https://` → `http://`: getPhpUrl literal, GumiLiveManager::init, reinitEndPoints) | 7 | ORIGINAL (still https) |
| PURCHASE_HTTPS_PATCHES (getPurchasePhpUrl → `https://`) | 2 | PATCHED |
| HTTPS_GUARDS (BIO_new_mem_buf, type names around the PEM slot, `https://` literal) | 4 | ORIGINAL |
| PEM slot | 1 | REPLACED (BF Revive Root CA) |
| NEWS, RESET_BUTTON, RETURN, VORTEX_SCENE, NAG, FUSION, FUSION_SLOT, NODL, OWN_HELPER | 37 | all PATCHED |
| TALL (`--tall`) | 1 | ORIGINAL (not applied) |

The bundled patch assets (`assets/menu_reset_btn_{1,2}.png`, `assets/layout_unit_mix_mn10.csv`) are
already in the APK. `lib/armeabi-v7a` was already dropped.

## The tool: `scripts/repoint_apk.py`

It imports the offsets and byte tables from `work/server-src/bf-private-server/tools/patch_apk.py`
(override with `--patcher`) and rewrites only the sites that differ per server:

- `--host` writes the `/dls` slot. `--cdn` writes the re-download slot and defaults to `--host`.
- `--http` applies the 7 FIXED_PATCHES (verified ORIGINAL first; already-http is accepted).
- `--root-ca PEM` replaces the pinned root. It's checked with `patch_apk.load_root_pem`: one CA cert,
  CA:TRUE plus keyCertSign, and it must fit the slot.
- It verifies all guards and confirms the gameplay patches are present, refusing on any mismatch.
  It refuses the original unpatched client (use `patch_apk.py` for that) and never writes over its input.
- It drops `META-INF/*.SF|RSA|EC|DSA` and `MANIFEST.MF`. Rewriting the zip also drops the v2 signing block.
  **The output is unsigned.**

### Test results (on `work/apk-copy.apk`)

- `--host 127.0.0.1:9960 --http` produced `work/test-repointed.apk`. A byte diff of `libgame.so` shows
  12 changed runs, **all inside the intended sites** (2 host slots, the `https://` literal, 6 instructions).
  No other zip entry changed. Compression types are preserved. The 3 signature files were removed.
- `--root-ca` (throwaway test CA, `work/repatch/test-ca.pem`, key deleted) with `api.example.net` /
  `cdn.example.net`: the pinned PEM in the output equals the test CA.
- Refusals work: a host of 20 or more characters, and `--root-ca` on an http-downgraded APK.
  Re-running `--http` on an already-http output just re-points it.
- **Not yet tested on a phone.** Signing tools and adb aren't installed.

### Signing (separate step; tools not installed yet)

```bash
brew install --cask android-commandlinetools            # provides sdkmanager
sdkmanager --sdk_root="$HOME/Library/Android/sdk" "build-tools;36.1.0" "platform-tools"
BT="$HOME/Library/Android/sdk/build-tools/36.1.0"
keytool -genkeypair -keystore signing/bf-local.keystore -alias bf-local -keyalg RSA -keysize 2048 -validity 10000
"$BT/zipalign" -f -p 4 OUT-unsigned.apk aligned.apk
"$BT/apksigner" sign --ks signing/bf-local.keystore --ks-key-alias bf-local --out BraveFrontier-mine.apk aligned.apk
"$BT/apksigner" verify BraveFrontier-mine.apk
```

The new signature differs from BF Revive's, so Android won't install it over the BF Revive app.
Uninstall that first. Its local data, including the BF Revive account link, will be lost, so note the
transfer code if you want to keep that account on their server.

## Recommendation

**(a) Local testing (Mac plus phones on the same Wi-Fi, or USB):** use `--http`.
- Same Wi-Fi, both phones: `--host <Mac LAN IP>:9960 --http`, then start the server with `BIND=0.0.0.0`
  (`docker/run.sh`). The Mac's LAN IP must stay fixed; set a DHCP reservation.
- USB, one phone: `--host 127.0.0.1:9960 --http` plus `adb reverse tcp:9960 tcp:9960`
  (`tools/device_run.sh`).
- The local server serves `/content` and `/mst` itself, so `--cdn` can stay at the default.

**(b) Internet server for 2 players:** use `--root-ca` with **our own** root CA. This matches what
BF Revive does and what the repo documents (DEPLOYMENT.md "HTTPS client build").
1. Create a root CA once (EC P-256, `CA:TRUE`, keyCertSign) and keep the key offline.
2. Run `tools/mint_leaf_cert.sh api.<yourdomain>` and install the leaf in Caddy's `tls/`. TLS 1.2 must
   stay enabled, because the client's OpenSSL 1.1.0 has no TLS 1.3.
3. Run `repoint_apk.py --host api.<yourdomain> --cdn cdn.<yourdomain> --root-ca root.pem`, then sign.
4. If DNS is on Cloudflare, the API record must be **DNS only**, not proxied, because the pinned client
   rejects Cloudflare's certificate.

`--http` against an internet server also works and is simpler. The cost is that login session tokens
and account transfer codes travel in cleartext. That might be acceptable for 2 friends on a throwaway
server, but `--root-ca` is preferred.

## Caveats

- **Assets are always plain HTTP.** The client's asset loader hard-codes `http://` (ARCHITECTURE.md §5),
  so the resource host named in `/dls` (or the `--cdn` slot during MST repair) must answer over plain HTTP.
  With a Cloudflare CDN, turn off "Always Use HTTPS" and HSTS for that host.
- **Host length:** the API host must be at most 19 characters including `:port`, e.g. `api.example.net`
  or `203.0.113.11:9960`. Pick a short domain.
- **Changing the root later** means building and installing a new APK.
- `--https` mode in `patch_apk.py` also points getPurchasePhpUrl at the `https://` literal. In `--http`
  mode that literal becomes `http://`, so purchase calls go over http too. Purchases are irrelevant here.
- Not verified on a device yet. Whether the client boots and logs in against our server is still
  untested.
