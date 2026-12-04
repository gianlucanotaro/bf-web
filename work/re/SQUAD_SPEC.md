# Squad (party) edit screen (issue #20)

Original screen: party edit scenes in `libgame.so`, driven by APK layout CSVs (`x,y,w,h,font,id`, 640-wide canvas). Port target: `webapp/src/screens/squad/` (replace the custom `editor.ts`/`editor.css`).

## Layouts (work/assets/content/_dlcbundle)
| File | Role |
|---|---|
| `layout_party_top.csv` | Party menu: party_edit, unit_list, unit_mix, unit_evo, unit_sell buttons (entry point) |
| `layout_party_edit_top.csv` | Squad overview: 5 `party_unit0..4` slots (45,359 / 379,359 / 212,476 / 379,595 / 45,595, 216x98), `cost_num`, `leader_skill_label/name/desc`, `slide_area`, `detail_btn`, `leader_change_btn` |
| `layout_party_edit.csv` | Editor with unit list: `party0..4` (100x180 standing art at y=76/115), `leader_change_btn`, `status_btn`, `sort_btn`, `filter_btn`, `scroll_area` + `unit_thum` grid (98px), `cost`, `unit_num`, per-unit `party_unit_lv/cost` labels, header_back/title |
| `layout_party_edit2.csv` | Newer editor: `party_base_panel`, `party_front1..3`/`party_back1..2`, `remove_btn`, `auto_edit_btn`, `status_btn`, `leader_skill`, `unit_select_label`, `detail_btn`, `back_btn` |
| `layout_party_edit_list.csv` / `_select.csv` | Full-screen unit picker (`unit_thum`, `sort_btn`, `unit_num`, `scroll_bar`) |
| `layout_party_edit_confirm.csv` | Pick dialog: `base`, `unit_thum`, Lv/Atk/Def/Heal labels+nums, `select_btn`, `detail_btn`, `back_btn` |

## Art (content/)
`party_edit/`: `cost_icon`, `leader_change_btn_label1/2`, `party_detail_btn_label1/2`, `party_edit_st_label`, `party_status_char(_short)`, `plate_total_cost`, `unit_table`.
`common/`: `base.jpg`/`base2.jpg`, `deck_name_label`, `leader_skill_label_simple`, `leader_skill_icon`, `party_icon`, `item_frame_0..7`, `header_title_base2_extend`.

## Plan
1. Choose `layout_party_edit_top` (overview) + `layout_party_edit` (editor/list) as the two scenes; `edit2` is the later variant, use only for `remove_btn`/`auto_edit_btn` if needed.
2. Load layouts via `layoutAsset()` like unitdetail; place by csv rects.
3. Keep existing `squad.ts` service logic and cost-cap check.
4. Unknown: which exact scene class uses which csv. Verify with `nm`/strings on `libgame.so` before finalizing; note deviations here.
