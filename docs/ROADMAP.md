# Roadmap — completing the Brave Frontier web client

Status: draft for discussion (2026-12-03). Owner: you. Implementers: Claude agents (game fidelity) + Codex (infra, reviews, tests).

## 1. Where we are

| Area | State |
|---|---|
| Server (`bf-private-server`) | Runs on the VPS. ~80 feature handlers implemented: quests, summon, fusion/evolve/sell, spheres/items/crafting, friends/helpers, arena, colosseum, guilds, raids, Frontier Gate, trials, vortex, town, achievements, daily tasks, journal, gifts/presents, exchange. |
| Web client | Login/new player, home, unit list, quest/dungeon/mission select, battle (original rules for the core, original HUD), results. Installable PWA, private deployment, image on GHCR. |
| Data | 102 client tables decoded; server data complete; 33 minor tables still unmapped (minigames, chronology, some summoner-gear tables). |
| Reverse engineering | `scripts/re/fn.py` reads `libgame.so` (89k symbols). Specs: `work/re/BATTLE_SPEC.md`, `BATTLE_UI_SPEC.md`, `MENU_UI_SPEC.md`. |

**Conclusion:** the remaining work is almost entirely *client* work: screens, their server calls, and battle completeness. The server rarely needs changes.

## 2. Principles

1. **Original first.** Every screen comes from the original scene code + `layout_*.csv` + original art, documented in a spec with evidence (function/address). Our own design only where no original exists, and listed as such.
2. **Server is the source of truth.** The client never invents rewards or state; it renders server replies and only simulates battles (as the original did).
3. **One feature = one vertical slice**: spec → typed API → state → screen → tests → screenshots → commit. Small, reviewable, shippable.
4. **No copyrighted material in git.** Art, tables, keys stay generated/git-ignored; deployments stay private.
5. **Every slice ships.** `main` always deploys; unfinished features hide behind the existing "Coming soon" placeholder.

## 3. Architecture

Today's code got us here fast, but each screen hand-encodes requests, keeps its own state and positions DOM nodes manually. That won't scale to ~60 screens. Proposed target, in layers (each layer only uses the ones below it):

```
screens/<feature>/        Scenes: one folder per feature (scene + widgets + spec link)
  ↑
ui/  scene kit            Scene lifecycle, layout-CSV binding, widgets (list, window, button,
                          tabs, dialog, bitmap text, unit icon, scroll), transitions, input
  ↑
game/  state + services   Store (user, units, items, team, friends …), per-feature services
                          that call the API and merge server deltas into the store
  ↑
api/   typed protocol     Generated request/response types + encoders from the server KDL
  ↑
net/  data/  gfx/  audio/ Transport + crypto, tables, renderers (cgg, sam, atlas, fonts), sound
battle/                   Pure engine (rules) + view (renders engine events); no DOM in engine
```

### 3.1 Typed API generated from the server schemas  *(highest leverage)*
- Today: `encode({...}, 'LoginInfoReq')` with string field names, checked only at runtime.
- Target: `scripts/gen_api.py` reads `packet-generator/assets/**/*.kdl` + `re/notes/req_table.tsv` and emits `webapp/src/api/generated.ts`: one typed function per request (`api.gachaAction({...}): Promise<GachaActionResp>`), typed responses, enums. Compile errors replace runtime surprises; agents stop re-deriving keys.
- Keys stay in the git-ignored `keys.generated.ts`.

### 3.2 One store, server deltas merged in one place
- The original client keeps a global user cache that every response updates (responses carry partial `teamInfo`, `unitInfo`, `warehouseInfo` …).
- Target: `game/store.ts` with typed slices (team, units, items, friends, clearMissions, gifts, …) and a single `applyResponse(resp)` that merges any known section, called by the API layer for every reply. Screens subscribe to slices. No screen calls `session.refresh()` by hand anymore.
- Tiny observable store, no framework dependency.

