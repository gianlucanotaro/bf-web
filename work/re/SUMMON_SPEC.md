# Summon (issue #18)

Scope: the typed gate catalogue, the pull, award handling (Codex, `webapp/src/game/services/summon.ts`), the new-player starter gems, and the summon screens with the original look (`webapp/src/screens/summon/`). Addresses are in `work/extracted/lib/arm64-v8a/libgame.so`, read with `scripts/re/fn.py` (data only, never executed). Server references are to the local `bf-private-server` checkout.

## Request and reply flow

- Gate entry calls generated `gachaList`. The reply carries the visible rail in `gachaCategories`, gate details in `gachaInfo`, and the selector catalogue in `unitSelectorGacha`. Preserve the catalogue as sent. The server limits currency pulls to gates it currently offers and refuses selector gates through this endpoint.
- Preparing a pull captures the account API, identity, gate ID, count, and payment code. Confirming sends one `gachaAction`. Repeated calls to the same confirmation share its response or rejection. A new confirmation is required for a subsequent pull.
- Payment codes are 0 for gate currency, 1 for a plain ticket and 2 for a gate-specific ticket. The server validates cost, count, and availability. See the local server's `server/gimuserver/gme/handlers/Gacha.cpp`.
- The existing API reply callback applies `team_info` and inserts `unit_info` through `game/responseSections.ts`. The service returns every `ope_user_unit` row in server order, together with any matching owned-unit details from the reply. The final operation row supplies the reveal effect for a multi-pull, per architecture §5.
- Gate 2000 (type 20000, "Tutorial Gacha") is listed only while `tutorial_end_flag` is 0 (`server/gimuserver/gme/common/SummonGates.hpp`, `tutorialInProgress`). The web client now ends the tutorial right after CreateUser, so gate 2000 never appears in its rail.

## Starter gems (tutorial completion)

