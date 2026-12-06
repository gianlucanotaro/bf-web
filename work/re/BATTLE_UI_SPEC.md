# Battle UI spec (web client)

What the web battle screen draws, where, and the evidence for it. Code: `webapp/src/screens/battle.ts`
(orchestration) and `webapp/src/battle/view/*` (layout.ts, field.ts, panel.ts, hud.ts, numbers.ts,
cggSprite.ts, assets.ts). Rules are in `BATTLE_SPEC.md`; this file covers only presentation.

## Coordinate system
- `layout_battle.csv` (content/_dlcbundle; loaded by `BattleManager::getLayoutFile` @0x105c39c):
  `x,y,w,h,fontSize,name` in the 640x960 design space. Stage points = value / 2.
- 568-high screens: `GameLayer::getOffsetY()` shifts the 480-high layout down by (568-480)/2 = 44 pt
  (`OFFSET_Y`). The field background is extended upward; `battle_header_ip5.png` fills the top band
  (placed only when `getOffsetY() != 0`, `MissionBattleManager::initializeChild` @0x10637b4).
- Sprite rects on `battle/battle_ui.png` (700x1350) are the CCRect constants in
  `MissionBattleManager::initializeChild` (@0x10603e0) and `setUnitPanel` (@0x106ce0c); table in
  `view/layout.ts` (`UI`).

## Field (0..276 pt)
| Item | Asset | Position |
|---|---|---|
| Background | `content/dungeon/<mission bg>` 640x440 | object-fit cover in (0,40,320,236), bottom-aligned |
| Party units | unit cgg/cgs (gfx/unitAnimator), facing left | `PARTY_POS` (BattleParty::setUnitPosition @0x10bbdd8, int pairs 0x2323e20..) + 44 |
| Enemies | unit cgg/cgs mirrored | MissionStart `position` "x:y" in 2x px: (x/2, y/2+44) |
| Target mark | `battle/battle_target_mark.png` 66x66 -> 33 pt, pulsing | centre of the targeted enemy (PlayerParty::setLockMark) |
| Hit burst | `content/effect/{cgg,cgs,img}` effect 102 (normal), 101 (critical / BB) at scale 0.6/0.7 | target centre +-7 pt jitter |
| Damage numbers | `battle_damage_font.fnt/.png` (16x23 glyphs) at 0.5 | rise 14 pt in 150 ms, fade from 650 to 900 ms |
| Heal numbers | `battle_recover_font.png` with the damage font's .fnt grid | same motion |
| BC / HC crystals | `drop_battle_crystal`, `drop_heart_crystal` cgg/cgs (2x, scale 0.5) | bounce at the hit enemy, then arc to the receiving unit; gauge/HP update on arrival |
| Zel / karma drops | `drop_zel`, `drop_karma` cgg/cgs | arc to the header counters |
| BB dim | black overlay alpha 0.45 while a Brave Burst plays | whole field |

Unit motion: on an `attack` event a party unit plays `move` toward (target centre x + 45, target y + 2)
in 260 ms, plays `atk` (`skill` for bursts), and each `hit` waits until `start + frame * 1/60 s`
(damage_frame ticks); then it runs back in 220 ms. Enemies attack in place with a 10 pt lunge.
Deaths fade out (600 ms enemies, 400 ms party) with a white flash.

## Header (top band, 0..47.5 pt)
| Item | Asset | Position |
|---|---|---|
| Header | `battle/battle_header_ip5.png` 640x95 | (0,0,320,47.5) |
| Zel plate | battle_ui `CCRect(162,59,79,17)` | `reward_zel` (2,2) -> y + 24 (assumed, see below) |
| Karma plate | battle_ui `CCRect(162,77,79,17)` | `reward_karma` (128,2) -> y + 24 |
| Unit plate | battle_ui `CCRect(162,95,50,17)` | `reward_unit` (212,2) -> y + 24 |
| Counters | `battle_ui_font02.fnt` (digits, '/') at 0.5, right-aligned in the plate | plate x+18 .. x+w-4 |
| Menu | `battle_menu_btn1/2.png` 112x42 -> 56x21 | `menu_btn` (271,1.5) -> y + 24 - 2; asks "Give up?" and returns to the quest list |
| Battle count | "BATTLE" label + `battle_ui_font01` "n/m" | (4,49) (assumed placement) |

Assumption: the reward plates' y. The layout gives y=2 pt in the 480 space; on tall screens they
must sit inside the header band, so the web client places them at y + 24 (blue band). Not yet
confirmed from `initializeChild`'s setPosition arguments.