### 3.3 Scene kit driven by the original layouts
- Most original screens have a `layout_*.csv` (positions, sizes, fonts) plus atlas art. Build `ui/scene.ts`: `class Scene { layout; mount(); unmount(); onBack() }` + widgets that take a layout id: `L.button('ok_btn', art, onTap)`, `L.text('quest_name', str)`, `L.list('unit_list', items, renderRow)`.
- Shared widgets used by dozens of screens: header/footer (done), window frame, dialog/confirm, tabbed list with scroll bar, unit icon (rarity frame + element + level), item icon, reward popup, sort/filter panel, number font.
- Router gets a **stack** (back button = pop), scene transitions, and a loading veil.

### 3.4 Graphics: `.sam` effects + asset pipeline
- `.sam` (Brave Burst effects, hit sparks, summon animations, UI animations) is the biggest missing renderer. One parser/renderer unlocks battle effects, the summon gate, level-up and many UI flourishes. Needs RE of the `Sam*` classes (spec + renderer + tests against several files).
- Asset manager: preload per scene (from its spec's asset list), decode once, LRU-free images; service worker cache-first for `/content/*` (art never changes) → fast second launch, less server load.

### 3.5 Battle as plugins
- Engine stays pure; add a **proc registry**: `procs/<id>.ts` each implementing one proc (damage, heal, buff, ailment, BB fill, …) with tests from the RE spec. Same for passives (leader/extra skills, spheres) and enemy AI actions. Coverage report: which proc ids exist in the tables vs implemented.
- Battle modes reuse the engine with a mode adapter: quest, trial, vortex, frontier gate, arena (AI vs AI), raid (co-op later).

### 3.6 Audio
- 428 mp3s in `content/` (BGM + SE) + `F_SOUND`/`SoundMst`. Small `audio/` module: BGM per scene, SE per event, mute setting, unlock on first tap (mobile rule).

### 3.7 Quality gates
| Gate | Tool |
|---|---|
| Types | `tsc --noEmit` |
| Unit tests | `node --test` (engine, parsers, store, api codegen) |
| Wire tests | live tests per feature against a local server (as today) |
| Visual | `scripts/shot.mjs` flows per screen, screenshots attached to the PR/commit |
| Review | Codex read-only review per slice |
| CI | GitHub Actions: tsc + unit tests on every push (no art/keys needed); wire/visual tests run locally |

## 4. Feature plan

Size: S ≈ ½ day, M ≈ 1–2 days, L ≈ 3–5 days, XL = more (agent time incl. RE).

### Phase 0 — Foundations (do first; everything after gets faster)
| # | Item | Size |
|---|---|---|
| 0.1 | Typed API codegen (§3.1) and migrate existing calls | M |
| 0.2 | Store + `applyResponse` (§3.2), remove manual refreshes | M |
| 0.3 | Scene kit: stack router, widgets, layout binding (§3.3); port existing screens | L |
| 0.4 | `.sam` parser + renderer (§3.4) | L |
| 0.5 | Asset preloader + SW art cache | S |
| 0.6 | Audio module (§3.6) | S |
| 0.7 | CI (tsc + unit tests) | S |

### Phase 1 — Core loop (what makes it "the game")
| # | Feature | Server | Size |
|---|---|---|---|
| 1.1 | Summon: gate list, banners, summon animation (`.sam`), results | Gacha ✔ | L |
| 1.2 | Unit detail (stats, skills, leader/extra skill, evo path) | ✔ | M |
| 1.3 | Squad edit (decks, leader, friend slot) | DeckEdit ✔ | M |
| 1.4 | Fusion, evolution, sell, favorites | UnitMix/UnitEvo/UnitSell ✔ | L |
| 1.5 | Friends + helper selection before quests | Friend* ✔ | M |
| 1.6 | Gift box / presents, login bonus, daily login | Present/GetGiftInfo ✔ | M |
| 1.7 | Energy regen, level-up popups, EXP bars | ✔ | S |
| 1.8 | World map: all lands/areas/dungeons (not only area 100), dungeon keys | AreaInfo ✔ | M |
| 1.9 | Battle: full HUD effects (sparks, crits, weakness), BB/SBB/UBB cut-ins via `.sam`, guard UI | — | L |

### Phase 2 — Battle completeness
| # | Item | Size |
|---|---|---|
| 2.1 | Proc registry + coverage report; implement the top ~40 procs by usage | XL |
| 2.2 | Status ailments, buffs/debuffs icons, resistances | L |
| 2.3 | Leader/extra skills, spheres in battle, passive conditions | L |
| 2.4 | Items in battle (potions, revives) + item bar | M |
| 2.5 | Enemy AI conditions/actions from `ai.json`, boss mechanics | L |
| 2.6 | Golden tests: replay recorded battles against spec numbers | M |

### Phase 3 — Progression content
| # | Feature | Server | Size |
|---|---|---|---|
| 3.1 | Items: inventory, spheres equip, crafting (ItemMix), town facilities | ✔ | L |
| 3.2 | Vortex dungeons, daily/limited dungeons | ✔ | M |
| 3.3 | Trials, Research Lab | ✔ | M |
| 3.4 | Frontier Gate / Frontier Hunter | ✔ | L |
| 3.5 | Achievements, daily tasks, Summoner's Journal, merit exchange | ✔ | L |
| 3.6 | Story scenarios (dialogue scenes) | Scenario ✔ | M |

### Phase 4 — PvP and social
| # | Feature | Server | Size |
|---|---|---|---|
| 4.1 | Arena (AI battles vs saved decks) | ✔ | M |
| 4.2 | Colosseum | ✔ | M |
| 4.3 | Guilds | ✔ | L |
| 4.4 | Raids (co-op rooms, multiplayer) | ✔ | XL |

### Phase 5 — Polish
Settings, account transfer codes (to move between phone/PC), tutorial, news board, performance on low-end phones, landscape/tablet letterboxing, accessibility of tap targets.

## 5. How the work gets done

- **Per feature, one agent** (Claude, medium effort) with a fixed brief: (1) RE spec in `work/re/<FEATURE>_SPEC.md` with evidence; (2) API via codegen; (3) store slice; (4) scene with original layout/art; (5) wire test + screenshots; (6) no commit, hand back. Then: Codex read-only review → fixes → commit → deploy.
- **Parallelism:** up to 3 agents at once on non-overlapping folders (`screens/<feature>/`), to stay within usage limits.
- **Order of reviews:** I check screenshots and tests before every commit; you play-test after each phase on the VPS.

## 6. Release & ops

- Web-only changes: `make_release.sh` → `rsync release/bf-web/` → `install.sh` (minutes).
- Server changes: `publish_image.sh` (Mac, x86 emulated) → `install.sh` pulls from GHCR.
- Version label on the title screen (commit hash) so you always know what's deployed.
- Backups already nightly; add an off-server copy (e.g. rsync to the Mac weekly).

## 7. Decisions needed from you

1. **Priority inside Phase 1:** summon first, or fusion/evolution and squad first?
2. **Raids/guilds (multiplayer):** wanted at all? They're the largest items.
3. **Fidelity vs. speed:** pixel-perfect original everywhere, or "original art, close layout" for low-traffic screens?
4. **Economy:** keep the server's default economy (gem rates etc.) or tune it for two players (e.g. generous summons)? The server supports balance overlays without rebuilds.
5. **Audio:** on by default?

## 8. Risks

| Risk | Mitigation |
|---|---|
| `.sam` format harder than expected | Time-box RE; fall back to static/cgg effects for low-value cases |
| Proc coverage is a long tail | Coverage report; prioritise by how many units use each proc |
| Usage limits stall parallel agents | Medium effort, ≤3 agents, resume after reset |
| Server behaviour gaps for a feature | Server is AGPL + local; small server patches allowed, published via the GHCR image |
| Mobile performance (canvas + many sprites) | Profile in Phase 1.9; OffscreenCanvas/WebGL only if needed |
