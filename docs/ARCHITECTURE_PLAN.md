# Phase 0 — Foundations

Implement roadmap 0.1–0.7 for `webapp/`. Keep zero runtime dependencies and preserve the playable title → home → units or quest → battle → result flows. Section 3.5 establishes the battle boundary in Phase 0. Proc, passive and AI registries, coverage reporting, and additional mode adapters belong to Phase 2.

## 1. Current state

| Area | Current code and cost |
|---|---|
| API | `src/game/session.ts` assembles login and starter packets with literal wire fields. `src/battle/protocol.ts` resolves field keys by string and manually encodes each nested row. `src/data/schema.ts` decodes nested data but encodes one level and accepts unchecked casts. `src/net/client.ts` combines encryption, guest credentials, and an import of ignored generated metadata. |
| State | `session.refresh()` replaces `session.user` after initialization, creation and battle completion. `screens/battle.ts` requests the last refresh even though MissionEnd supplies deltas. `ui/chrome.ts`, `screens/units.ts` and `screens/quest.ts` read snapshots when mounted. Quest casts clear-history rows; battle casts deck rows and selects deck zero. |
| UI | `ui/router.ts` holds one current screen. Async mounts share the stage root, and error retry reloads the page. Back arrows reconstruct parents via `go()`. `ui/layout.ts` already scales and anchors CSV boxes, but screens such as `units.ts`, `create.ts` and `result.ts` compute positions and style elements directly. `battle/view/layout.ts` has a second parser. |
| Assets and audio | `gfx/assets.ts`, `battle/view/assets.ts`, layout, font and atlas helpers maintain separate caches. `public/sw.js` caches the app shell and forces content to the network. `gfx/cgg.ts` and `gfx/unitAnimator.ts` support sprite animations; the HUD and field use fallback effects. Scene audio is absent. |
| Battle and tests | `battle/engine.ts` is already pure. Protocol and table conversion sit nearby, and `screens/battle.ts` drives both input and event playback. `tests/net.test.ts` and `tests/battle.test.ts` import the key-dependent client even for pure tests. `tests/data.test.ts` and `tests/cgg.test.ts` have local fixture skips. The current typecheck includes `src` and `demo`. |

## 2. Module boundaries

- `webapp/src/`
  - `main.ts`
  - `screens/` → one folder per feature
  - `ui/` → scene, router, layout, chrome, `widgets/`
  - `game/` → store, response policies, session, `services/`
  - `api/` → generated calls and codec
  - `net/`, `data/`, `gfx/` (including `sam/`), `audio/`
  - `battle/` → engine, setup, `view/`

| Path under `webapp/src/` | Responsibility and allowed dependencies |
|---|---|
| `main.ts` | Composition root. Supplies local protocol metadata, connects decoded replies to the store, builds services and registers scene factories. May import every layer. |
| `screens/<feature>/{scene,widgets,assets}.ts` | Feature UI and manifest with links to evidence in `work/re/`. Uses scene kit and injected services. Routes by registered IDs instead of importing peer scenes. Battle also uses engine and battle view. |
| `ui/{scene,router,layout,widgets/,chrome}.ts` | Navigation, layout and common DOM primitives. Uses gfx/audio and typed state selectors where needed. No feature scene imports. |
| `game/{store,responseSections,session,services/}` | Identity, response policies, selectors and feature orchestration. Uses API/data and may use the pure battle engine and setup adapter. |
| `api/{generated,codec}.ts` | Schema-derived types, codecs and named calls. Uses net and schema metadata. Receives a reply callback from composition, with no Store import. |
| `net/{client,aes,keys.generated}.ts`, `data/{schema,tables,schemas.generated}.ts` | Transport, credentials, crypto and table loading. Only composition imports the local key module. Table decoding stays compatible with existing callers. |
| `gfx/{assets,cgg,unitAnimator,sam/}`, `audio/` | URL resolution, asset loading, renderers and playback. Browser and data primitives only. Move shared content URL resolution out of UI and re-export during migration. |
| `battle/{engine,setup,view/}` | Engine accepts typed fighters, RNG and commands and returns events. Setup converts tables and typed mission data to fighters. View depends on engine types, gfx and UI primitives. Engine has no DOM, transport or state imports. Mission transport moves to `game/services/quest.ts`. |

