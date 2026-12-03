Implemented step 8. Layout parsing is now a pure, unit-tested module. Shared widgets are built on the existing art helpers. The placeholder is the first ported Scene: Home pushes it, and Back pops exactly once. No runtime dependencies were added, nothing was committed, and no layout CSVs or images were copied into the repo.

### Layout

- **`src/ui/layoutCsv.ts`** (pure, no DOM or fetch): `parseLayoutCsv(text, name, anchor)` returns `{ name, items, issues }`. It handles CRLF, LF and lone CR line endings, a BOM, blank lines, trailing commas and padded cells. Rows that are malformed or have no id are skipped and reported with their line numbers, so they never become NaN boxes. All three anchors (top, body, bottom) are covered.
- **Finding:** 419 rows across the shipped CSVs write coordinates as sums, such as `724+135` (only `+` and `-` occur). The old loader turned these into NaN. `layoutNumber` now evaluates them. After that, the only skipped rows among 798 local CSVs are two lone `1` lines. None of the layouts used by current screens contain sums, so their output is unchanged.
- **`Layout` lookups:** `get`, `nth(id, n)` for an explicit duplicate occurrence, `all`, `has` and `require`. Missing ids throw `LayoutMissingError` with the CSV name, for example `layout_x.csv: layout id "ok_btn" #2 missing`.
- **`src/ui/layout.ts`** is now only the runtime loader. It fetches from `/content/_dlcbundle/` or `/apk/`, retries failed fetches instead of caching them, and warns once per CSV about skipped rows. `Layout.load` and `loadLayoutItems` remain as adapters for existing callers.

### Widgets (`src/ui/widgets/`)

| File | What it provides |
|---|---|
| `geometry.ts` (pure) | `centerIn` (art hit boxes), `inset`, `relativeTo`, `gridCell`/`gridHeight` (row spacing in one place), `splitColumns` |
| `button.ts` | `artButton`: plate or composite art centred in a layout box that stays the hit area. A button whose handler returns a promise stays disabled until it settles (one submission per tap). Without art it draws a fallback rectangle (our own design). |
| `label.ts` | `textLabel` (adapter over `img.label`) and `bitmapLabel` (over `bmfont.bitmapText`); both update in place with `set()` |
| `window.ts` | `windowPanel`: 9-slice `windowFrame` with a title and an inset content area |
| `dialog.ts` | `dialog`, `confirmDialog`, `alertDialog`: backdrop, window, and `sub_m_btn` with yes/no/ok label art. Escape is captured before the router's Back guard, and an aborted scene signal resolves the dialog as cancel. |
| `list.ts` | `scrollList`: vertical, grid or horizontal; `update()` keeps the scroll offset, and the router saves and restores it |
| `tabs.ts` | Tab strip on `common/button/tab_m_btn1/2` |
| `icon.ts` | `unitIcon` (thumbnail, rarity frame, element mark, level), `itemIcon`, `unitFigure` (wraps `unitView`, stops on the scene signal) |
| `reward.ts` | `rewardIcon`, `rewardRow`, `rewardList` for zel, karma, gems, EXP, units and items |
| `sortFilterModel.ts` (pure) and `sortFilter.ts` | Sort and filter state (OR within a group, AND across groups, stable sort, immutable transitions). `sortFilterHeader` uses the `sort/` tab art bound to `sort_btn` and `filter_btn`; `toggleButton` and `filterGroupToggles` are bound to layout ids. |
| `bind.ts` | `bindLayout(layout, root)` returns the plan's `BoundLayout`: `box`, `button`, `text`, `number`, `list`, `window`, each taking an id or `[id, occurrence]` |

**Changes to the existing helpers.** These keep working as adapters for the legacy screens:
- **`img.ts`:** a shared `artUrl` helper.
- **`bmfont.ts`:** `bitmapText` can be redrawn in place, `bmText` became an adapter over it, and failed font loads are retried.
- **`unitView.ts`:** an optional `signal` that stops the animation.
- **`chrome.ts`:** the sub-header Back arrow uses `img.button` (same art and position).

### Placeholder scene

- **`src/screens/placeholder/scene.ts`:** `placeholderScene(title)` draws the same background, header, sub-header and footer as before. The old `screens/placeholder.ts` was removed because it no longer has callers. The scene declares `assets: []`, since asset preloading comes in step 13.
- **How Home opens it:** the Town, Summon, Friends and Shop footer buttons, the Menu, Daily Tasks, Exchange, News and Gift Box buttons, and the Arena and Summoner Lab windows all push the placeholder. Legacy screens that share Home's footer also push it.
- **Back:** the sub-header arrow, Escape and browser Back all go through `ctx.router.back()`, which pops once.
- **Footer inside the placeholder:** Home and Units reset the stack. Another "coming soon" entry replaces the placeholder, so Back still lands on Home.
- **`router.ts`** gained `legacyScene()` (the Screen→Scene adapter that `go()` now uses) and `stackRouter()`.

### Tests (`tests/layout.test.ts`, added to `test:unit`)

There are 11 tests, all using synthetic fixtures:
- Coordinate conversion.
- Line-ending, BOM and trailing-comma variants.
- All anchors, including an unknown anchor.
- Duplicate ids and out-of-range occurrences.
- Malformed coordinates: non-numeric, empty, NaN, Infinity, exponent, negative size, missing id and short rows, each with its line number.
- Sum expressions.
- Missing ids reported with the CSV name.
- `bindLayout` lookups, which throw before any DOM work.
- Geometry.
- Sort and filter.

### Results

| Check | Result |
|---|---|
| `npm run typecheck` | Passed |
| `npm run test:unit` | 58/58 passed (47 before plus 11 new) |
| `npm run test:fixtures` | 4/4 passed |
| `npm run test:wire` (127.0.0.1:9960) | 6/6 passed |
| Typecheck and unit tests with `keys.generated.ts` moved aside | Passed (exit 0, 58/58). The restored file matched its inode, mode, mtime, size and SHA-256. |
| `npm run build` | Passed |

**Browser captures** are in `work/shots/phase0/step8/`. Sequence: the given login steps, `shot:home`, `click:187,543` (Summon is `footer_raid` 321,860,106,100 in the bottom anchor), `shot:placeholder`, `click:29,132` (sub-header Back), `shot:home-back`.
- The placeholder shows the header, the "Summon" plate with Back, "Coming soon" and the footer.
- After Back, Home shows again with the same header, party and footer. `home-back.png` differs from `home.png` by at most 1 per colour channel, which is compositing noise.
- A second run went Summon → footer Town (`town-replaced.png`, the placeholder replaced) → Back (`home-after-replace.png`, pixel-identical to `home-back.png`). That confirms a single pop to Home.

### Deferred

- Scene manifests and preloading: `assets: []` until the step 13 loader exists.
- Porting `battle/view/layout.ts` onto the shared parser (step 12).
- Moving the remaining legacy screens onto `bindLayout` and the widgets (steps 9–12). The old helpers stay as adapters until then.
- Per-filter toggle art and a scroll-bar art widget: these use fallback rectangles or none for now.
- Dialogs do not yet intercept browser Back. Scenes can veto it with `onBack` while a dialog is open.
- The widgets are DOM code without a DOM test harness. Only their pure parts (geometry, sort/filter, bind lookups) are unit-tested.
