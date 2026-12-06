# Extra skills in quest battles

Of 1,653 extra-skill rows, the quest decoder supports every process in 404 rows and some processes in 851. The remaining 398 rows have no supported process. In total, 2,255 of 4,355 process slots decode. A decoded process still has to meet its own activation conditions in battle.

## Skill selection and targeting

The unit’s innate skill comes from `UserUnitInfo.extra_passive_skill_id`, with `UnitMst.extra_passive_skill_id` as the fallback. The server fills the roster field from this same master row in `gimuserver/gme/common/ExtraSkills.cpp`. The second slot, `extra_passive_skill_id2`, holds the skill the unit learned from an Elgif. The separate `add_extra_passive_skill_id` identifies a skill an Elgif can transfer in fusion. `UnitMst.extra_skill_id` identifies the SBB.

`ExtraPassiveSkillMst::getProcessIDList` (0x1320a90) and `getProcessTargetList` (0x1320d18) split each `process_id` entry into `passiveId,target`. Each entry takes the same-index `@` block from `process_param` and `term_param`. Extra trailing terms are padding. `BattleUnit::setExtraPassive` (0x1128028) dispatches target 1 to the holder. For target 2, `BattleParty::setPartyPassiveList` (0x10b47ec, 0x10b4974) checks the holder’s condition and places the effect in the party list. Each member, including the holder, consumes that list in `BattleUnit::setPartyPassive` (0x1c42cec). Passive 2 still filters **recipients** by element. For skill type 3, the first holder contributing a party slot claims its unit type before condition evaluation (0x10b45cc–0x10b4838).

The quest setup resolves the two roster slots. The native feature-gated third slot uses a separate unit-type bonus master lookup in `UnitStatusInfo::setExtraPassiveID3` (0x12825e8). Its table has no resolved web data entry. The current helper adapter also omits the helper’s SBB level, equipment and learned skill. A helper still counts toward squad categories and receives applicable party bonuses.

## Conditions

`BattleUnit::isEnableExtraPassive` (0x11295c4, 0x112992c) passes the holder’s SBB level, both equipped item IDs and the party’s unit IDs to `GameUtils::isEnableExtraPassive` (0x11a37c8). Skill type 1 requires SBB level 10 or higher, including for an empty term. Types 2 and 3 bypass the level check. The client reads zero when the SBB object is absent (0x11297a8, 0x112981c).

A block has the form `mode#kind,values%kind,values`. The native branches at 0x11a4620–0x11a46c8 implement **all clauses** for modes 0 and 1 and **any clause** for mode 2. Kind 0 skips a padding clause even when its argument carries a leftover ID. With padding alone, an all block succeeds and an any block fails. An explicitly empty term succeeds after the SBB check. A missing indexed term, an unknown code or malformed arguments cause the decoder to skip that process.

| Clause kind | Values separated by `:` | Source in the evaluator |
|---|---|---|
| 1 / 3 | Every / any listed item ID must appear in the holder’s two equipment slots. | 0x11a3c28–0x11a3ebc |
| 2 / 4 | Every / any listed unit category must appear in the squad, including the holder and helper. | 0x11a43f0–0x11a45c8, `UnitMst::getCategoryNo` |
| 5 / 6 | Every / any listed sphere type must appear on the holder. | 0x11a3ec4–0x11a437c, `ItemMst::getItemKind` |

For example, `2#4,20570%3,47300%0,0` in row 1500 activates if the squad contains category 20570 **or** the holder has item 47300. Categories use `UnitMst.category` (key `9PsmH7tz`, setter at 0x13f7998). Sphere types use `ItemMst.sphere_type` (key `92udyUrJ`, setter at 0x13e09c4).

`decodeExtraSkill(row)` returns parallel `passives` and `conditions` arrays. `checkExtraCondition(condition, ctx)` is a pure predicate usable at battle or turn start. All six clause kinds read roster or equipment data that stays fixed during a quest, so setup resolves them once. The engine applies eligible grants alongside the leader skills before the first action. Temporary effects use the engine’s replacement rule. When a timed effect expires, the underlying permanent grant resumes. Exact cross-source stacking during the overlap is an existing engine approximation.