### API and store contracts

```ts
interface RequestMap {
  InitializeRequest: { request: InitializeReq; response: InitializeResp };
  GetUserInfoRequest: { request: UserInfoReq; response: UserInfoResp };
  MissionEndRequest: { request: MissionEndReq; response: MissionEndResp };
  GachaActionRequest: { request: GachaActionReq; response: GachaActionResp };
  // Generated for every request class in the manifest.
}
type RequestClass = keyof RequestMap;
type ApiReply = {
  [K in RequestClass]: { requestClass: K; body: RequestMap[K]["response"] }
}[RequestClass];
type OnReply = (reply: ApiReply) => void;

interface Api {
  initialize(input: InitializeReq): Promise<InitializeResp>;
  getUserInfo(input: UserInfoReq): Promise<UserInfoResp>;
  missionEnd(input: MissionEndReq): Promise<MissionEndResp>;
  gachaAction(input: GachaActionReq): Promise<GachaActionResp>;
  // Generated named method per class.
}
interface WireTransport {
  call(requestClass: RequestClass, encoded: Record<string, unknown>): Promise<Record<string, unknown>>;
}
declare function createApi(transport: WireTransport, onReply: OnReply): Api;

interface Slices {
  user: Readonly<Partial<LoginInfoResp>>;
  team: Readonly<Partial<UserTeamInfo>>;
  units: ReadonlyMap<string, Readonly<UserUnitInfo>>;
  items: ReadonlyMap<number, Readonly<UserWarehouseInfo>>;
  decks: ReadonlyMap<string, Readonly<UserPartyDeckInfo>>;
  clearMissions: ReadonlyMap<number, Readonly<UserClearMissionInfo>>;
  friends: ReadonlyMap<string, Readonly<FriendInfo>>;
  helpers: readonly ReinforcementInfo[];
  gifts: ReadonlyMap<number, Readonly<UserGiftInfo>>;
}
interface Store {
  get<K extends keyof Slices>(slice: K): Slices[K];
  subscribe<K extends keyof Slices>(slice: K, listener: (value: Slices[K]) => void): () => void;
  applyResponse(reply: ApiReply): void;
  reset(): void;
}
```

Dispatch by request class and response section. The generated API invokes the callback exactly once after successful decode, before resolving. Apply a reply atomically, preserve unchanged slice references, and notify each changed slice once after publishing all changes. Failed transport, rejected game requests and invalid required reply data leave state intact. A missing section preserves state. Ignore unknown sections and retain explicit zero, false and empty string values. Accept an empty array as a clear only for a verified authoritative snapshot with that empty-list behavior. Serialize account state calls through a shared queue, reject late replies after account reset, and keep one mutation in flight per action. A cancelled scene can suppress navigation without discarding an acknowledged server mutation.

| KDL evidence under `packet-generator/assets/net/` | Policy in `responseSections.ts` |
|---|---|
| `handlers.kdl` Initialize, UserInfo and MissionEnd login/team blocks; GachaAction `team_info` | Merge present singleton fields, preserving omitted fields. Initialization progression is a separate read-only input for the header. |
| UserInfo `unitInfo`, `partyDeckInfo`, `warehouseInfo`, `clearMissionInfo`, `giftInfo` | Treat verified full GetUserInfo sections as snapshots. Index by owned `user_unit_id`, deck type/number and member slot (`member_type`, `disp_order`), `instance_id`, `mission_id` and `gift_identify_id` respectively. Use decimal string identity for 64-bit IDs. |
| MissionEnd and GachaAction `unit_info`; MissionEnd `clear_mission_info` | Insert new owned units by ID, retaining existing rows on repeat awards as documented for the unit reader in UnitMixResp. Upsert clear history by mission ID, merging fields on a partial row. Never add reward totals to cached balances. Keep `reward_info` and `ope_user_unit` as scene results. |
| MissionEnd `warehouse_info`; UnitMix/UnitEvo `unit_refresh`; GetGiftInfo `giftInfo` | Replace the corresponding list when supplied as authoritative. Warehouse is the complete positive inventory when supplied, so an omitted instance in that snapshot disappears. Preserve first-class replacement policies for dictionaries/ticket lists if exposed. |
| FriendGet `friend_info` and `reinforce_info`; FriendDeleteReq; UnitSellResp | FriendGet replaces social and helper lists separately, keyed by `FriendInfo.user_id` for social rows. The reviewed responses supply no generic deletion tombstone. UnitSellResp documents removal on the original client and has no roster block. For future sell, reconcile with typed GetUserInfo in the service after success. FriendDelete uses the returned social snapshot if present and otherwise reconciles with FriendGet. DeckEdit currently acknowledges with an empty body; reconcile via GetUserInfo in the squad service. Confirm mutation and empty-list behavior on the local server before wiring a removal. |