| Step | Original client | Server | Web client |
|---|---|---|---|
| End the tutorial | `TutorialStepScene::checkChapter` @0x1B927A4 raises the end flag above chapter 11; `initConnect` @0x1B9270C sends `TutorialUpdateRequest` at chapter 12. `BaseRequest::createTutoUserInfoTag` @0x13A0B34 sends `sv6BEI8X` = `endFlg ? 1 : chapter > 11` (addresses from the server's `SummonGates.hpp` notes) | `Tutorial.cpp` `TutorialUpdate` stores `tutorial_status`/`tutorial_end_flag` and, on the first end flag, queues the starter pack as presents with `receipt_type` 1 (`forge/StarterPack.hpp`, `<balance_root>/server/starter.json`) | `game/services/tutorial.ts` `finishTutorial`: `tutorialUpdate` with `tutorial_status: 12, tutorial_end_flag: true` |
| Tell the player | `POPUP_TUTORIAL_END` (assets `text.csv`): "Tutorial Complete / You have completed the basic tutorial, Gifts have been awarded to you. Visit your presents box to receive them." | | Home shows that dialog once (`screens/home/scene.ts`), plus the claimed rewards (our addition) |
| Claim | Gift Box: `PresentListRequest::createBody` @0x13ABBB0 (bare), `PresentReceiptRequest::createBody` @0x13ABC7C sends `o6uWU0Z7: [{i1WQkh4G: mode, S1B82FHK: id}]`, mode 1 per present (from `Present.cpp`) | `Present.cpp` pays gems/zel/karma/items and returns `teamInfo`, `warehouse_info`, the updated box | `presentList`, then one `presentReceipt` with a mode-1 node per unclaimed `receipt_type` 1 present. Other presents (login bonus) stay in the box. The reply's `teamInfo`, `unit_info` and `warehouse_info` are applied by `responseSections.ts`; then `getUserInfo` |

- `Session.createUser` and `Session.start` (returning player whose `tutorial_end_flag` is still 0) both run it, so accounts created before this change also receive the pack once. The server's own one-shot guard (an existing `receipt_type` 1 present) makes repeats harmless.
- Typed API classes (`scripts/api_manifest.json`, `scripts/gen_api.py`): `TutorialUpdateRequest` (`TutorialUpdateReq` → `EmptyAck`), `PresentListRequest` (`PresentListReq` → `PresentListResp`), `PresentReceiptRequest` (`PresentReceiptReq` → `PresentReceiptResp`, all optional except `presents` and `teamInfo`). Verified on the wire against the local server: `TutorialUpdate` answers `{}`; a claim reply carried `presents`, `teamInfo`, `medalInfo`, `warehouse_info`, `item_favorite`, `item_dictionary_info`.
- Deployments ship `deploy/web/balance/server/starter.json` (gems 100, zel 10000, karma 0, three item 20000). `make_release.sh` copies it to `release/bf-web/balance/server/`; `install.sh` installs it to `/opt/bf/balance/server/starter.json` only if absent (an edited pack is kept). Compose mounts `/opt/bf/balance` read-only as the server's balance root.

## UI evidence

Flow: footer Summon → category rail → gate carousel → confirmation → reveal → results. Footer Summon (`footer_raid`, `btn_Summon`) now opens the rail (`screens/home.ts`, `openSummon`).

### Category rail: `SummonsCategorizationScene` (`screens/summon/banner.ts`)

| Address | Function | Evidence used |
|---|---|---|
| 0x1ea5f70 | `initConnect` | sends `GachaListRequest` on entry |
| 0x1ea5fb0 | `downloadFiles` | requests `GachaCategoryMst::getCategoryImg` per tile (content/gacha/) |
| 0x1ea60d0 | `initialize` | `SUMMONS_TOP` ticker, loads `layout_summons_top.csv` and `layout_dungeon_select_sp.csv` |
| 0x1ea6250 | `setSummonsCategoryInfo` | one `sp_dungeon_frame` sprite (640x224 slot) per category image in a `ScrlLayer` clipped to `clip_area` with `scroll_bar` |
| 0x1ea7004 | `touchEnded` | hit test in `scroll_summons_area`, `playOkSe`, opens `SummonsTopScene` for the tile |

Art: `gacha/<category img>` (e.g. `top_banner_*.png` 600x440, `small_banner_*.png` 600x150), drawn at half size. Background `common/base.jpg` (`GameScene::setBaseLayer`, as the other menus).

### Gate carousel: `SummonsTopScene` (`screens/summon/scene.ts`, `summonGateScene`)

| Address | Function | Evidence used |
|---|---|---|
| 0x16db7bc | `downloadFiles` | `GachaInfo::getBgImg`, `getBtnImg`, `getDoorImg` per gate |
| 0x16dbaa4 | `initialize` | drops resummon gates, `setTickerMessage`, `loadLayout`, `setSummonsInfo` |
| 0x16dbc74 | `setSummonsInfo` | `desc_area` system window, `arrow_left`/`arrow_right` via `GameUtils::getArrowLeft/Right` (ArrowLeft.sam / ArrowRight.sam), paged `ScrlObjectList` over `scroll_summons_area`, one `SummonsScrlItem` per gate with `intr_caption`, `page_counter` text |
| 0x16d8c24 | `SummonsScrlItem::addObject` | `GachaInfo::getBgImg` (fallback `gacha_rare_bg_img.png`), `getBtnImg` button, affordability badge |
| 0x16ddaac | `touchEnded` | gate button → `SummonsDetailScene::setParams(GachaInfo*)` |

Layout `layout_summons_top.csv`: `summons_bg`, `summons_btn`, `scroll_summons_area`, `desc_area`, `intr_caption`, `arrow_left`, `arrow_right`, `page_counter`.

### Confirmation: `SummonsDetailScene` (`screens/summon/scene.ts`, `summonDetailScene`)

| Address | Function | Evidence used |
|---|---|---|
| 0x16a18a4 | `initialize` | `SUMMONS_DETAIL`, loads `layout_summons_detail.csv` |
| 0x16a19a4 | `setGachaInfo` | `GachaInfo::getDoorImg` sprite and `drawSystemWindow` at `frame_area`; `gacha_name`; `detail_caption` with `getDetailMsg`; `need_elem` = `SUMMON_BRAVE_COIN_REQUIRED` / `SUMMON_FRIEND_POINT_REQUIRED`; `have_elem` = `SUMMON_BRAVE_COIN_AVAILABLE` / `SUMMON_FRIEND_POINT_AVAILABLE`; `more_times_caption` = `SUMMON_COUNT` or red `NOT_RARE_SUMMONS` / `NOT_FREE_SUMMONS`; `summons_btn`; `gacha_multi_summons_btn1.png`; `summon_chk_box` (`check_box.png`, `check_mark.png`, "Use Summon Tickets") |
| 0x16a72d4 | `touchBegan` | `bf119_zin_gatya.mp3`, `UserState::setNumberOfGachaRequest`, `setUsingGachaTicket`, `GachaActionScene` directly (no Yes/No step for a gem pull); `SHOP_SHORTAGE_BRAVECOIN_TITLE` when short |

Strings (assets `text.csv`): `SUMMON_BRAVE_COIN_REQUIRED` "<color=102:255:204>Summon once for N Gem(s).</color>", `SUMMON_BRAVE_COIN_AVAILABLE` "Available: N Gem(s)", `SUMMON_COUNT` "You can summon <color=255:255:0>N</color> time(s).", `NOT_RARE_SUMMONS` "Insufficient Gems.", `SHOP_SHORTAGE_BRAVECOIN_TITLE` "Insufficient Gems". Gate captions and rates use the client markup `<center>`, `<color=r:g:b>`, `<br>` (`screens/summon/model.ts` `richRuns`, rendered as text nodes).

### Pull and reveal: `GachaActionScene` + gacha scripts + `UnitDetailCommentScene` (`screens/summon/reveal.ts`)

| Address | Function | Evidence used |
|---|---|---|
| 0x16988c0 | `GachaActionScene::initConnect` | one `GachaActionRequest` via `accessPhp` |
| 0x1698d0c | `GachaActionScene::checkConnectResult` | gacha units and effect ids from the reply |
| 0x16994a0 | `GachaActionScene::updateEvent` | `GACHA_SOMETHING_WENT_WRONG` on failure, `/unit/img/` art per awarded unit |
| 0x13db81c | `GachaEffectMstResponse::readParam` | effect master (Initialize `gachaEffects`, wire `Pf97SzVw`): `effect_before`, `effect`, `effect_after` script names per rarity |
| 0x1bb626c | `UnitDetailCommentScene::setUnitInfo` | `UnitMst::getSummonImgPosDef`, `GachaEndCircleGet/ReaGet/GekiReaGet/SuperGekiRea(.sam, Add.sam)`, `GachaGet/GachaReaGet/GachaGekiRea/GachaSuperGekiRea(.sam, Add.sam)`, `bf114/116/118/314_zin_unit_get*.mp3`, `sub_m_btn` + `skip_btn_label` |
| 0x1bb77e4 | `UnitDetailCommentScene::setParamSummon` | entry used by `SummonsResultScene::updateEvent` @0x16d7c1c |

The server picks the effect row (`Gacha.cpp` `getGachaEffect`, weighted by rarity) and returns it as `ope_user_unit.gacha_effect_id`. The scripts in `content/gacha/` are ScriptEngine text: `type=PARAM,id=42,param=name:x:y:sam:add` places a SAM at script coordinates (320x480, y up; stage y = 44 + 480 − y), `id=43` removes it, `id=46` starts a particle plist, `id=34` plays a sound, `PLAYWAIT` waits, `MSGWAIT` waits for a touch.

- `effect_before` (`gWaitStone/Gold/Red/Rainbow/Black.txt`): `door_appear` GachaGateClose2–6 at (160,240), `bf253_se_gousei02.mp3`, `PLAYWAIT 1`, then `touch_prompt` Touch.sam at (160,173) and a touch.
- `effect` (`gChange(A-B).txt`, optional): `door_change` GachaGateChange3_4/3_5/4_5/5_6, sounds, touch prompt, touch.
- `effect_after` (`gOpen*.txt`): `door_open` GachaGateOpen2–6 with GachaGateOpenAdd, `bf110_zin_act_gatya021.mp3`, light particles `eff_page_72x_*.plist`.
- All gacha SAMs have 640x640 bounds (2x pixels) centred on (320,320); `GachaGateOpenAdd_iph5.sam` is the 640x1136 tall-screen variant and is used on the 568pt stage.
- Sections: `start` then `loop` (closed gates, Touch, end circles, get letters); `start` only (open, change).

The web reveal plays: closed gate (loop) → touch prompt → [change, held on its last frame → touch prompt] → opening → end circle + unit art at `summon_image_pos` (x, y, w, h in 640x960 pixels) + get letters → touch → results. Skip goes straight to the results. If the effect row, a script, a required SAM or the unit is missing, or anything throws, the scene falls back to the results.

### Results: `GachaSummaryScene` (`screens/summon/result.ts`)

| Address | Function | Evidence used |
|---|---|---|
| 0x169a304 | `initialize` | `setBaseLayer`, `setHeader`, `layout_gacha_results.csv`, `sub_m_btn` + `unit_continue_btn_label` (`unit_mix/`) |
| 0x169a748 | `setUnitList` | `unit_thum` grid of every unit of the pull |
| 0x169aeac | `touchBegan` | continue → `changeStepScene`; a thumbnail → `pushUnitDetailScene` |

Every `ope_user_unit` row is listed in server order; Continue returns to the gate.

## Without an original asset or not reproduced

- **Particle lights** (`eff_page_700–725_*.plist` from `gOpen*.txt` and `UnitDetailCommentScene`): no particle system, not drawn. The gate-open flash is therefore grey rather than bright.
- **Script and unit-get sounds** (`bf253_se_gousei02`, `bf110_zin_act_gatya021`, `bf114/116/118_zin_unit_get*`): not played; `bf119_zin_gatya.mp3` is the reveal scene's music.
- **Rarity → get SAM**: `setUnitInfo` picks through a jump table we have not decoded. Mapping used: ≤3★ Get, 4★ ReaGet, 5–6★ GekiRea, 7★+ SuperGekiRea.
- **Unit comment panel** of `UnitDetailCommentScene` (`scroll_panel_frame`): not shown. The reveal shows the unit name and rarity stars instead (our addition).
- **Category rail spacing**: the banner pitch in `setSummonsCategoryInfo` is not decoded; tiles are stacked at their art height with a 4pt gap, below the sub-header.
- **Gate art position**: the item's sprite offsets in `SummonsScrlItem::updatePosition` @0x16d8598 are not decoded; the 640x632 art is centred on `scroll_summons_area`.
- **Missing tile art**: some server categories name art that is not in the content (e.g. `tile_vocaloid_bfr2.png`); such tiles use a dimmed `gacha_hero_selector_banner.png` plate with the gate name (our fallback). Categories whose gates the server did not send are hidden.
- **Not built**: multi-summon (`gacha_multi_summons_btn1.png`, `layout_summons_detail2.csv`), Summon Ticket checkbox, selector and resummon gates, bonus gates, unit detail from a result thumbnail, the confirm scene used for IAP gates (`SummonsConfirmScene`, `layout_summons_confirm.csv`).
- **Our texts**: the failed-pull message ("The Summon could not be completed. Please try again."), the rail load error, and the names under result thumbnails.
- **Gift Box**: there is none yet, so the starter presents are claimed immediately and `POPUP_TUTORIAL_END` lists them below its original text.

## Tests

- `tests/summon.test.ts` (fake transport, Codex), `tests/summon.ui.test.ts` (catalogue, prices, script parsing, markup), `tests/tutorial.test.ts` (TutorialUpdate payload, claiming only unclaimed `receipt_type` 1 presents, store update).
- `tests/summon.wire.test.ts` runs on the normal local server (127.0.0.1:9960) with the starter overlay: a fresh guest goes through `Session.start` → `createUser` (CreateUser, GetUserInfo, TutorialUpdate, PresentList, PresentReceipt, GetUserInfo), has exactly the starter gems, gate 2000 is no longer listed, a listed gem gate is pulled once, and the balance drops by its cost. No disposable server is needed.
