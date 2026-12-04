# Issue #18: Summon (Claude)

Builds on Codex's uncommitted summon service and tests (`webapp/src/game/services/summon.ts`, `tests/summon.test.ts`), kept as they were. Evidence and gaps: `work/re/SUMMON_SPEC.md`. Nothing committed.

## What changed

**Starter gems through the original flow**
- `webapp/src/game/services/tutorial.ts`: `finishTutorial` sends `TutorialUpdate` (chapter 12, end flag), lists the presents and claims only the unclaimed `receipt_type` 1 (tutorial) presents with one `PresentReceipt` (a mode-1 node per present). Login-bonus presents stay in the box.
- `game/session.ts`: runs it after `CreateUser` and on login for a player whose `tutorial_end_flag` is still 0, then refreshes. `takeTutorialGifts()` hands the claimed gifts to Home once.
- `screens/home/scene.ts` shows the original `POPUP_TUTORIAL_END` text ("Tutorial Complete …") with the claimed rewards listed below it (`ui/widgets/dialog.ts` gained optional reward rows).
- `game/responseSections.ts`: `PresentReceiptRequest` applies `teamInfo`, `unit_info` (insert) and `warehouse_info` (snapshot). `main.ts` treats `TutorialUpdate` and `PresentReceipt` as single-flight mutations.
- Typed API: `TutorialUpdateRequest`, `PresentListRequest`, `PresentReceiptRequest` in `scripts/api_manifest.json`, regenerated with `scripts/gen_api.py` (`--check` passes). Wire shapes were confirmed against the local server before typing them.
- Deploy: committed `deploy/web/balance/server/starter.json` (gems 100, zel 10000, karma 0, items `[{"id":20000,"count":3}]`, units `[]`). `make_release.sh` copies it to `release/bf-web/balance/server/`, `install.sh` installs it to `/opt/bf/balance/server/starter.json` when absent, and `deploy/web/README.md` has the manual step.

**Summon screens** (`webapp/src/screens/summon/`)
- `banner.ts`: category rail (`SummonsCategorizationScene`): `GachaList` on entry, original category banners in a scrolling list.
- `scene.ts`: gate carousel (`SummonsTopScene`: gate art, gate button, ArrowLeft/ArrowRight SAMs, caption window, page counter, swipe) and confirmation (`SummonsDetailScene`: door art behind the system window, name, rates, the original "Summon once for N Gem(s)", "Available", "You can summon N time(s)" or "Insufficient Gems." lines, gate Summon button). A rejected pull shows a message and leaves the screen usable.
- `reveal.ts` + `sam.ts`: reads the server-chosen `GachaEffectMst` row, parses its original `content/gacha/g*.txt` scripts, and plays the original SAMs on canvas: closed gate (looping) → Touch prompt → optional colour change (held on its last frame) → gate opening (with the tall-screen `GachaGateOpenAdd_iph5`) → end circle, unit art at `summon_image_pos`, get letters (Acquired/Rare/Super Rare) → results. Skip goes to the results; any failure falls back to the results.
- `result.ts`: `GachaSummaryScene` grid of every awarded unit, original Continue plate, back to the gate.
- `model.ts`: pure catalogue, price, script and markup helpers. `assets.ts`: layouts and art.
- Footer Summon now opens the rail (`screens/home.ts`, `screens/routes.ts`, `main.ts`).
- `gfx/sam/textures.ts` `loadSam` now also returns the clip's bounds (needed for the 640x1136 `_iph5` clip).

**Tests**
- `tests/summon.wire.test.ts` rewritten around the real `Session`: a fresh guest on the normal server (127.0.0.1:9960, starter overlay) gets exactly the starter gems, the tutorial gate is no longer listed, a listed gem gate is pulled once, the gems drop by its cost, the new unit is in the store, and the reveal effect is in Initialize's table. No test-only server.
- New `tests/tutorial.test.ts` and `tests/summon.ui.test.ts`. `tests/net.wire.test.ts` and `tests/battle.wire.test.ts` now expect the tutorial requests after `CreateUser`.

## Verification

- `npm run typecheck`: pass. `npm run test:unit`: 94/94. `npm run test:fixtures`: 11/11. `npm run test:wire`: 7/7 against 127.0.0.1:9960.
- Keys aside: with `src/net/keys.generated.ts` moved out, typecheck passed (exit 0) and unit tests passed 94/94. The file was restored, and its SHA-256 matched before and after. No key values were printed.
- `npm run build`: pass. `python -I scripts/gen_api.py --check`: pass.
- Browser (`scripts/shot.mjs`, Vite on 5173), `work/shots/phase1/summon/`: `01-create`, `02-home-gifts-dialog`, `03-home-100-gems`, `04-summon-banners`, `05-summon-gate`, `06-confirm`, `07`–`12` reveal (gate, touch prompt, opening, flash, unit), `13-results`, `14-gate-after` (97 gems), `15-units` (4/400 with the new unit, 97 gems). `extra/` has eight more pulls on one account. `pull7-*` shows a gold→red gate change held with the touch prompt, then a 4★ "RARE!!".

## Critical look against the original style

Close to the original:
- All art is original: category banners, gate art and Summon buttons, door art, the system window, Touch/gate/end-circle/get SAMs, and the Skip and Continue plates.
- Texts come from `text.csv`, and the client colour markup is rendered.
- The gate sequence (appear, touch, change, open) follows the effect scripts' order and positions.

Still differs (also listed in the spec):
- No particle lights (`eff_page_*.plist`) or script sounds, so the gate-open flash is a flat grey fill where the original glows.
- The unit-get screen has no comment panel. We show the name and stars instead. The "get" letters sit over the unit's middle, which is how the SAM is authored, but the final composition is unverified.
- Some positions are approximate: banner pitch on the rail and the gate art's vertical offset (sprite offsets not decoded), and the door/window opacity on the confirmation.
- The rarity → get-SAM mapping is a reasoned guess, because the jump table was not decoded.
- The gifts dialog keeps the original "Visit your presents box" sentence, but the web client has already claimed the presents (there is no Gift Box). The reward list below makes that visible.
- No multi-summon, ticket checkbox, selector/resummon gates, or unit detail from a result thumbnail.
- The arrows and swipe only appear for categories with more than one gate. The local catalogue has none, so they are untested in the browser.

## Notes for the next step

- HANDOFF baseline is now 94 unit, 11 fixture and 7 wire tests.
- Accounts made by earlier web builds get the starter pack on their next login, once.
- `work/shots/` is git-ignored, so the captures stay local.