### Scene and browser services

```ts
interface Scene {
  readonly assets: readonly AssetRef[];
  readonly bgm?: string;
  mount(ctx: SceneContext): void | Promise<void>;
  unmount?(): void;
  onBack?(): boolean | Promise<boolean>; // false vetoes the default pop
}
interface SceneContext {
  root: HTMLElement;
  signal: AbortSignal;
  router: Router;
  onDispose(cleanup: () => void): void;
}
interface Router {
  push(scene: () => Scene): Promise<void>;
  replace(scene: () => Scene): Promise<void>;
  reset(scene: () => Scene): Promise<void>;
  pop(): Promise<void>;
  back(): Promise<void>;
}
interface BoundLayout {
  button(id: string, art: string, onTap: () => void): HTMLButtonElement;
  text(id: string, text: string): HTMLElement;
  list<T>(id: string, rows: readonly T[], renderRow: (row: T) => HTMLElement): HTMLElement;
}
type AssetRef = {
  url: string;
  kind: "image" | "text" | "binary" | "audio";
  optional?: boolean;
};
interface AssetLease { release(): void }
interface AssetLoader {
  preload(refs: readonly AssetRef[], signal: AbortSignal): Promise<AssetLease>;
  image(url: string): Promise<HTMLImageElement>;
  text(url: string): Promise<string>;
  binary(url: string): Promise<ArrayBuffer>;
}
interface AudioPlayer {
  unlock(): Promise<void>;
  setBgm(track?: string): void;
  playSe(cue: string): void;
  setMuted(muted: boolean): void;
}
```

Keep factories and route-local state on the stack. Mount into a private root. Preload and mount behind a loading veil, then commit the stack and transition on success. Keep the previous scene intact on failure and retry the attempted navigation. Dispose the outgoing scene once at commit and remount an ancestor on pop, restoring its saved selection and scroll. Abort stale navigation, lease and listener work. Route the header arrow, Escape and browser Back through the same guard, with history reconciled after a veto. Reset after login and on primary footer navigation. Replace battle with result and route the result action back to quest selection without ever remounting a completed fight. Guard active battle exit and disable it during submit.

Bind widgets to IDs and explicit duplicate occurrences in `Layout`, with 320×568 stage coordinates and existing top/body/bottom anchors. Report missing IDs with the CSV name. Centralize row spacing, scrolling, art hit boxes, bitmap text, and documented fallback rectangles. Link each manifest to its scene spec. Share pending loads and decoded images across leases, evict unused least-recently-used entries under a bounded budget, and retry failed loads. Audio resolves BGM via `F_SOUND`/`SoundMst.file` and spec-defined SE cues, loops one BGM, and follows committed scene changes. Default to muted pending the roadmap decision and persist the setting locally. Unlock from the first trusted pointer or keyboard activation; handle missing assets and rejected playback without blocking navigation.

## 3. Implementation sequence

Paths in this section are relative to the repository root unless prefixed with `src/` or `tests/`, which are under `webapp/`. At each step run `cd webapp && npm run typecheck` plus the unit gate introduced in step 1. For a named test run `node --experimental-strip-types --no-warnings --test tests/<name>.test.ts` from `webapp/`. For wire gates use the prepared local server on port 9960 and `BF_SERVER=http://127.0.0.1:9960 npm run test:wire`. Use fresh guest IDs and report failures without packet bodies or credentials. For visual gates start Vite locally and run `node scripts/shot.mjs http://localhost:5173 work/shots/phase0/<step> wait:1000 shot:title` with additional `click:x,y`, `type:text`, `wait:ms` and `shot:name` steps in the same invocation. Save the concrete stage-coordinate sequence from the local layout in each slice's review notes and attach screenshots. Compare against the baseline for positions, scrolling, state and controls.

