# Web rewrite plan — Brave Frontier as a browser game (PWA)

Decided 2026-12-02: rewrite the client as a web app that talks to our self-hosted `bf-private-server`.

## What already exists (reused, not rewritten)
| Piece | Source |
|---|---|
| Game server: accounts, saves, summons, quests, rewards, friends | `bf-private-server` (built and tested locally, `work/TEST_LOG.md`) |
| All game data: units, skills, leader skills, items, quests, enemy waves + AI, banners | 127 client tables (`work/mst-dec/`) + server `archive/` |
| Art: UI per screen (`content/home`, `footer`, `mission_select`, `unit`, `gacha`, …), unit sprite sheets + `cgg/cgs` animation CSVs, battle effects (`sam`), backgrounds, 428 mp3 | `work/assets/content` (3.5 GB) |
| Sprite animation format | BluuArc/BFFrameAnimator-js (MIT) — reference for `cgg`/`cgs` |
| Skill/buff effect ids | BluuArc/bfmt-utilities (MIT) — reference for proc/passive ids |

## What must be written
1. **Protocol client** (`webapp/src/net/`): `/dls`, guest login with a persistent device id, encrypted `action.php` envelope (AES-128-ECB, per-request group keys), session token.
2. **Data layer**: client tables as plain JSON for the browser, produced at deploy time by `scripts/build_webdata.py` (decrypts with the git-ignored keys; output git-ignored).
3. **Renderer**: DOM/CSS for menus (original PNGs), Canvas 2D for battle and unit animations.
4. **Screens** (MVP first): title/login → home → unit list/detail → squad → summon → quest select → battle → results.
5. **Battle engine**: turn-based BF rules — normal attacks, BC/HC drops, BB gauge, BB/SBB with the most common effect ids, leader skills, element wheel, sparks, enemy AI from `ai.json`, MissionStart/MissionEnd with the server.
6. **PWA shell**: manifest, icons, service worker caching the app shell; game art is fetched from the server on demand.

## MVP order
1. Scaffold + protocol client, tested against the local server (login + Initialize).
2. Data build + asset loading + unit sprite animation demo.
3. Title/login, home, unit list/detail.
4. Summon (GachaList/GachaAction) with results.
5. Quest select → battle v1 (attacks, BB/SBB with core effects, enemy AI) → MissionEnd rewards.
6. Squad edit, fusion/evolution, friends/helpers.
7. Later: spheres, arena, raids, vortex, trials, etc. (each its own milestone).

## Architecture decisions
- **Stack**: TypeScript + Vite (dev-only deps: `vite`, `typescript`). No runtime framework and no game engine: DOM for menus, Canvas 2D for battle. AES implemented in-tree (WebCrypto has no ECB).
- **Same origin in production**: Caddy serves `webapp/dist` and proxies `/dls`, `/accounts/*`, `/bf/*`, `/content/*`, `/mst/*` to the game server, so there's no CORS and a normal public HTTPS certificate (Let's Encrypt via Caddy) works. The APK-only constraints (19-char host, private root CA, plain-HTTP content) don't apply to the web client.
- **Dev**: the Vite dev server proxies the same paths to `localhost:9960`.
- **Secrets**: request-group keys and table keys are generated into git-ignored files at build time; nothing from the APK is committed.
- **Display**: the original logic size is 320×480/568 portrait; render at that logical size and scale to fit, mobile-first.

## Risks
- Battle engine fidelity: hundreds of effect ids exist; MVP covers the common ones, others are logged and ignored.
- Server expectations: MissionEnd validation may reject results a simplified battle produces; check the handlers.
- Public hosting of game art: keep the URL private (e.g. Caddy basic auth) for 2 players.
