# Client ↔ server protocol (Brave Frontier v2.19.6)

Summarised from `work/server-src/bf-private-server` (`docs/ARCHITECTURE.md`, `re/notes/*`, `server/gimuserver/controller/*.hpp`, `server/gimuserver/utils/BfCrypt.cpp`). **Keys deliberately omitted**; they live in the client binary, `re/notes/req_table.tsv` (column 4) and `work/mst-keys.json`.

## Hosts
| Role | This APK | Notes |
|---|---|---|
| Discovery + API | `api.bfrevive.net` (baked in at `0x232711F`) | self-hosted: our host |
| Resources (content/mst) | named by `/dls` (`resource`); repair host `cdn.bfrevive.net` | **plain HTTP only** — the asset loader hard-codes `http://` |
| `api-prod-player.bfww.gumi.sg/player` | not redirectable via `/dls` | dead |

## 1. Boot discovery — `GET /dls`
- Query: `PARAM` = AES-encrypted `OS=2&APP_VERSION=<n>[&EXTRA_PARAM=…]`, `TOKEN` = unix time, `SECRET` = hex `HMAC-SHA256(TOKEN)`. The server need not verify them.
- Response: `{"SREE":"<base64>"}`; SREE is AES-128-CBC (fixed key/IV) of JSON with `game` (API host[:port]), `resource` (content host), `gumilive` (login host), `bgimage`, `force` (`"1"` blocks login), `force_msg`.
- **All values must be JSON strings**; the base64 must be ≤ 512 chars (≈ 383 bytes of JSON) or the client `abort()`s.
- Server: `DlsController` (`/dls`), `BfCrypt.cpp` (`kMaxSreeBase64 = 512`).

## 2. Login
- `GET /accounts/guest/login/`: account keyed to an Android-ID hash; the reply carries a fresh random session token that later game requests must carry. Also `/accounts/guest/get/`, `/accounts/game_user/update/` (`AccountController`).
- Transfer codes: 10 digits + password, stored hashed, single-use, expiring (`re/notes/https_transfer_re.json`).

## 3. Game actions — `POST /bf/gme/action.php`
- JSON envelope: header field `header.id` = **request group id**; `body` = `base64(AES-128-ECB(json, key[group]))`, PKCS#7. Reply uses the same envelope (`BfCrypt.cpp`, `GmeController::HandleGame`).
- The client's per-class route name (`/actionSymbol/<id>.php`) identifies the request class; `GmeControllerHandlers.cpp` dispatches on group id to `gimuserver/gme/handlers/`.
- Unknown/refused groups get a "not available yet" reply and are routed Home.

| Request | Route (`/actionSymbol/…`) | Group id |
|---|---|---|
| InitializeRequest | `qHNx5D4d.php` | `MfZyu1q9` |
| GetUserInfoRequest | `1TU6SdK4.php` | `cTZ3W2JG` |
| MissionStartRequest | `I4vTo3Xw.php` | `jE6Sp0q4` |
| MissionEndRequest | `QNa7hKX9.php` | `9TvyNR5H` |
| GachaListRequest | `10H9SrVL.php` | `Uo86DcRh` |
| GachaActionRequest (summon) | `yCFp2I8f.php` | `F7JvPk5H` |
| FriendSearchRequest | `v7PrMJ9h.php` | `umNt8M7i` |
| FriendApplyRequest | `F8LWts2x.php` | `WUNi08YL` |
| RaidMissionStartRequest | `83b9tuTk.php` | `2qDW9NBU` |
| RaidMissionEndRequest | `q7m1XntM.php` | `vgin9Mf1` |

Full list (278 request classes): `re/notes/req_table.tsv` (class, route, group id, AES key — omit the key column if sharing). Response group map: `re/notes/resp_keys.tsv`; obfuscated field keys: `re/notes/reqmap.json`; not-yet-implemented: `re/notes/missing_requests.json`.

## 4. Side routes (`GmeController.hpp`)
`GET /bf/gme/featureCheck.php` (feature flags, `system/features.json`), `GET /bf/gme/action/getServerTime.php`, `POST /bf/gme/action/Daily_login.php`, `GET /bf/gme/maintenanceClient.php` (empty body = no maintenance), `GET /bf/gme/summonRotation.php`, `summonUnits.php`, `eventRotation.php` (public JSON for the Discord bot), `forgeStatus.php`, `forgeClears.php` (overlay status).

## 5. Downloads — content and client tables
- Paths: `<resource>/content/…` (art, sound) and `<resource>/mst/…`.
- Client tables: `content/<TABLE>/manifest.json` names a version and parts `Ver<N>_<tableId>[_<part>].dat`; each part is `base64(AES-128-ECB(json array, per-table key))`.
- `InitializeRequest` announces table versions; the client downloads a table only when the announced version differs from its cache and **never re-downloads a version it already holds** — versions must only go up.
- Production: `bf-cdn` Worker (`cdn-worker/`) serves R2 by exact key → aliases → file name → placeholder image/404. Locally the game server serves `document_root` (`game_content/`) with the same fallback.

## Example payload shapes
- `/dls` decrypted: `{"game":"api.example.com","resource":"cdn.example.com","mstv":"21900","gumilive":"api.example.com/","bgimage":"/wallpaper/title_logo20151028.jpg"}`
- Table row (unit, obfuscated keys) under wrapper `{"2r9cNSdt": [ ... ]}`.