1. **Split tests and capture the baseline (§3.7).** Change `webapp/package.json` and `tests/{net,battle,data,cgg}.test.ts`; add `tests/{net,battle}.wire.test.ts`. Put AES, injected device storage and synthetic battle fixtures in unit tests. Move built table reads and archive sweeps to opt-in fixture tests or skip them before reading files. Add `test:unit` with an explicit fixture-free list (extend it for each later unit suite), `test:wire` with explicit wire files, and `test:fixtures` for prepared local data. Pass all three on the prepared machine; capture title, create, home, units, dungeon/mission, battle and result. Runtime stays untouched; restore test registration if any existing assertion is lost.

2. **Isolate private transport input (0.1).** Change `src/net/client.ts`, `src/main.ts`, `src/game/session.ts`, the wire tests and `scripts/gen_net_keys.py` as needed. Separate a typed metadata provider from transport; use a literal-path, lazy import of the ignored file in browser composition (narrow TypeScript suppression on that import with an explanation), with an explicit missing-generation error on login. Wire tests load it explicitly; unit tests inject synthetic metadata and fetch. Keep `/bf/gme/action.php`, group envelope and credential precedence. Pass typecheck with the ignored file absent, unit device-storage and login-injection tests, and the prepared DLS/guest/Initialize wire checks. Restore old composition if handshake behavior differs.

3. **Generate the typed protocol (0.1).** Create `scripts/gen_api.py`, a checked-in class-to-schema manifest beside it, `src/api/{codec,generated}.ts` and `tests/api.test.ts`. Read sorted KDL assets including imported definitions and the server checkout's `re/notes/req_table.tsv`. Project only columns 1–3; never emit column 4, source rows, or raw parser diagnostics containing them. Keep the existing public `schemas.generated.ts` field map for table callers. Generate deterministic committed types, codecs/wrappers and route/group metadata in `generated.ts`; private transport material stays in ignored `net/keys.generated.ts`. Use explicit request/response joins for mismatched names (GetUserInfo → UserInfoReq/UserInfoResp), inherited classes and duplicate group IDs. Route symbols are metadata; the transport still posts to the game endpoint. Resolve supported schemas for existing flows plus GachaList/Action, FriendGet and DeckEdit first. Emit individually named wrappers for every class, with unresolved schemas explicitly unavailable (`never` input and a manifest reason), so no unverified route appears callable. Map CreateUser and DeckEdit to empty acknowledgments using `Tutorial.cpp` and `DeckEdit.cpp`, and confirm both on the wire. Parse KDL comments, multiline docs, inline fields, optional flags, enums/literals where specified, nested rows, singleton tuples and separator-encoded arrays. Fail on ambiguous or unsupported shapes reachable from enabled methods. Retain 64-bit string precision and validate required fields and numeric conversions at the boundary. Pass `python3 -I scripts/gen_api.py` then `python3 -I scripts/gen_api.py --check` locally; round-trip named Initialize, CreateUser and MissionEnd payloads using real schema descriptors and synthetic values. Assert known wire shape independently of round-trip, decode MissionEnd and GachaAction reply fixtures, and test malformed and missing fields. Leave all callers on the existing path until the next slice.

4. **Introduce the store in parallel (0.2).** Create `src/game/{store,responseSections}.ts` and `tests/store.test.ts`. Attach the successful-reply callback at composition; keep the session interface for old readers. Assert immutable snapshots, absent and empty sections, keyed merge, repeats, snapshot removals, atomic listener reads, unsubscribe, account reset and no write on error. Compare synthetic UserInfo plus MissionEnd and GachaAction against the policy table. A callback toggle can return the legacy flow to its prior source while investigating.

5. **Port authentication (0.1–0.2).** Change `src/game/session.ts`, composition and wire tests. Move Initialize/CreateUser/GetUserInfo to typed calls. Bootstrap GetUserInfo once after an existing login or successful creation; keep old session getters as store-backed adapters and retain progression. Wire-check new and returning guest flows, starter persistence and rejected-session recovery. Capture title/create/home; revert the call adapter if login or bootstrap fails.

