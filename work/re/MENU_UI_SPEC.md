# Menu UI spec (web client)

Coordinates: stage px (320x568). Layout CSVs are in the 640x960 design space, so stage = csv/2,
plus a vertical anchor offset: `top` +0 (header), `body` +44 (scene content), `bottom` +88 (footer),
from `GameLayer::getOffsetY()` = (568-480)/2 (see `AnotherHomeScene::setLayoutControl @0x16e28bc`).
Art is drawn at 2x, so images are shown at natural/2. Layouts come from `content/_dlcbundle/*.csv`
or the APK built-ins (`/apk/*.csv`) via `webapp/src/ui/layout.ts`.

## Shared chrome (`webapp/src/ui/chrome.ts`)
| Part | Image | Position / evidence |
|---|---|---|
| Header frame | `header/header_ui.png` (0,0,644,174) | `layout_header.csv` header_base; `GameScene::setHeaderControl @0x1627650` |
| EXP / energy gauges | `header_ui.png` strip at y=180 (140x24 each) | exp_gage / stamina_gage, drawn under the frame |
| Level, gems, zel, karma | bitmap font `num16_font.fnt` | level_num / coin_num / zel_num / karma_num |
| Name | Arial Bold text | user_name |
| Sub-header | `/apk/header_title_base.png` (415x84), `/apk/header_back_btn1/2.png` | screens' title (120,144,400,60) and back_btn (13,152,95,44); `GameScene::setSubHeader` centres at x = w*0.5 |
| Footer | `footer/footer_base` atlas (button_base, ticker_base) + `footer/footer_btn` atlas (`btn_*_01/02`) | `layout_footer.csv`; `GameScene::setFooterControl @0x163553c` |
| Windows | `wide_use/wide_use_frame_*` 9-slice | `GameScene::setBaseControl` |

## Title (`screens/title.ts`)
- `layout_title.csv` (top anchor). `TitleScene::setLayoutControl @0x1b86c6c`: title_bg is ONE image,
  `getEp3TitleLogoFlg() ? title2_logo.png : title_logo2.jpg`; we use `title/title2_logo_iph5.png` (640x1136).
- `title/title_msg.png` ("TOUCH SCREEN", blinking) at start_btn (0,747 -> y 373.5).
- Not drawn: info/news button (no news on the private server; the earlier `info_btn1.png` was a
  592x156 dialog plate, not the button), transfer/wiki/support buttons.

## New player (`screens/create.ts`)
- `layout_user_create.csv` (body). `UserCreateScene::setLayoutControl @0x1c36bac`: setBaseControl window,
  `note` text, `input_text` (86,174,148,30), `create_btn` (72.5,247,175,39).
- Images: `common/base.jpg`, wide_use window, `common/handle_name_frame.png` around the input,
  `/apk/sub_m_btn1/2.png` + `common/button/sub_m_btn_decide_label1/2.png` ("Select").
- Starter picker: the original picks the starter during the tutorial and has no layout for it, so the
  four starters are cards under the window using `common/base2.jpg`, `unit/img/unit_ills_full_<id>.png`,
  `common/attribute_mark.png`, `common/handle_name_frame.png` (positions are ours).

## Home (`screens/home.ts`)
- `layout_home2.csv` (body). Background `/apk/base.jpg`.
- Party: unit1..5 slots with `home/home_character_frame_bg.png`, unit full art cropped by
  `UnitMst.home_img_pos` (`AnotherHomeScene::setUnitImage @0x16e02c8`), `home/home_character_frame.png` at party_frame.
- Button row: `home/home_new_btn_{menu,mission,shortcut,exchange,info,box}3/4.png` at the `*_new_btn` items.
- Menu windows: `AnotherHomeScene::initialize @0x16df200` builds a paged ScrlObjectList over menu_area
  (x -48, width menu_area.w+96, object width 170) with `home_win_arena2.png`, `new_home_win_quest.png`
  (initial page), `home_win_smn_lab(_off/_close).png`. We use pitch 170 and the `_off` Summoner Lab.
  Window display scale (0.62 of natural/2) is estimated, not read from HomeScrlIcon.
- Page marks: `home/home_position_mark.png` (2 states, 40x40 each) at page_mark.
- Not drawn: badges (present/unread counts), ticker text, interactive_banner, overlay menus
  (shortcut/exchange pop-outs from `initOverlayMenus`).

## Unit list (`screens/units.ts`)
- `layout_unit_list.csv` (body): unit_thum (6.5,154,48,48), unit_num, sort_btn (203,399.5,100.5,48).
- Images: `unit/img/unit_ills_thum_<id>.png`, `common/item_frame_<rarity-1>.png`,
  `common/attribute_mark.png` (26x26 cells), level in `num16_s_font`, count in `num16_font`,
  `/apk/sub_square2_btn1/2.png` + `common/button/sub_square2_btn_sort_label1/2.png`.
- Grid pitch 60 (5 per row) is ours; scroll_bar image not drawn. Sort button is inert.
- Rarity stars (`common/star_rare.png`) are available in `ui/img.ts` but not shown on thumbnails
  (the original shows them only in detail views).

## Quest: dungeon select (`screens/quest.ts` questScreen)
- `layout_dungeon_select.csv` (body). Background area image `area/<AreaMst.img>_iph5.jpg`.
- `AnotherDungeonSelectScene::setArea @0x1832d04`: `mission_select/dungeon_name_frame_off.png` plate per
  dungeon, `dungeon_name_frame_light.png` highlight on uncleared, `clear.png`; area name in
  `mission_select/area_name_frame.png` at area_name. Cleared dungeons + the next uncleared one are listed.
- List y start (160) and 32px pitch are estimated. Not drawn: arrow_left/right (area paging), vortex/gate
  marks, campaign banners.

## Quest: mission select (`screens/quest.ts` missionListScreen)
- `layout_mission_select2.csv` (body): mission_frame (4.5,162.5,311,88) with mission_name,
  action_point_cap, battle_cnt_cap, mission_desc, clear_img; home_btn (214,132).
- `AnotherMissionSelectScene::setMissionList @0x1893ff4`: `mission_frame_off.png` base, `mission_frame_light.png`
  on uncleared, `clear.png`. `setLayoutControl @0x1896ca8`: home_btn = `sub_s_btn1/2.png` + `home_btn_label1/2.png`
  (drawn over the right end of the sub-header plate, as the layout places it).
- Text-only (no original caption images found): "Energy N", "Battles N". Not drawn: unit_thum/unit_cnt_cap,
  reward_icon, campaign text.

## Result (`screens/result.ts`)
- `layout_mission_result_top.csv` (body): quest_name, get_zel/karma icon/label/num, get_exp_label/num,
  exp_bar, lvup_text.
- Images: `common/base.jpg`, wide_use window, `mission_result/mission_result_get_cap_frame.png`,
  `/apk/zell_thum.png`, `common/karma_thum.png`, `common/experience_point.png`, `num32_font`,
  `/apk/dl_bar_frame.png` + `/apk/dl_bar.png`, `/apk/sub_m_btn` + `/apk/ok_btn_label`.
- No original image found for "LEVEL UP!" (lvup_effect is an animation) -> text. The OK button position
  is ours (the original advances on tap). Unit-EXP / drop pages (layout_mission_result_unit/_material) not built.

## Placeholder (`screens/placeholder.ts`)
- `common/base.jpg`, header, sub-header with the screen title, footer; "Coming soon" text.

## Screenshots
`work/shots/menu-{title,create,home,units,quest,missions,result,placeholder}.png`
(result/placeholder rendered directly via a Runtime.evaluate step, since the battle screen is owned elsewhere).