## Coverage by passive ID

Counts use the 1,653 rows under `z5U7utsm` in the server’s `deploy/mst/extra_passive_skill_mst.json`, decoded with the `ExtraPassiveSkillMst` schema. Each row counts once per ID, even when the ID occurs several times. “Decoded” counts rows with at least one accepted slot for that ID. These counts measure decoder support independently of unit ownership, SBB level or current equipment.

| ID | Shared passive decoder | Rows containing ID | Rows decoded |
|---:|---|---:|---:|
| 1 | ATK, DEF, REC, crit and HP | 480 | 479 |
| 2 | Element-filtered stats | 167 | 167 |
| 4 | Ailment resistance | 108 | 108 |
| 5 | Single-element mitigation | 2 | 2 |
| 8 | Damage mitigation | 49 | 49 |
| 9 | Gauge points per turn | 90 | 90 |
| 10 | HC efficacy | 9 | 9 |
| 14 | Chance of damage mitigation | 24 | 24 |
| 19 | BC and HC drop rates | 37 | 22 |
| 20 | Ailment chances on attack | 38 | 38 |
| 24 | Heal when hit | 82 | 81 |
| 25 | Gauge fill when hit | 119 | 119 |
| 29 | Chance to ignore DEF | 44 | 44 |
| 31 | Spark damage | 248 | 241 |
| 32 | BC efficacy | 19 | 19 |
| 33 | Healing per turn | 60 | 60 |
| 34 | Critical damage | 150 | 150 |
| 41 | Stats with enough distinct squad elements | 1 | 1 |
| 47 | Gauge fill on spark | 64 | 64 |
| 48 | BB cost reduction | 65 | 65 |
| 50 | Elemental weakness damage | 168 | 167 |
| 53 | Resistance to critical and elemental weakness damage | 83 | 33 |
| 62 | Multi-element mitigation | 54 | 54 |
| 64 | BB, SBB and UBB attack bonuses | 60 | 59 |

The decoder skips nonzero fields beyond the shared layouts. These occur in one passive-1 slot, 15 passive-19 drop variants, seven passive-31 spark variants and 50 passive-53 resistance variants with additional channels. Four further slots of otherwise supported IDs have a literal `[]` in a category clause (rows 740166 and 750156). Their condition fails closed. Other slots in the same skill remain eligible.

The following 65 IDs have no implemented shared passive decoder. All their slots are skipped. Columns are ordered by descending row count.

| ID | Rows | ID | Rows | ID | Rows |
|---:|---:|---:|---:|---:|---:|
| 66 | 301 | 21 | 25 | 75 | 6 |
| 30 | 125 | 26 | 25 | 84 | 6 |
| 46 | 118 | 114 | 20 | 96 | 6 |
| 43 | 97 | 128 | 20 | 97 | 6 |
| 37 | 91 | 104 | 19 | 80 | 5 |
| 143 | 90 | 77 | 18 | 109 | 5 |
| 73 | 89 | 42 | 17 | 59 | 4 |
| 69 | 74 | 49 | 17 | 89 | 4 |
| 55 | 64 | 3 | 12 | 11006 | 4 |
| 11 | 63 | 35 | 12 | 61 | 3 |
| 74 | 57 | 88 | 12 | 10008 | 3 |
| 127 | 53 | 101 | 12 | 40 | 2 |
| 105 | 52 | 58 | 11 | 45 | 2 |
| 92 | 45 | 71 | 11 | 90 | 2 |
| 78 | 38 | 103 | 11 | 93 | 2 |
| 111 | 33 | 110 | 11 | 6 | 1 |
| 86 | 32 | 72 | 10 | 36 | 1 |
| 17 | 30 | 106 | 10 | 38 | 1 |
| 63 | 30 | 79 | 8 | 39 | 1 |
| 70 | 30 | 82 | 8 | 44 | 1 |
| 65 | 29 | 81 | 7 | 102 | 1 |
| 100 | 27 | 11009 | 7 |  |  |