## Unit panels (layout_battle.csv; offsets relative to frame1 at (0,276.5))
Panel order on screen: frame1 left top, frame3 left middle, frame2 left bottom, frame4/6/5 right
(party index i -> frame(i+1)).
| Item | Asset / rect | Relative position (pt) |
|---|---|---|
| Face | `unit/img/unit_ills_battle_<id>.png` 108x108 -> 54 pt, clipped | `unit_face` (6,4,55,48) |
| Frame | battle_ui `frameNormal (1,0,160,58)`; `frameActive (1,61,..)` acting/acted; `frameDead (163,295,..)` KO | (0,0,160,58) |
| Status base | battle_ui `CCRect(218,1,95,38)` | `status_base` (59.5,-1) |
| Skill base | battle_ui `CCRect(218,39,95,15)` | `skill_base` (59.5,37) |
| Name | Arial Bold 9 pt | `unit_name` (61.5,7,73.5,13) |
| HP number | `battle_ui_font01` at 0.45, right-aligned | `unit_hp` (73,17.5,62.5,16.5) |
| HP bar | battle_ui green `(1,273,88,5.5)`, red below 20 % | `unit_hp_gage` + (1,0.5), width 88 x HP fraction |
| BB bar | battle_ui blue `(91,273,..)`, gold `(181,273,..)` when full, dark base `(91,288,..)` | `unit_bb_gage` + (1,0.5) |
| Element | battle_ui element icons (38+27i, 920), 25x25 | `unit_elem` (2.5,41) |
| KO mark | `battle/battle_dead.png` 149x66 -> 74.5x33 | over the face |
| BB ready | `BattleBraveBarstBg` cgg (320x116, the whole panel) + `BattleBraveBarstBar` cgg (190x20, the gauge), looping, additive; `labelBB` battle_ui `CCRect(149,430,57,7)` on the skill base | panel canvas |
| Empty slot | battle_ui `frameDead`, darkened (setUnitPanelNothing) | frameN |

Input (original behaviour): tap a panel = the unit acts now (`Battle.act(key,'attack',target)`);
swipe the panel up > 18 pt = Brave Burst (when `canBurst`); tap an enemy = set the target. When
every living unit has acted, `endPlayerPhase()` runs and its events are animated. AUTO taps every
ready unit with 120 ms stagger (so hits can spark), bursting when full.

## AUTO, enemy info, items
| Item | Asset | Position |
|---|---|---|
| AUTO | `battle/battle_auto_btn3.png` (AUTO), `battle_autooff_btn1.png` while auto runs | `auto_btn` (261.5,238,57,22) |
| Enemy element | battle_ui element icon at 13.5 pt | `enemy_elem` (17.5,247.5) |
| Enemy name | Arial Bold 12 pt | `enemy_name` (47,245.5,122,16.5) |
| Enemy HP | battle_ui `enemyHpBase (1,254,298,7)` + `enemyHpFill (1,263,..)` scaled by HP | `enemy_hp_gage` (11.5,265) |
| Item footer | `battle_footer_base_ip5.png` 640x197 at y 469.5, `battle_footer_frame_ip5.png` 640x227 at y 454.5 | bottom of the screen; items are not implemented, so the slots are empty |

## Fallbacks and gaps
- **Hit / BB effects:** `.sam` effects are not parsed. Hits use the `content/effect` cgg bursts
  (101/102). `UnitMst.effect_frame` ("tick:id:n") was checked: id 121 is `effect_prt_121.plist`, a
  cocos2d particle whose embedded texture is an ice-crystal sprite, so the middle field is not a
  per-unit hit-effect id. Its real meaning is not known yet, so it is not used.
- **BB cut-in:** the original plays a `.sam` cut-in. The web client dims the field, flashes the
  panel and shows the burst name in a dark strip at y=66. This is a fallback.
- **Victory / defeat:** no matching art was found in the content. A styled text banner
  ("VICTORY!" / "DEFEAT") is shown for 1.8 s before MissionEnd and the result screen.
- Popups (done, `webapp/src/battle/view/effects.ts`, original .sam clips): `Critical(.Add)` "CRITICAL!!" on a critical hit,
  `Spark(.Add)` / `SparkCritical(.Add)` "SPARK!!" on a spark hit (`DamageList::setSparkEffect`; the Blue / Rainbow
  variants depend on spark bonus tiers and are not used), `BattleAttBetterIcon` / `BattleAttWorseIcon` for element
  advantage / disadvantage, `Guard(.Add)` for a guarding unit.
- BB cut-in (done, simplified; original `BattleSkillCutinScene`): `BraveBurstCutin(.Add)` band + the unit's
  `unit_ills_full` art sliding through it + the burst name. The Super / Ultimate variants (`SuperBraveBurstCutin`,
  `UltimateBraveBurstCutin`) are not used because the engine has no SBB / UBB yet.
- Guard UI: flick a unit panel DOWN to guard (flick up = Brave Burst, tap = attack). The original's panel slide
  menu (`BraveBurstSlideMotion` / `GuardSlideMotion`) is not reproduced.
- On a taller screen the battle sits at the bottom and the field background extends to the top.
- Not drawn yet: buff markers, items, overdrive, the SBB / UBB labels, battle_pierce_font numbers, Immune popup wiring.

## Status icons (#28, done in `webapp/src/battle/view/statusIcons.ts`)
- `battle/battle_buff_icon.png` is a 15 x 13 atlas of 32px cells (cells read off the atlas by eye: 0 ATK up, 1 ATK down, 2 DEF up, 3 DEF down, 4 HEL up, 5 HEL down, 6 CRT up, 8 HC drop, 9 BC drop, 10 item drop, 54-59 ailment resist, 73 mitigation, 74 spark damage, 101 BB fill rate, 102 crit damage). `battle/battle_bad_icon.png` holds the six ailment cells: poison, weak, sick, injury, curse, paralysis (ailment ids 1..6).
- A row of up to five icons floats above every unit (ailments first, then stat buffs / debuffs, then timed effects); a `buff` / `ailment` event pops the icon over the target; a `poison` event shows the damage number.
- Not done: the original's buff list overlay (`battle_buff_list_*`), icons for the rarer effects (element boosts, spark / guard variants), resistance popups.