6. **Port mission requests and result state (0.1–0.2, §3.5).** Create `src/game/services/quest.ts`; change `src/battle/{protocol,setup}.ts`, battle/result callers and battle wire tests. Move packet adaptation into the service, keep existing mission serial, drop data and deck selection semantics, and pass typed reward data to Result. Remove manual post-MissionEnd refresh after verifying the delta covers the displayed unit count, balances, inventory and clear marker. Test a new guest clear and compare those slices to an explicit test-only GetUserInfo snapshot. Wire-check energy separately: MissionStart has mission data but no documented team block, so if current server charges on start and visible state would otherwise be stale after abandon, reconcile once in the quest service on that path. Cover loss/abandon without duplicate submit. Preserve engine regression tests and use the old quest adapter as rollback for discrepancies.

7. **Add stack navigation beside legacy screens (0.3).** Create `src/ui/scene.ts`, update `src/ui/router.ts`, `src/main.ts` and add `tests/router.test.ts` with injected host/history/transition fakes. Adapt existing `go()` to replace while screens migrate. Test push, pop, root back, veto, reset, failure retry, rapid navigation and disposal of stale roots. Re-run baseline browser navigation. Keep legacy router entry point available through the first vertical port.

8. **Build layout bindings and port the placeholder (0.3).** Change `src/ui/{layout,chrome,img,bmfont,unitView}.ts`; add `src/ui/widgets/`, `src/screens/placeholder/scene.ts` and `tests/layout.test.ts`. Extract pure CSV parsing and test CRLF, trailing commas, duplicate IDs, malformed coordinates, missing IDs and all anchors. Bind window, dialog/confirm, button, bitmap labels, scrollable list, tabs, unit/item icons and reward/sort-filter primitives using existing art helpers. Use synthetic layout fixtures. Capture Home → Summon placeholder → Back and verify one pop with the original shared chrome. Keep old helpers as adapters until their last caller moves.

9. **Port Home and Units, in that order (0.2–0.3).** Create `src/screens/{home,units}/` scene modules and manifests; change chrome and route registration. Subscribe to user/team and owned units with scene-scoped cleanup. Refresh rendered controls without losing unit scroll. Capture home and unit list at phone size; inject a store update and assert header balance and unit count change without remount. Check footer root changes and Units Back. Switch each factory independently if a scene regresses.

10. **Port Title and Create, in that order (0.3).** Create `src/screens/{title,create}/` and register their factories. Use scoped button/pending state, one submission, inline retry and root reset on success. Capture existing and fresh account paths and verify Home Back cannot reopen account creation. Keep the existing factories until both paths pass.

11. **Port Dungeon and Mission selection, in that order (0.3).** Create `src/screens/quest/{dungeon,mission,assets}.ts`. Use the current area and existing CSVs, subscribe to clear history and retain scroll/selection on pop. Capture Home → Dungeon → Mission → Back → Home and the cleared marker after a win. Check launcher still enters the legacy Battle adapter. Revert the route registrations independently.

12. **Port Result and Battle, in that order (0.3, §3.5).** Create `src/screens/{result,battle}/`, reuse the shared parser in `src/battle/view/layout.ts` with its existing offsets, and dispose input, timers and animation frames with the scene. Route legacy Battle completion through the new Result before switching Battle itself. Capture manual attack/burst, AUTO, result and abandon confirmation. Verify one MissionEnd per successful finish, server-derived rewards, return to quest, and no old battle remount or continuing animation after leave. Keep original engine and fallback visuals available during the swap.

13. **Preload and cache assets (0.5).** Update `src/gfx/assets.ts`, `src/battle/view/assets.ts`, layout/font/atlas loaders, manifests and `webapp/public/sw.js`; add `tests/assets.test.ts` and `tests/sw.test.ts`. Preload static manifests before mount and use a second scoped manifest for dynamic battle assets after MissionStart. Test pending-load dedupe, decode once, failed-load retry, cancellation, pinned leases and LRU eviction. Add a separately versioned cache-first branch for same-origin GET art below `/content/`, excluding navigation, HTML fallback, failed/redirected/partial responses and non-art routes. Keep account, game and table requests network-only. With prepared assets run `npm run build && npm run preview`; verify first art fetch, warm Cache Storage hit, unchanged app-shell offline fallback and live protocol requests. Roll back SW caching independently with an activation cleanup for the retired art cache.

