# Fusion / Power Fusion (issue #21, part 1: level-up)

Port: `webapp/src/screens/fusion/`. Entry: the Unit menu (`UnitTopScene`, `layout_unit_top.csv`, tiles = `main_l_btn` + `unit_top_*_btn` labels) from the footer's Unit tab; `webapp/src/screens/unitmenu/`. The older `layout_unit_mix_main.csv` is unused by the client.

## Layouts (work/assets/content/_dlcbundle)
| File | Used for |
|---|---|
| `layout_unit_mix_mn10.csv` (in /apk assets; `UnitMixMainScene::initialize` @0x1c0ddb8) | Main screen: `base_unit`, `elem_unit0..9` ring of ten platforms, `ope_info_frame` + `exp_bar`, `rest_exp`, `price_num`, `get_exp_num`, `mix_btn`, `base_change_btn`, `status_btn` (not ported) |
| `layout_unit_mix_base_select.csv` / `_elem_select.csv` | Unit pickers (`unit_thum` grid, `ok_btn` for materials) |
| `layout_unit_mix_play.csv` (`UnitMixPlayScene` @0x1c17110) / `_result.csv` | `screens/fusion/play.ts`: status window before→after, exp bar fill, LEVEL UP!, materials fading out; then the result panel with Continue. Simplified: no summoning-circle effect (`ConvCircleAdd.sam`), no bonus text / unit comment |

## Art
`unit_mix/`: `unit_mix_bar_base/gauge`, `unit_mix_btn_label1/2` (label over `sub_m_btn`), `base_change_btn_label1/2` (label over `sub_square2_btn`), `unit_continue_btn_label`. `unit_common_plate.png` (info plate). Platforms reuse `party_edit/unit_table.png` (original platform art for fusion not identified).

## Rules (server `UnitMix.cpp`, mirrored in `viewModel.ts`, tested in `tests/fusion.test.ts`)
- Price (`GameUtils::getMixGold`): sum over materials of `(baseLv + matLv) * 100`; x0.25 when the base is at max level.
- Exp per material: `total_exp/2.5 + cost*2 + adjust_exp + rarityBonus[rarity]`, x1.5 when the element matches the base; rarity bonus `[0,100,200,500,1000,1500,3000,5000,10000]`.
- Request: `units` with role `1` = base, `2` = material; `zel_cost_list[0].cost` = price (server recomputes it).
- Max 10 materials (mn10 layout). The server does not check squads or favourites; the client does: such units are greyed out in the picker.

## Deviations / not done
- Play/result scenes are simplified (see above); no status window (Status button), no sort/filter, no Zel-short or squad-member warning dialogs from the original, no special materials (frogs, imps, spheres): preview ignores their special effects.
- Unit sprites stand on the squad platform art.
