# APK analysis — `bfrevivedV25.apk`

Analysed 2026-12-02 from a copy (`work/apk-copy.apk`); extracted parts in `work/extracted/`. Nothing from the APK was executed. Manifest decoded with `scripts/axml_dump.py` (byte reader only).

## Identity
| | |
|---|---|
| Package | `sg.gumi.bravefrontier` (Brave Frontier Global) |
| Version | `versionName 2.19.6.0`, `versionCode 11014182` |
| SDK | min 16, target 30 |
| Size | 55 MB APK, 2,068 entries |
| Build | **BF Revive** community build, already patched by `bf-private-server`'s `tools/patch_apk.py` |

## Framework
**Native C++ game (Cocos2d-x), not hybrid/web.**
- `lib/arm64-v8a/libgame.so` (42.6 MB): entire game (engine, UI, battle logic, networking). Only arm64 present (the patcher drops `armeabi-v7a`). Also `libc++_shared.so`, `libcrashlytics.so`, `libgcore.so`.
- `classes.dex` (8.2 MB): Java shell — Cocos activity `sg.gumi.bravefrontier.BraveFrontier`, account authenticator, alarms, YouTube activity, SDKs.
- `assets/` (1,375 files): built-in sprites, `.sam` animations, `_cgg/_cgs.csv` layouts, fonts only. All other art/sound and the game tables are downloaded after install (`content/`, `mst/`).
- No `assets/www`, `index.android.bundle` or `flutter_assets` → no reusable web/JS code.

Bundled SDKs: Facebook SDK, Google Play Services (ads, auth, analytics), Firebase, Google Play Billing, Tapjoy, ironSource, Vungle (ads), AppsFlyer, Crashlytics, `ch.boye.httpclientandroidlib`; OpenSSL 1.1.0 inside `libgame.so` (no TLS 1.3, per `re/notes/https_transfer_re.json`).

## Permissions
| Permission | Use | Browser equivalent |
|---|---|---|
| INTERNET, ACCESS_NETWORK_STATE, ACCESS_WIFI_STATE | game traffic | n/a |
| READ_PHONE_STATE | device id; guest login keyed to Android-ID hash. **Login fails if the "Phone" prompt is denied.** | none |
| GET_ACCOUNTS | account authenticator | none |
| READ/WRITE_EXTERNAL_STORAGE | download cache | IndexedDB |
| WAKE_LOCK, START_BACKGROUND_SERVICE | downloads, stamina alarms | partial (Notifications) |
| C2D_MESSAGE, c2dm RECEIVE | push | Web Push |
| com.android.vending.BILLING | IAP (dead) | none |
| BIND_GET_INSTALL_REFERRER_SERVICE | attribution | none |

## Activities / components
- `sg.gumi.bravefrontier.BraveFrontier` — MAIN/LAUNCHER + VIEW deep links; the entire game runs here (every screen is a Cocos2d scene in `libgame.so`).
- `YoutubeActivity`, `AlarmReceiver`, `account.AuthenticationService`, application `AFApplication`.
- SDK activities: Facebook, Google Sign-In, Billing proxy, Tapjoy, ironSource, Vungle.

## Server configuration found in the binary
Offsets from `work/server-src/bf-private-server/tools/patch_apk.py`:

| Offset | Original v2.19.6 | This APK |
|---|---|---|
| `0x232711F` boot discovery host | `api-sl.bfww.gumi.sg` | `api.bfrevive.net` |
| `0x23270E6` MST repair host | `bravefrontier-dlc-130.s3-website-us-west-1.amazonaws.com` | `cdn.bfrevive.net` |
| `0x2353443` Credits button art | `menu_credit_btn1` | `menu_reset_btn_1` |

- `libgame.so` SHA-256 `2eab8e30…` ≠ patcher's `LIB_SHA256` `076c8ed1…` → the stock patcher refuses this APK.
- `https://` prefixes are kept, consistent with `--https` mode with a private root CA in the PEM slot at `0x2318F2F`; public TLS verification of `api.bfrevive.net` fails (`ssl_verify_result=20`), as expected. Details: `work/APK_REPATCH.md`.
- Other strings: `https://api-sl.gl.gumi.sg/` (dead official), `https://discord.gg/EmKEcR3ju4` (BF Revive), an added "Secure your account? Add an email and password…" prompt.

Reachability 2026-12-02 (harmless GETs): `http://api.bfrevive.net/dls` → **200** (game server live, 172.237.163.131); `https://api.bfrevive.net/` → TLS fails publicly (private CA); `https://cdn.bfrevive.net/` → 404 at root (up, Cloudflare); `https://bfrevive.net/` → 200, "BF Revive: Brave Frontier Global Fan Revival Server" (game distributed only via Discord).

## Why a PWA rebuild is infeasible
All logic, rendering, battle simulation and UI are compiled ARM64 code; there is no source, web layer or JS to reuse. A browser version would mean reimplementing the game from scratch (~200 scenes, battle engine, `.sam`/`_cgg`/`_cgs` formats). The client also depends on the encrypted protocol (`work/API.md`), a device id, and plain-HTTP content downloads that an HTTPS page would block as mixed content.

## What we did instead
Goal: run our own `joppe2001/bf-private-server` (C++23, Drogon, SQLite) for 2 players.
1. **Game data located.** The decompfrontier-linked archive `assets.zip` (3.3 GB, R2) has `assets/content/` (78,870 files, 3.5 GB) and `assets/mst/` (147 encrypted `.dat`). Listed and partially fetched with HTTP range requests (`scripts/remote_zip_list.py`, `remote_zip_extract.py`); later downloaded in full, path-checked, extracted to `work/assets/`, zip deleted.
2. **Table keys recovered: 127/127.** Tables are `base64(AES-128-ECB(json))` with an 8-char key zero-padded to 16 bytes. `scripts/mst_bruteforce.py` tried every 8-char alphanumeric window in `libgame.so` (~284k candidates) against each table's first block, then verified with a full decrypt + JSON parse (~8 s). Keys in `work/mst-keys.json` (git-ignored, secret); plaintext tables in `work/mst-dec/` (`scripts/mst_decrypt_all.py`).
3. **Server tables assembled** in `work/server-src/bf-private-server/server/deploy/mst/` — all 127 files the server loads: 126 from `Seltraeh/server` `deploy/mst/`, plus `raid_boss_parts_mst.json` built from decrypted table `w8Phatd4` (v78, 865 rows), identified by matching the `RaidBossPartsMst` keys in `server/packet-generator/assets/mst/raid.kdl`, wrapped as `{"F_RAID_BOSS_PARTS_MST": [...]}`.
4. **Curated data** (`archive/`) copied from `joppe2001/bf-private-server-data`.

Remaining: build/run the server, re-point the APK (`work/APK_REPATCH.md`, `scripts/repoint_apk.py`), deploy (`DEPLOY.md`).

## Won't work self-hosted
In-app purchases, ads, Facebook login and push (vendor backends gone); the `api-prod-player.bfww.gumi.sg` `/player` call is never redirected by `/dls` (`re/notes/android_boot_re.json`); unimplemented requests answer "not available yet" (`server/scripts/audit_handlers.py`).
