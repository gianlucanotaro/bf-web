# Unit detail screen (issue #19)

Original scene: `UnitDetailUserUnitScene` in `libgame.so`. Port: `webapp/src/screens/unitdetail/`.

## Evidence
| What | Function / address | Notes |
|---|---|---|
| Asset download | `UnitDetailUserUnitScene::downloadFiles` @0x1bb9eec | unit art, omni rarity, sphere frames |
| Whole screen | `UnitDetailUserUnitScene::setStatusInfo` @0x1bba36c (29 KB) | reads `layout_unit_detail_userunit.csv` ids `type_frame`, `lvup_frame`, `atk/def/hel_frame`, `sphere_frame1/2`, `cost_frame` |
| Full art | same, `UnitMst::getDetailImgPos`, `GameSprite::setPosition/setSize` at `unit_img` | `unit/img/unit_ills_full_<id>.png` (674x526 @2x) |
| Captions | `GameUtils::getStatusCaption` @0x119602c | `status_char.png`, 1x row pitch 15 (HP y=45, Atk 60, Def 75, Rec 90) |
| Frames | `GameUtils::setStatusFrame` @0x1eb90ec | `status_frame_{s,m,b,up}_{l,c,r}.png` 3-slice |
| Level / EXP | `UnitStatusInfo::getLv`, `UnitMst::getMaxLv`, `getExp`, `ProgressBarEx` with `unit_mix_bar_base.png` / `unit_mix_bar_gauge.png` | EXP to next from `UnitExpPatternMst` (`need_exp` is per step, server `UnitMix.cpp` `unitMix_expForLevel`) |
| Stats | `getMaxHp/getAtk/getDef/getHeal` + `setStatusBitmapLabel` @0xc1c190; `getExt*` + `setStatusBitmapLabelExt` | shown as `base+add` and `+ext` |
| Cost | `UnitMst::getCost` | `cost_frame` |
| Leader skill | `UnitDetailUserUnitScene::setLeaderSkill` @0x1bcee18: `UnitMst::getLeaderSkillID`, `LeaderSkillMst::getLeaderSkillName/getDescription` | ids `leader_skill_name/desc` |
| BB / SBB / UBB | `setBraveBurst` @0x1bca314: `getBbSkillInfo`, `getSbbSkillInfo`, `getUbbSkillInfo`, `UnitSkillMst::getSkillName/getDescription`, `getSkillLv` | ids `brave_burst_name/desc`; panel `common/leader_burst_label.png`; SBB/UBB pill overlays `leader_burst_label_super.png` / `_ultimate.png` |
| Extra skill | `setExtraPassivSkill` @0x1bcbe94 / `setAddExtraSkillLabel`: `ExtraPassiveSkillMst::getSkillName/getDescription` | panel `common/extra2_label.png` at `add_extra_skill_base` |
| Page switch | `setChangeSkillBtn(int,int)` | original uses a button; see deviations |

## Deviations / no original asset
- **Evolution path**: not part of this scene in the original (evolution lives in the Evolve scenes). Drawn as a row of `unitIcon` thumbnails over the `sphere_frame1/2` area. No original asset.
- **Spheres**: not implemented; their frames are used by the evolution row.
- **Name/element/rarity row**: original draws it in the sub header (`setDetailUnit`); exact position not recovered. We place element mark, `star_rare.png` stars and the name between the sub header and `type_frame`.
- **Unit type names**: `F_UNIT_TYPE_MST` names are text keys (`MST_UNITTYPES_n_NAME`) with no shipped text table; hard-coded English names Lord/Anima/Breaker/Guardian/Oracle/Rex.
- **Skill page switch**: tapping the skill panel cycles LS+BB -> LS+SBB -> LS+UBB -> Extra Skill. The original change-skill button art (`setChangeSkillBtn`) was not identified.
- **Art position**: `UnitMst::getDetailImgPos` offsets are not in our UnitMst schema; art is centred on `unit_img` with a fixed offset.
- Not ported: favourite button, sell/fuse/evo modes (`setDetail*`), omni/DBB, sphere icons, numbers in bitmap font (text labels used).
- No footer on this screen.
