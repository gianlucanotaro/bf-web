# Brave Frontier web client

This is an installable browser client (PWA) for a privately self-hosted Brave Frontier server running the open-source `bf-private-server`. It is a hobby and preservation project for the owner and one friend. The original Android client is native C++, so the browser client was written from scratch in TypeScript with Vite and has no runtime dependencies.

This is a code-only repository. Game art, the APK, decoded game tables, and keys are excluded by Git ignore rules and supplied by the operator at build or run time. See [SERVER_SETUP.md](SERVER_SETUP.md) for asset setup. Keep deployed instances private. The deploy kit enforces HTTP Basic authentication.

This project is unaffiliated with the game's publishers. All trademarks belong to their respective owners.

## Current features

- Guest login, new player setup with starter choice, home, and the unit list.
- Quest, dungeon, and mission selection for the supported story area.
- Turn-based battles with one unit commanded at a time. Tap a unit to attack, swipe up to use Brave Burst when available, or enable AUTO. The engine lives in [webapp/src/battle/](webapp/src/battle/) and follows the rules documented in [BATTLE_SPEC.md](work/re/BATTLE_SPEC.md).
- Battle results with rewards returned by the server.
- Installable PWA with app-shell caching.

Summoning, squad editing, fusion, evolution, and unit sorting and filtering are still missing. The client uses fallback visuals for the Brave Burst cut-in and hit effects in place of the original `.sam` effects.

## Repository layout

| Path | Purpose |
| --- | --- |
| `webapp/` | Vite app, PWA manifest, and service worker |
| `webapp/src/net/` | Game protocol, guest login, and request encryption |
| `webapp/src/data/` | Packet schemas and game table loading |
| `webapp/src/battle/` | Battle engine, mission protocol, and battle rendering |
| `webapp/src/gfx/` | Asset loading and unit sprite animation |
| `webapp/src/ui/` | Shared menu layout, rendering, and navigation |
| `webapp/src/screens/` | Login, menus, battle screen, and results |
| `webapp/src/game/` | Shared player session state |
| `webapp/tests/` | Unit and live-server tests |
| `scripts/` | Local asset preparation and code and data generators |
| `scripts/re/` | Tools for inspecting the original client |
| `deploy/web/` | Release packing, asset fetching, Docker Compose, and Caddy setup |
| `work/` | Project notes and Git-ignored local working data |
| `work/re/` | Battle rules and UI specifications |

## Development quickstart

Use Node.js 22, Python 3 with a virtual environment at `.venv/` containing `pycryptodome`, and Docker. Prepare the local working data under `work/`, including the server checkout at `work/server-src/bf-private-server/`, game assets, extracted APK assets, and table keys. See [SERVER_SETUP.md](SERVER_SETUP.md) and [work/ANALYSIS.md](work/ANALYSIS.md) for the required inputs.

From the repository root, generate the network keys, packet schemas, and browser tables, then prepare the bundled art and PWA icons.

```sh
.venv/bin/python scripts/gen_net_keys.py
.venv/bin/python scripts/gen_field_maps.py
.venv/bin/python scripts/build_webdata.py
.venv/bin/python scripts/copy_apk_assets.py
.venv/bin/python scripts/make_icons.py
```

Build and start the local game server with the server checkout's `docker/build.sh` and `docker/run.sh`. See [work/TEST_LOG.md](work/TEST_LOG.md) for the local setup. Vite proxies game requests to the local server on port 9960 by default.

```sh
cd webapp
npm ci
npx vite
```

Open [http://localhost:5173](http://localhost:5173).

Run the tests from `webapp/`. The live tests need the local game server running.

```sh
node --experimental-strip-types --no-warnings --test tests/*.test.ts
```

## Deployment

Follow [SERVER_SETUP.md](SERVER_SETUP.md) to deploy or update a private instance.

1. Run `deploy/web/make_release.sh` on the development machine.
2. Copy the release to the server. Copy the game assets separately or run the bundled `fetch_assets.sh` on the server.
3. Run the bundled `install.sh` on the server to start the stack with HTTPS and HTTP Basic authentication.

## Documentation

| Document | Covers |
| --- | --- |
| [SERVER_SETUP.md](SERVER_SETUP.md) | Private deployment, assets, updates, and backups |
| [work/REWRITE_PLAN.md](work/REWRITE_PLAN.md) | Web rewrite plan and architecture |
| [work/ANALYSIS.md](work/ANALYSIS.md) | Original Android client and game data analysis |
| [work/API.md](work/API.md) | Client–server protocol |
| [work/re/BATTLE_SPEC.md](work/re/BATTLE_SPEC.md) | Battle mechanics |
| [work/re/BATTLE_UI_SPEC.md](work/re/BATTLE_UI_SPEC.md) | Battle layout, controls, and effects |
| [work/re/MENU_UI_SPEC.md](work/re/MENU_UI_SPEC.md) | Menu layouts and navigation |

## Credits

- `bf-private-server` (AGPL-3.0) and the decompfrontier and Seltraeh server forks.
- BluuArc's `BFFrameAnimator-js` and `bfmt-utilities` (MIT), used as references for sprite animation formats and skill effect IDs.
