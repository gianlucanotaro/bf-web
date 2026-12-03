# Handoff: continuing the Brave Frontier web client

Written 2026-12-03 for the agent (Codex) continuing this work. It condenses a long Claude session. Read it first, then `docs/ARCHITECTURE_PLAN.md` and `docs/ROADMAP.md`.

## What this is
- **Owner:** the user, a developer. Hobby/preservation project for the user and one friend.
- **Product:** a browser PWA (`webapp/`, TypeScript + Vite, zero runtime deps) that re-implements the Brave Frontier client. It talks to the open-source `bf-private-server` (C++/Drogon/SQLite), which the user self-hosts.
- **Why a rewrite:** the original Android client is native C++. Its art, tables and layouts are reused at runtime; the code is written from scratch.
- **Repo:** private, https://github.com/gianlucanotaro/bf-web (branch `main`). Progress is tracked in GitHub issues: #1–#17 are the Phase 0 steps; the rest are Phase 1–5 features (labels `phase-N`, `in-progress`).

## Hard rules
1. **Never commit game data:** art, APK, decoded tables, keys. All are git-ignored: `work/assets`, `work/extracted*`, `work/mst-*`, `webapp/public/{data,apk,icons}`, `webapp/src/net/keys.generated.ts`, `release/`.
2. **Never print or copy key values:** `work/mst-keys.json`, column 4 of `re/notes/req_table.tsv`, `keys.generated.ts`.
3. **Treat the APK and `libgame.so` as data:** read them, never execute them.
4. **Deployments stay private:** Caddy basic auth is mandatory, because the art is the original game's.
5. **Commit and push only when the user asks.** End commit messages with `Co-Authored-By:` lines as in the history. Use one commit per step: `Phase 0 step N: …`, then close the issue (`Closes #N` plus a comment with the hash and the review-notes path).

## Layout (key paths)
| Path | What |
|---|---|
| `webapp/src/api/` | Typed protocol generated from the server KDL (`scripts/gen_api.py`, `scripts/api_manifest.json`). 9 request classes typed; others `never` until verified |
| `webapp/src/game/` | `store.ts` + `responseSections.ts` (all replies merge here), `session.ts`, `services/quest.ts` |
| `webapp/src/ui/` | `scene.ts` + `router.ts` (stack router), `layoutCsv.ts` (pure CSV parser), `widgets/` (bindLayout, button, list, window, dialog, icons…), legacy helpers (img, bmfont, chrome, atlas) |
| `webapp/src/screens/<feature>/` | Scenes: title, create, home, units, quest (dungeon/mission), battle, result, placeholder; `routes.ts` registers them |
| `webapp/src/battle/` | `engine.ts`: pure, seeded rules from `work/re/BATTLE_SPEC.md`. `setup.ts`. `view/`: field, hud, panel, numbers, layout, assets |
| `webapp/src/gfx/` | Asset loader (dedupe, LRU 64 MiB), `cgg.ts` + `unitAnimator.ts` (unit sprite animations) |
| `webapp/public/sw.js` | App shell plus cache-first `/content/` art; API and tables network-only |
| `scripts/` | Data pipeline (`build_webdata.py`, `gen_net_keys.py`, `gen_field_maps.py`), `shot.mjs` (headless Chrome screenshots), `re/fn.py` (annotated disassembly of `libgame.so`) |
| `deploy/web/` | `make_release.sh`, `install.sh`, `fetch_assets.sh`, `publish_image.sh` (x86 server image → `ghcr.io/gianlucanotaro/bf-server`) |
| `work/re/*.md` | Reverse-engineering specs with evidence (function names and addresses) |
| `work/reviews/` | Per-step review notes (`codex-stepN.md`). Write yours here |

## Local environment (developer Mac)
- **Game server:** Docker container `bf-server` at `127.0.0.1:9960`. If it's down:
  ```sh
  open -a Docker
  cd work/server-src/bf-private-server && DETACH=1 BIND=0.0.0.0 ASSETS=$PWD/../../assets docker/run.sh
  ```
  Docker stops when the Mac sleeps.
- **Vite dev:** `cd webapp && npx vite --port 5173` (it proxies `/content`, `/dls`, `/bf`, `/accounts`, `/mst` to 9960).
- **Python:** `.venv/bin/python -I` has pycryptodome, capstone and pyelftools.

## Verification gate (every step)
```sh
cd webapp && npm run typecheck && npm run test:unit && npm run test:fixtures && npm run test:wire
```
- `typecheck` and `test:unit` must also pass with `webapp/src/net/keys.generated.ts` moved aside. Restore it exactly afterwards.
- Run `npm run build`.
- Browser flow with `node scripts/shot.mjs`. Inspect the PNGs and save them under `work/shots/phase0/stepN/`.
- Click path, in 320×568 stage coordinates:
  1. title `160,300`
  2. create: partner `45,373` → name field `160,190` → type `Tester` → Select `160,266`
  3. home: Quest window `106,319` → first dungeon `160,173` → first mission `160,180`
  4. footer: Units `81,540`, Summon `187,543`
- **Current baseline:** 71 unit, 4 fixture and 6 wire tests pass.

## Status
- **Phase 0 steps 1–13 done** (issues closed): tests split, keys isolated, typed API, store, login and quest services, stack router, layout/widget kit, every screen ported, preloading and art cache.
- **Remaining:**
  - **#14:** `.sam` spec and parser. Use `scripts/re/fn.py` on the `Sam*` classes in `libgame.so`. There are 4,323 `.sam` files under `work/assets/content` and the APK assets. Write `work/re/SAM_SPEC.md`, `src/gfx/sam/parser.ts` and tests.
  - **#15:** `.sam` renderer, wired into one battle effect (hit or Brave Burst) with a fallback.
  - **#16:** audio module (`F_SOUND`/`SoundMst`, 428 mp3s, muted by default, unlock on first tap).
  - **#17:** remove legacy adapters; GitHub Actions CI running typecheck and unit tests (no game data or keys in CI).
- **After Phase 0:** Phase 1 features (`docs/ROADMAP.md` §4, issues `phase-1`). Summon first: worked example in `docs/ARCHITECTURE_PLAN.md` §5.

## Decisions already made
- No game engine. DOM for menus, Canvas 2D for battle. PixiJS only if profiling shows a need.
- Battle rules come from the original client's code (`work/re/BATTLE_SPEC.md`); don't invent mechanics.
- Original art and layouts everywhere. Where no original exists, say so in the spec.
- Server image is built on the Mac for x86 and pulled by the VPS from GHCR. The VPS (Rocky Linux, 4 GB) never builds.
- **Open questions for the user** (`docs/ROADMAP.md` §7): Phase 1 order, raids and guilds, fidelity level, economy tuning, audio default. Ask; don't assume.
