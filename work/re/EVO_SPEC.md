# Evolution + Sell (issue #21, part 2) — research notes, not built yet

Scenes found in `libgame.so` (via `scripts/re/fn.py`):

| Scene | Layout | Notes |
|---|---|---|
| `UnitEvoSelectScene2` @0x1bfa890 | `layout_unit_evo_select2.csv` | unit grid (`unit_thum`, `plate_possession`, `plate_unit.png`, sort button) |
| `UnitEvoDetailScene` @0x1be67d8 | `layout_unit_evo_detail.csv` | before/after units on `unit_table`, stat frames `*_bf` / `*_af`, up to 5 material slots `elem_unit_thum_1..5` with `elem_have_cnt_*`, `evo_possible.png`, `evo_elem_cap.png`, `evo_elem_unit_cap.png`, `unit_common_plate.png`, Evo button = `sub_m_btn` + `unit_evo_btn_label` |
| `UnitEvoPlayScene` @0x1bf48b0 | `layout_unit_evo_play.csv` | base + 5 elem platforms, status labels |
| result | `layout_unit_evo_result.csv` | same shape as the fusion result |
| `layout_unit_evo_confirm.csv` | before/after panels, `need_unit_thum`, `need_money_num` | not seen as a scene symbol; check whether it is used |
| `UnitSellTopScene2` @0x1c2f2b4 | `layout_unit_sell_top2.csv` | unit grid, `sell_zel`, `sell_zel_value`, `sell_btn`, `ope_info_frame` |

## Server contract (`UnitEvo.cpp`)
- Request: `units` (base role 1, material units role 2), `target` `[{target_mst_id}]` = `UnitEvoMst.evo_unit_id`, `zel_cost_list` `[{cost}]` = `UnitEvoMst.amount`, `elem_units` (materials, `material_kind`). Material ITEMS go in as warehouse indices, not unit ids.
- The recipe is the server's: `UnitEvoMst` (current form -> target) must match exactly: the right material unit species, items in storage, Zel/Karma enough.
- Response: `evo_result` (`evolved_unit_id`, `user_unit_id`, `orig_mst_id`, ...), refreshed units, team info, warehouse. `ope_result` stays empty by design.

## Recipe table (`F_UNIT_EVO_MST`, 1342 rows)
Row = `unit_id` -> `evo_unit_id`, `zel`, `karma`, `material_1..9_kind`, `material_1..9` (ids; 0 = empty). Kind 2 = item id, anything else = unit species id; the same id in several slots means "need N". Example: 10011 -> 10012 costs 2500 Zel and needs item 10130; 10012 -> 10013 costs 100000 Zel and needs items 10132 + 10131. Server also requires the base at max level, non-favourite materials, and (duplicate-evolution mode) one copy of the base itself.

## Work split
- `webapp/src/screens/evolution/viewModel.ts` + tests: Codex (pure logic: recipe slots, plan, request builder).
- Scenes (select, detail, play, result) with original layouts/art: Claude.

## Still to do
Spec the recipe slots from `F_UNIT_EVO_MST` (nine slots, kind 2 = item), build the select -> detail -> play -> result flow, then Sell and Favorites. Entry already exists as tiles in the Unit menu (`screens/unitmenu/`), currently opening the placeholder.

## Play scene (done) and what the client does NOT have
- `layout_unit_evo_confirm.csv` and `layout_unit_evo_result.csv` are **not referenced by `libgame.so`** (its only evo layouts are `_select2`, `_detail`, `_play`). The original has no separate confirm or result scene: Evolve on the detail screen asks for confirmation in a dialog, then the play scene is the result. Our flow already matches that.
- `UnitEvoPlayScene::updateEvent` @0x1bf5a7c effects: `ConvEvolutionCircleSet(.sam/Add)` under the base (it already contains the circles for the five material slots), materials gather in, `Evolution.sam` + `EvolutionAdd.sam` burst (the big "進化" text), `EvolutionCircleGensoAddBack/Front.sam` finish; particle plists `effect_prt_500*.plist`, `eff_page_203_9/10.plist`; sounds `bf315_zin_act_evo8.mp3`, `bf110_zin_union011/021.mp3`. Ported: the circle, gather and burst SAMs, the unit swap, status rows incl. Cost. Not ported: the finishing Genso circles, particles, sounds, the `unit_comment` text and the `unit_view_text_btn` / `unit_view_square_btn` buttons.