14. **Specify and parse SAM (0.4).** Add `work/re/SAM_SPEC.md` as local evidence, a committed format summary without extracted bytes, `src/gfx/sam/parser.ts` and `tests/sam.test.ts`. Use `scripts/re/fn.py` and the original `Sam*` readers to document headers, bounds, timing, transforms, frame/layer references and supported commands. Verify against several local files spanning battle hit, BB and summon/UI if available. Keep synthetic binary fixtures in unit tests, private file cases in the fixture suite. Require exact frame/layer counts and rejection of truncated, invalid-reference and unsupported inputs. Time-box each format variant and retain the current fallback while evidence is incomplete.

15. **Render SAM and wire one existing effect (0.4).** Add `src/gfx/sam/player.ts` and integrate via `src/battle/view/field.ts` or HUD event playback. Use canvas, shared decoded textures and deterministic time input. Test frame selection, transform order, loop/end and dispose with a fake clock and draw sink; capture a supported effect against the frame/timing evidence and a missing-file case showing the current fallback. Keep SAM failures local to the effect and preserve battle events/damage.

16. **Add audio (0.6).** Create `src/audio/{player,catalog}.ts`, update scene manifests, composition and router hooks, and add `tests/audio.test.ts`. Use browser audio with a fake backend for unit tests. Assert no playback before unlock, one looping BGM across scene changes, mute persistence, dispatched SE and graceful playback failure. In a real mobile browser verify first tap, Home → Battle → Result → Home and mute across reload. An injected silent player provides rollback.

17. **Clean up and enforce CI (0.7, §3.7).** Remove unused legacy adapters, screen imports and session refresh facade. Add `.github/workflows/webapp.yml` with push and pull-request events, Node 22, `npm ci`, `npm run typecheck` and `npm run test:unit` from `webapp/`. Unit tests use fake transport, synthetic tables/assets and committed KDL-derived metadata. Wire/fixture suites stay opt-in; no placeholder key file, server checkout, asset generation, build or secrets in CI. Verify the full typecheck and unit gate from a clean checkout and rerun all local gates with prepared files. Require read-only review per slice and resolve failures before merging; restore a retired adapter if a normal entry point still needs it.

## 4. Migration and exit criteria

Use the strangler pattern throughout. Introduce transports, store, widgets and navigation beside existing entry points. Switch one factory or service at a time, run the shared gates, and keep the previous adapter available until parity is checked. The port order is Placeholder → Home → Units → Title → Create → Dungeon → Mission → Result → Battle. Use the legacy scene adapter for any destination still in flight. Keep Phase 1 destinations behind their current placeholders.

Phase 0 is done when the current client is deployable after each slice, all existing game calls use named typed methods, successful replies update the store through one path, and scene code has no manual account refresh. Existing screens use stack navigation and CSV-bound shared widgets. Required per-scene assets preload with bounded decoded-image caching, production SW art caching works, at least one verified SAM effect renders with a fallback, and BGM/SE work after unlock with persisted mute. Engine rules and RNG behavior remain covered. CI passes from clean inputs, local wire tests cover login through rewards, and screenshot and review evidence covers the ported flows.

## 5. Phase 1 on these foundations

Squad Edit binds slot widgets to the decks and units slices. Its service sends typed DeckEdit and reconciles the empty acknowledgment with GetUserInfo before navigation. Friends binds the FriendGet social and helper slices, runs typed mutations through its service, and passes the selected server helper identity into typed MissionStart.

**Summon example.** Link `work/re/SUMMON_SPEC.md` from `webapp/src/screens/summon/scene.ts` with original layout, art and function/address evidence. Add `screens/summon/assets.ts` and `screens/summon/{banner,result}.ts` under `webapp/src/` for CSV-bound gate selection, manifest, SAM reveal and result widgets. `game/services/summon.ts` calls generated `gachaList` on entry and sends `gachaAction` once per confirmed pull. The reply callback applies owned units and currency through `game/responseSections.ts`; animation uses `ope_user_unit` and results show server-supplied rows. Use the documented last-row reveal for multi-pull and display every awarded row. Wire rejection keeps the gate usable, and animation failure falls back to the result. Add `webapp/tests/summon.test.ts` for fake transport/state cases and `webapp/tests/summon.wire.test.ts` for a disposable account with test currency. Capture gate → confirm → reveal → results → updated units/balance, then switch the footer route from the placeholder.
