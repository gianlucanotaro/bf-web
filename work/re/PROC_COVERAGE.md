# Proc coverage

The registry contains 68 active IDs. It handles 39 of the 40 most widely equipped IDs. Deferred in that group: 43. ID 6 covers its BC/HC-only variant. A nonzero item bonus disables the burst until quest item rolls are modeled. IDs 23 and 88 support spark damage with zero secondary fields. Nonzero secondary fields are unverified.

Generated with `node --experimental-strip-types scripts/proc_coverage.mjs`. Ranked by distinct referencing unit IDs across tiers, then distinct skill definitions. Different evolutions count separately. Each category gives distinct skills / units. BB, SBB and UBB are assigned by the three UnitMst references. All skills includes unassigned definitions. Leader and extra counts include unequipped definitions. Repeated proc slots count once.

Samples use English sgtext or APK text keys, literal descriptions, or the first level’s parameter group. Descriptions cover the entire skill. Registry support means a burst opcode handler exists in the quest engine. Leader passives use their own decoder. Extra skill conditions and UBB activation are outside the burst dispatcher.

## Encounter coverage

Mission counts join distinct monster skill IDs in the archived stage and script monster rows to SkillMst. The encounter rows count skills accepted by the level-1 burst builder. The all-master row counts opcode coverage across distinct SkillMst definitions and includes unused rows and unsupported parameter variants.

| Scope | Before | After |
|---|---:|---:|
| Active registry IDs | 45 | 68 |
| 40 most widely equipped IDs | 35 | 39 |
| All active skill definitions, every opcode registered | 22,783 / 33,381 | 28,104 / 33,381 |
| Ken Kaneki’s Centipede BB (850768) | 0 / 1 | 1 / 1 |
| Solar Fervor Seria in Strategy mission 2100000 | 4 / 9 | 9 / 9 |
| Trial missions 2000000–2000015 | 145 / 290 | 254 / 290 |
| Strategy missions 2100000–2100007 | 69 / 176 | 162 / 176 |
| Trial and Strategy, deduplicated | 200 / 430 | 384 / 430 |
| Raid route encounters | 7 / 7 | 7 / 7 |

The raid scan followed RaidMissionMst map IDs from 2000 onward through RaidPointMst and the server’s archive fallback order. It found 18 source missions on 42 maps. Raid boss parts in `RaidBattles.cpp::partMonster` use AI 1 and have no monster skill references. The original raid tables name boss parts and battle groups, but the available archive has no original boss-part skill lists to join.

### Client traces for newly covered IDs

| IDs | Client evidence and engine rule |
|---|---|
| 26 | `procCommand` 0x11095b0 stores buff 50. `setDamage` 0x1102f50–0x11030ac repeats each normal hit by the configured count and frame interval and uses the bonus damage percentage. `DamageData::update` reads extra-hit BC, HC and Zel modifiers at 0x103ca38, 0x103cb4c and 0x103cdb4. Nonzero item modifiers still disable the burst. |
| 33 | 0x110aa14 rolls the removal chance and calls `clearUpBuffList`. The engine clears applicable timed buffs and restores any underlying passive grants. |
| 44, 126 | 0x110bcc0 stores the first three fields, the element flag and a source-party slot in buff 71. `exitTurn` calls `getTurnSlipDamage` for the recipient. `calcSlipDamage` at 0x111c31c uses raw source ATK, flat ATK, full recipient DEF, optional element scaling and the 25–32 flat-term divisor. Proc 126’s buff 150 reduces slip damage in `atkSlipDamageCat` at 0x111c750. |
| 49 | 0x110d2b8 rolls chance and schedules event 2. `updateBattleEvent` at 0x10fa8b4 either sets HP to zero or schedules damage equal to max HP, using the configured delay and damage frames. |
| 92, 132 | 0x1113f24 retains the highest flat and percentage max-HP bonuses independently. 0x1114958 writes buffs 157/158 after independent critical and elemental vulnerability rolls. `calcAttack` adds their percentage points to the corresponding multipliers at 0x1119cc4 and 0x1119a54. |
| 7, 56 | 0x1107fac and 0x110d698 grant guaranteed and chance-based reraise with a configured HP percentage. The lethal-hit branches in `DamageData::update` at 0x103c224–0x103c3dc perform the reraise check. The engine consumes the grant and skips the remaining hits on that target in the current attack. |
| 13, 64 | `readySkill` 0x1104be8–0x1104c88 queues random targets with replacement and a delay and interval. Proc 13’s damage path divides noncritical damage by the strike count. Proc 64 at 0x1111588 adds capped ATK for consecutive uses of the same skill. |
| 27, 28, 48 | 0x1109784 rolls max-HP damage with a regular-attack fallback. 0x110a104 uses fixed damage. 0x110d1dc rolls percentages of current and max HP and adds flat damage. |
| 32, 127 | 0x110a9c8 sets the caster’s element override. Proc 127 sets buff 151, which matches the `target_mark` and `target_mark_off` AI search terms at 0x11336e4 and 0x113374c. |
| 34, 71 | 0x110ab28 rolls chance, flat gauge points and percentage of capacity for immediate drain. Proc 71 writes a signed modifier to positive gauge gain, read by `incSkillGage` at 0x111a580. |
| 50, 53, 57, 59 | 0x110d3ec stores reflection range and chance. 0x110db8c stores six ailment counter chances. 0x110d7e8 stores separate base and bonus BC/HC drop resistance. 0x1111334 sets the signed BB/SBB/UBB ATK modifiers. |
| 62 | 0x110d940 replaces the existing elemental barrier. `elemBarrierDamage` at 0x11478b8 uses the barrier’s element matchup, DEF/3, absorption percentage and remaining HP before damage is split into hits. |

The engine uses the existing synchronous combat model and hit, heal, death and gauge events. Client animation scheduling, PvP-specific reraise caps and stacking of multiple grants for the same effect remain outside these figures.

Among the 46 Trial/Strategy skills still blocked, the most common missing opcodes are 37 (27 skills), 36 (10), 43 (5), 119 (3) and 84 (1). Proc 37 calls `MonsterParty::entryReinforcement` at 0x110b5c4. It needs runtime spawning of monster templates that the battle builder currently only places through opening wave groups. Proc 36 applies leader-skill suppression (buff 60, read by `BattleUnitPassive::isEnable` at 0x114e130), which needs the engine’s merged leader and personal passive grants to be resolved independently. Proc 119 writes buff 148, but its gameplay effect is unresolved. IDs 43 and 84 need the OD lifecycle. Trigger rules for 10007 and 70002 remain unverified. Kaneki’s SBB and UBB still require 70002, and his SBB also requires 89.

## Burst procs

| ID | Units | All skills | BB | SBB | UBB | Support / reason | Sample |
|---|---|---|---|---|---|---|---|
| 1 | 1751 | 18432 | 1626 / 1628 | 884 / 885 | 554 / 555 | Attack | BB 10011 · 5 combo Fire elemental attack on all enemies |
| 5 | 807 | 7657 | 453 / 453 | 461 / 461 | 424 / 424 | Element-filtered stat boost | BB 10081 · Boost to all allies' ATK for 3 turns |
| 47 | 424 | 1166 | 126 / 126 | 385 / 385 | 320 / 320 | HP-scaled attack | BB 30932 · 5 combo Earth attack on single foe (damage relative to remaining HP) & boosts own critical hit rate |
| 11 | 401 | 3134 | 377 / 377 | 77 / 77 | 24 / 24 | Inflict ailments | BB 10021 · 2 combo Fire elemental attack on single Enemy & probable Injury effect |
| 24 | 374 | 1171 | 101 / 101 | 291 / 291 | 196 / 196 | Convert a stat into bonus stats | BB 10855 · 13 combo Fire, Dark attack on all foes & boosts Atk relative to Def for 3 turns |
| 23 | 341 | 1455 | 125 / 125 | 214 / 214 | 254 / 254 | Spark damage boost | BB 10273 · 8 combo powerful Fire attack on all enemies & boost in Spark damage for 3 turns |
| 9 | 278 | 1552 | 131 / 131 | 174 / 174 | 138 / 138 | Element-filtered stat reduction | BB 20533 ·  9 combo Water elemental attack on all enemies & chance of decreasing Atk and Def for one turn |
| 19 | 274 | 758 | 152 / 152 | 77 / 77 | 138 / 138 | Gradual BB fill | BB 10293 · 9 combo Fire elemental attack on all enemies & gradually recovers BB gauge for all allies for 3 turns |
| 18 | 248 | 1667 | 154 / 155 | 119 / 120 | 163 / 163 | Damage reduction | BB 20273 · Reduces damage taken by half for 1 turn |
| 54 | 235 | 912 | 41 / 41 | 158 / 158 | 190 / 190 | Critical damage boost | UBB 260736 · 24 combo massive Dark attack on single enemy & hugely boosts critical hit damage for 3 turns |
| 31 | 235 | 717 | 181 / 181 | 100 / 100 | 23 / 23 | Fill other units’ BB gauges | BB 10553 · 7 combo powerful Fire attack on single enemy & slightly boosts allies' BB gauge |
| 3 | 233 | 722 | 121 / 122 | 63 / 64 | 129 / 130 | Gradual heal | BB 10112 · Gradual recovery to all allies' HP for 3 turns |
| 45 | 232 | 840 | 88 / 88 | 161 / 161 | 138 / 138 | Burst ATK boost | BB 10336 · 12 combo Fire attack on all foes & boosts BB Atk for 3 turns |
| 20 | 230 | 595 | 109 / 109 | 122 / 122 | 96 / 96 | BB fill when attacked | BB 60493 · Gradually recovers BB gauge for all allies for 3 turns & increases BB gauge when damage is taken |
| 2 | 224 | 1466 | 181 / 181 | 104 / 104 | 3 / 3 | Heal | BB 20040 · Recovery of all allies' HP |
| 55 | 198 | 682 | 47 / 47 | 141 / 141 | 151 / 151 | Elemental weakness damage boost | BB 10684 · 8 combo powerful Fire attack on all foes, gradually boosts BB gauge for 3 turns & boosts Fire, Earth elemental damage |
| 30 | 193 | 1338 | 135 / 135 | 116 / 116 | 23 / 23 | Add attack elements | BB 10222 · 6 combo Fire elemental attack on single enemy & adds Fire element to attack for 3 turns |
| 8 | 176 | 331 | 78 / 78 | 15 / 16 | 134 / 134 | Increase maximum HP | BB 50786 · 20 combo powerful Light attack on all foes, boosts max HP & greatly boosts BC, HC drop rate for 3 turns |
| 85 | 159 | 400 | 85 / 85 | 44 / 44 | 83 / 83 | Recover a fraction of incoming damage | BB 30734 · 8 combo Earth attack on all foes, considerably boosts Atk, Def for 3 turns & probable slight HP recovery when attacked for 3 turns |
| 6 | 155 | 559 | 115 / 115 | 75 / 75 | 25 / 25 | BC/HC drop boost (item bonus unsupported) | BB 40081 · Boost to BC and HC drop rate for all allies for 3 turns |
| 43 | 155 | 389 | 72 / 72 | 77 / 77 | 67 / 67 | OD fill. UBB activation history modifies the fill in procCommand at 0x110bc28. The engine has no OD lifecycle. | BB 30704 · 8 combo powerful Earth attack on all foes, slightly boosts OD gauge & gradually boosts BB gauge for 3 turns |
| 67 | 154 | 370 | 65 / 65 | 102 / 102 | 57 / 57 | BB fill on spark | BB 20754 · 8 combo Water attack on all foes, boosts BB gauge & Spark damage slightly boosts BB gauge for 3 turns |
| 38 | 153 | 742 | 140 / 140 | 45 / 45 | 5 / 5 | Cure ailments and stat reductions | BB 10503 · Recovers HP & removes all status ailments for all allies |
| 29 | 150 | 1117 | 118 / 118 | 93 / 93 | 55 / 55 | Multi-element attack | BB 30293 · 8 combo Fire, Water, Earth and Thunder elemental attack on all enemies |
| 78 | 144 | 530 | 50 / 50 | 91 / 91 | 27 / 27 | Self stat boost | BB 10904 · 15 combo Fire attack on all foes, slightly boosts own Atk & boosts own critical hit rate for 3 turns |
| 17 | 139 | 550 | 103 / 103 | 41 / 41 | 17 / 17 | Ailment resistance | BB 40443 · All status ailments removed and nullified for all allies for 3 turns |
| 58 | 128 | 420 | 41 / 41 | 80 / 80 | 63 / 63 | Spark vulnerability | BB 40631 · 6 combo Thunder attack on all foes & probability of slight Spark damage boost for 2 turns |
| 52 | 121 | 401 | 77 / 77 | 49 / 49 | 8 / 8 | BC efficacy | BB 10721 · 6 combo Fire attack on single foe & slightly boosts BB gauge fill rate for 3 turns |
| 44 | 118 | 805 | 71 / 71 | 68 / 68 | 47 / 47 | End-of-turn damage | BB 10922 · 6 combo Fire attack on all foes & additional attack at turn's end for 1 turn |
| 4 | 117 | 473 | 41 / 41 | 67 / 67 | 24 / 24 | Fill BB gauge | BB 20494 · 11 combo massive Water attack on single enemy & fills own BB gauge to max |
| 83 | 117 | 406 | 27 / 27 | 70 / 70 | 75 / 75 | Spark critical | BB 40755 · 16 combo Thunder, Light attack on all foes & probable Spark critical for 3 turns |
| 88 | 115 | 195 | 23 / 23 | 82 / 82 | 34 / 34 | Self spark damage boost | UBB 260576 · 20 combo massive Dark attack on all foes & massively boosts own Spark damage for 1 turn |
| 22 | 112 | 558 | 80 / 80 | 51 / 51 | 8 / 8 | Ignore defense | BB 10126 · 15 combo powerful Fire attack on all enemies & adds Def ignoring effect to attack for 2 turns |
| 62 | 112 | 271 | 31 / 31 | 38 / 38 | 64 / 65 | Elemental barrier | SBB 130415 · 17 combo powerful Earth attack on all foes, 50% damage reduction for 1 turn & activates Earth barrier |
| 26 | 109 | 639 | 64 / 64 | 59 / 59 | 74 / 74 | Extra normal hits | BB 50285 · 17 combo Light attack on all foes & raises normal hit amount for 3 turns |
| 51 | 106 | 391 | 66 / 66 | 59 / 59 | 14 / 14 | Add stat reductions to attacks | BB 10644 · 15 combo powerful Fire attack on all foes & 1 turn Atk reduction effect added to attack for 3 turns  |
| 39 | 105 | 532 | 56 / 56 | 38 / 38 | 63 / 63 | Elemental mitigation | BB 20634 · 8 combo powerful Water attack on all foes, adds Fire, Water elements to attack for 3 turns & slightly reduces Fire, Earth elemental damage for 2 turns |
| 40 | 104 | 489 | 61 / 61 | 39 / 39 | 39 / 39 | Add ailments to attacks | BB 10433 · 20 combo random powerful Fire attack on all foes & adds probable Injury, Paralysis effects to attack for 3 turns |
| 93 | 101 | 241 | 65 / 66 | 41 / 41 | 29 / 29 | Critical, elemental and spark damage resistance | BB 30956 · 8 combo powerful Earth attack on all foes, negates critical, elemental damage for 1 turn & slight Spark damage reduction for 1 turn |
| 56 | 89 | 173 | 50 / 50 | 10 / 10 | 59 / 59 | Chance to reraise | BB 840367 · 21 combo powerful Thunder attack on all foes, negates all status ailments for 3 turns & adds probable resistance against 1 KO attack |
| 13 | 85 | 597 | 64 / 64 | 41 / 41 | 15 / 15 | Random-target attack | BB 30122 · 10 combo Earth elemental random attack on all enemies |
| 84 | 76 | 218 | 40 / 40 | 26 / 26 | 34 / 34 | OD fill rate. Requires the party OD gauge and its fill sources. | UBB 240776 · 21 combo massive Thunder attack on all foes, enormously boosts Atk, Def for 3 turns & enormously boosts OD gauge fill rate |
| 10007 | 76 | 218 | 54 / 54 | 15 / 15 | 47 / 47 | Triggered evasion. Evasion roll timing and attack exclusions unresolved. | BB 860338 · 22 combo Dark attack on all foes, adds probable evasion for 1 turn effect to all allies & adds probable 1 turn Atk, Def reduction effect to attack for 3 turns |
| 66 | 70 | 173 | 28 / 28 | 21 / 22 | 56 / 57 | Revive | UBB 2860338 · 30 combo massive Dark attack on all foes, high probability of raising allies from KO & adds evasion for 2 turns effect to all allies |
| 92 | 62 | 81 | 60 / 60 | 3 / 3 | 3 / 3 | Increase own maximum HP | BB 21046 · 14 combo Water attack on all foes, boosts own max HP, considerably boosts own Atk, Def, Rec for 3 turns, enormously boosts own critical hit rate for 3 turns & considerably own boosts Spark damage for 3 turns |
| 64 | 61 | 190 | 5 / 5 | 58 / 58 | 0 / 0 | Consecutive burst attack | SBB 160835 · 16 combo powerful Dark attack on all foes (consecutive uses boost damage) & boosts BB gauge fill rate for 3 turns |
| 126 | 57 | 160 | 34 / 35 | 18 / 18 | 36 / 37 | End-of-turn damage resistance | BB 51276 · 12 combo Light attack on all foes, negates critical and elemental damage for 1 turn, Spark damage reduction for 1 turn & slight additional damage reduction for 1 turn |
| 70002 | 57 | 117 | 22 / 22 | 26 / 26 | 38 / 38 | Outside selected usage range. No verified handler. | SBB 1750166 · 23 combo powerful Light attack on all foes, considerably boosts Atk for 3 turns, enormously boosts critical hit rate for 3 turns, low probability of activating BB/SBB/UBB twice for 1 turn & fills own BB gauge to max |
| 132 | 57 | 89 | 14 / 14 | 43 / 43 | 14 / 14 | Critical and elemental damage vulnerability | BB 21036 · 29 combo Water attack on all foes, additional 6 combo random powerful Water attack, inflicts probable Spark vulnerability for 2 turns & inflicts probable slight critical and elemental damage vulnerability for 1 turn |
| 87 | 56 | 111 | 37 / 37 | 24 / 24 | 17 / 17 | Recover HP on spark | BB 40802 · 12 combo Thunder attack on all foes & Spark damage may slightly restore HP |
| 73 | 55 | 183 | 43 / 43 | 10 / 10 | 8 / 8 | Stat reduction resistance | BB 40744 · Thunder attack on all foes, removes all status ailments, negates them for 3 turns & negates Atk, Def, Rec reductions for 1 turn |
| 65 | 54 | 220 | 20 / 20 | 33 / 33 | 36 / 36 | Boost damage to ailed enemies | BB 60785 · 9 combo powerful Dark attack on all foes, probable Curse, Sick & boosts damage against status afflicted foes for 3 turns |
| 10015 | 54 | 64 | 7 / 7 | 50 / 50 | 0 / 0 | Outside selected usage range. No verified handler. | BB 820547 · 18 combo Water attack on all foes, adds Def ignoring effect to own attack for 3 turns, slightly boosts Spark damage of Water types for 3 turns & probable huge 1 turn Atk, Def reduction |
| 94 | 45 | 139 | 27 / 27 | 20 / 20 | 25 / 25 | Outside selected usage range. No verified handler. | BB 51112 · 6 combo Light attack on single foe & normal attacks hit all foes for 3 turns |
| 10001 | 43 | 104 | 13 / 13 | 32 / 32 | 0 / 0 | Outside selected usage range. No verified handler. | BB 8501261 · 8 combo Dark attack on single enemy |
| 27 | 40 | 969 | 14 / 14 | 28 / 28 | 16 / 16 | Chance of max-HP damage or regular attack | SBB 120495 · 20 combo powerful Water attack on all enemies (with probable additional 10% damage of foes' max HP) & reduces damage taken for 1 turn |
| 113 | 39 | 82 | 18 / 18 | 14 / 14 | 21 / 21 | Outside selected usage range. No verified handler. | BB 850297 · Enormously boosts BB gauge for 3 turns, enormously boosts BB gauge when guarding for 3 turns, considerably boosts OD gauge fill rate at turn's end for 3 turns & slightly boosts OD gauge |
| 14 | 38 | 219 | 23 / 23 | 26 / 26 | 7 / 7 | HP drain attack | BB 60283 · 6 combo powerful Dark attack on single enemy & partial HP drain |
| 76 | 38 | 75 | 30 / 30 | 8 / 8 | 15 / 15 | Outside selected usage range. No verified handler. | BB 820287 · 15 combo powerful Water attack on all foes, greatly boosts Water types' Atk, Def, Rec for 3 turns, enormously boosts Water types' critical hit rate for 3 turns, & greatly restores HP & adds probability to perform 1 extra action to self within the same turn |
| 53 | 37 | 160 | 21 / 21 | 19 / 19 | 13 / 13 | Counter with ailments | BB 10286 · 14 combo powerful Fire attack on all foes & probable random status ailment counter when attacked for 3 turns |
| 86 | 35 | 130 | 26 / 26 | 19 / 19 | 2 / 2 | Absorb HP on attack | BB 61072 · 4 combo Dark attack on single foe & attacks may slightly absorb HP for 3 turns |
| 10000 | 34 | 59 | 33 / 33 | 5 / 5 | 0 / 0 | Outside selected usage range. No verified handler. | BB 8310062 · 8 combo Fire elemental attack on all enemies, casts Taunt & massive boost to own Def for 1 turn |
| 10019 | 33 | 644 | 28 / 28 | 8 / 8 | 17 / 17 | Outside selected usage range. No verified handler. | BB 830827 · 12 combo Earth attack on all foes (damage relative to remaining HP), boosts Def relative to Atk for 3 turns, boosts Atk, Def, Rec for 3 turns, damage taken may restore HP for 3 turns & may purge HP Barrier from all foes (PVP mode only) |
| 10020 | 33 | 469 | 0 / 0 | 0 / 0 | 33 / 33 | Outside selected usage range. No verified handler. | UBB 2820437 · 20 combo massive Light attack on all foes, enormous damage reduction from all elemental types for 3 turns, damage taken enormously boosts BB gauge for 3 turns, enormously boosts all elemental damage for 3 turns, fully restores HP for 3 turns & enormously boosts OD gauge |
| 10016 | 33 | 39 | 6 / 6 | 28 / 28 | 0 / 0 | Outside selected usage range. No verified handler. | BB 820518 · 18 combo powerful Water attack on single foe, slightly boosts critical damage of Water types for 3 turns, normal attacks hit all foes for 3 turns & adds probable 1 turn Atk reduction effect to attack for 3 turns |
| 68 | 30 | 68 | 23 / 23 | 11 / 11 | 8 / 8 | Guard mitigation | BB 60017 · 13 combo powerful Dark attack on all foes, hugely boosts Def for 3 turns & boosts probable damage reduction when guarding for 3 turns |
| 69 | 22 | 30 | 20 / 20 | 4 / 4 | 0 / 0 | BB fill on guard | BB 840315 · 7 combo powerful Thunder attack on all foes, 50% damage reduction for 1 turn & guarding boosts BB gauge for 3 turns |
| 97 | 21 | 88 | 11 / 11 | 19 / 19 | 7 / 7 | Outside selected usage range. No verified handler. | BB 20986 · 11 combo Water and Light attack on all foes, 3 combo Water attack on Fire types, hugely boosts all elemental damage for 3 turns & considerably boosts BC efficacy for 3 turns |
| 10017 | 20 | 44 | 15 / 15 | 13 / 13 | 7 / 7 | Outside selected usage range. No verified handler. | BB 8501321 · 7 combo Water elemental attack to all enemies & casts minor shield on all allies for 2 turns |
| 130 | 20 | 41 | 17 / 17 | 4 / 4 | 4 / 4 | Outside selected usage range. No verified handler. | SBB 161167 · NA (Serial Code) |
| 61 | 20 | 30 | 0 / 0 | 0 / 0 | 20 / 20 | Outside selected usage range. No verified handler. | UBB 250786 · 70 combo massive Light attack on all foes (uses all allies' BB gauge), adds Light barrier & fills BB gauge to max |
| 10025 | 12 | 96 | 12 / 12 | 0 / 0 | 0 / 0 | Outside selected usage range. No verified handler. | BB 810657 · 12 combo powerful Fire attack on all foes, probable KO resistance negation for 2 turns (PvP modes only), hugely boosts Atk, Def, Rec and enormously boosts critical hit rate for 3 turns, probable huge 2 turn Atk, Def reduction & reduces foes' BB gauge |
| 34 | 11 | 567 | 11 / 11 | 0 / 0 | 0 / 0 | Reduce BB gauge | BB 810657 · 12 combo powerful Fire attack on all foes, probable KO resistance negation for 2 turns (PvP modes only), hugely boosts Atk, Def, Rec and enormously boosts critical hit rate for 3 turns, probable huge 2 turn Atk, Def reduction & reduces foes' BB gauge |
| 89 | 10 | 17 | 6 / 6 | 5 / 5 | 0 / 0 | Outside selected usage range. No verified handler. | BB 60097 · 30 combo powerful Dark attack on all foes, enormously boosts BB gauge, considerably boosts own Atk, Def, Rec for 3 turns, boosts own Spark damage for 3 turns & hugely boosts own Atk relative to max HP for 3 turns |
| 10021 | 8 | 142 | 8 / 8 | 0 / 0 | 0 / 0 | Outside selected usage range. No verified handler. | BB 810827 · 19 combo powerful Fire attack on all foes, adds low probability of resistance against 1 KO attack, damage taken may restore HP for 3 turns, 50% damage reduction for 3 turns & boosts damage reduction when guarding for 3 turns |
| 10018 | 8 | 92 | 8 / 8 | 0 / 0 | 0 / 0 | Outside selected usage range. No verified handler. | BB 810757 · 18 combo powerful Light attack on all foes, adds probable evasion to self for 3 turns, hugely boosts Atk, Def, Rec and enormously boosts critical hit rate for 3 turns, probable KO resistance negation for 2 turns (PvP modes only) & probability of purging Atk boost effects from all foes (PvP modes only) |
| 71 | 7 | 100 | 7 / 7 | 0 / 0 | 0 / 0 | Change incoming BB fill | BB 810557 · 15 combo powerful Fire attack on all foes, reduce foe's BB gauge fill rate for 3 turns, damage taken hugely boosts BB gauge for 3 turns, hugely restores HP for 3 turns & considerably boosts Atk, Def, Rec and enormously boosts critical hit rate of Fire types for 3 turns |
| 28 | 6 | 280 | 6 / 6 | 0 / 0 | 0 / 0 | Fixed damage attack | BB 30413 · Fixed damage Earth attack on all foes & 50% damage reduction for 1 turn |
| 16 | 6 | 107 | 0 / 0 | 0 / 0 | 6 / 6 | Single element mitigation | UBB 220326 · 22 combo massive Water attack on all foes, hugely boosts critical damage for 3 turns & massively reduces Fire elemental damage for 2 turns |
| 7 | 4 | 243 | 0 / 0 | 1 / 1 | 3 / 3 | Guaranteed reraise | SBB 140285 · Greatly recovers HP for all allies, boosts critical hit rate for 3 turns, and renders self able to withstand a KO |
| 10022 | 3 | 138 | 3 / 3 | 0 / 0 | 0 / 0 | Outside selected usage range. No verified handler. | BB 830188 · Powerful Earth attack on all foes, casts Taunt and hugely boosts own Def for 2 turns, greatly boosts Def relative to Atk for 3 turns, adds additional powerful attack at turn's end for 3 turns & reduces passive healing effectiveness for 1 turn (PvP modes only) |
| 10023 | 3 | 118 | 3 / 3 | 0 / 0 | 0 / 0 | Outside selected usage range. No verified handler. | BB 830188 · Powerful Earth attack on all foes, casts Taunt and hugely boosts own Def for 2 turns, greatly boosts Def relative to Atk for 3 turns, adds additional powerful attack at turn's end for 3 turns & reduces passive healing effectiveness for 1 turn (PvP modes only) |
| 75 | 2 | 6 | 2 / 2 | 0 / 0 | 0 / 0 | Outside selected usage range. No verified handler. | BB 20892 · 7 combo Water attack on all foes (BB Atk relative to number of Water types in party) & slightly boosts own Atk for 3 turns |
| 11000 | 2 | 5 | 2 / 2 | 2 / 2 | 1 / 1 | Outside selected usage range. No verified handler. | UBB 2810317 · 2 combo massive Fire attack on all foes (damage increases as HP decreases), greatly boosts critical damage and Atk relative to HP for 3 turns & massively boosts own max HP |
| 10 | 1 | 87 | 1 / 1 | 0 / 0 | 0 / 0 | Cure ailments | BB 8501431 · 22 combo powerful Earth attack to all enemies, negates all status ailments & adds chance of inflicting Paralysis and Poison |
| 33 | 0 | 851 | 0 / 0 | 0 / 0 | 0 / 0 | Remove buffs | Skill 1001000 · Attack on all enemies |
| 49 | 0 | 466 | 0 / 0 | 0 / 0 | 0 / 0 | Instant KO | Skill 2002528 · 10 combo powerful Earth attack on all enemies & boost to HC drop rate for 3 turns |
| 37 | 0 | 458 | 0 / 0 | 0 / 0 | 0 / 0 | Outside selected usage range. No verified handler. | Skill 2002549 · 13 combo powerful Thunder attack on all enemies & probable Weak effect |
| 32 | 0 | 189 | 0 / 0 | 0 / 0 | 0 / 0 | Change caster element | Skill 8471140 · 34 combo massive Water attack on all foes, fully restores HP for 5 turns, enormously boosts Def for 5 turns, fills BB gauge to max & probability of activating BB/SBB/UBB twice for 5 turns |
| 82 | 0 | 185 | 0 / 0 | 0 / 0 | 0 / 0 | Outside selected usage range. No verified handler. | Skill 8471003 · 34 combo massive Water attack on all foes, fully restores HP for 5 turns, enormously boosts Def for 5 turns, fills BB gauge to max & probability of activating BB/SBB/UBB twice for 5 turns |
| 36 | 0 | 177 | 0 / 0 | 0 / 0 | 0 / 0 | Outside selected usage range. No verified handler. | Skill 2001835 · 7 combo Dark elemental attack on all enemies |
| 48 | 0 | 166 | 0 / 0 | 0 / 0 | 0 / 0 | Current and maximum HP damage | Skill 2003323 · 15 combo massive Light attack on single enemy |
| 10002 | 0 | 122 | 0 / 0 | 0 / 0 | 0 / 0 | Outside selected usage range. No verified handler. | Skill 8401324 · 12 combo powerful Light attack on all foes, absorbs HP when attacking, damage taken may restore HP for 3 turns, probable slight HP absorption when attacking for 3 turns & activates Light barrier |
| 10005 | 0 | 110 | 0 / 0 | 0 / 0 | 0 / 0 | Outside selected usage range. No verified handler. | Skill 13380136 · params (100,1,0) |
| 57 | 0 | 101 | 0 / 0 | 0 / 0 | 0 / 0 | BC and HC drop resistance | Skill 8471034 · 34 combo massive Water attack on all foes, fully restores HP for 5 turns, enormously boosts Def for 5 turns, fills BB gauge to max & probability of activating BB/SBB/UBB twice for 5 turns |
| 10026 | 0 | 95 | 0 / 0 | 0 / 0 | 0 / 0 | Outside selected usage range. No verified handler. | Skill 13380412 · params (100,14,999,0) |
| 127 | 0 | 91 | 0 / 0 | 0 / 0 | 0 / 0 | Mark a target for monster AI | Skill 8471104 · 34 combo massive Water attack on all foes, fully restores HP for 5 turns, enormously boosts Def for 5 turns, fills BB gauge to max & probability of activating BB/SBB/UBB twice for 5 turns |
| 50 | 0 | 84 | 0 / 0 | 0 / 0 | 0 / 0 | Reflect damage | Skill 8401321 · 17 combo powerful Thunder attack on all foes, considerably raises normal hit count for 3 turns, damage taken considerably boosts BB gauge for 3 turns & boosts OD gauge |
| 11001 | 0 | 78 | 0 / 0 | 0 / 0 | 0 / 0 | Outside selected usage range. No verified handler. | Skill 3810338 · 40 combo grand dual attack on all foes (damage relative to remaining HP), boosts max HP, own max HP, BB Atk, Atk, Def, Rec, critical hit rate, critical damage, Spark damage, damage taken restores HP & activates own BB/SBB/UBB twice |
| 10004 | 0 | 72 | 0 / 0 | 0 / 0 | 0 / 0 | Outside selected usage range. No verified handler. | Skill 8471083 · 34 combo massive Water attack on all foes, fully restores HP for 5 turns, enormously boosts Def for 5 turns, fills BB gauge to max & probability of activating BB/SBB/UBB twice for 5 turns |
| 46 | 0 | 59 | 0 / 0 | 0 / 0 | 0 / 0 | Outside selected usage range. No verified handler. | Skill 8471138 · 34 combo massive Water attack on all foes, fully restores HP for 5 turns, enormously boosts Def for 5 turns, fills BB gauge to max & probability of activating BB/SBB/UBB twice for 5 turns |
| 96 | 0 | 55 | 0 / 0 | 0 / 0 | 0 / 0 | Outside selected usage range. No verified handler. | Skill 13380571 · params (100,1,0) |
| 10034 | 0 | 53 | 0 / 0 | 0 / 0 | 0 / 0 | Outside selected usage range. No verified handler. | Skill 88500561 · params (1,0,1,-10,1,-10,1,0,1,0,2,0) |
| 10009 | 0 | 51 | 0 / 0 | 0 / 0 | 0 / 0 | Outside selected usage range. No verified handler. | Skill 13380161 · params (25,1,1,0,99,99,0) |
| 11003 | 0 | 49 | 0 / 0 | 0 / 0 | 0 / 0 | Outside selected usage range. No verified handler. | Skill 3720237 · 70 combo grand dual attack on all foes (damage relative to remaining HP), boosts Atk, Def, Rec, Spark damage, all elemental damage, max HP, OD gauge, BB Atk  & activates BB/SBB/UBB twice |
| 95 | 0 | 40 | 0 / 0 | 0 / 0 | 0 / 0 | Outside selected usage range. No verified handler. | Skill 13380631 · params (0,0,0) |
| 123 | 0 | 37 | 0 / 0 | 0 / 0 | 0 / 0 | Outside selected usage range. No verified handler. | Skill 8471112 · 34 combo massive Water attack on all foes, fully restores HP for 5 turns, enormously boosts Def for 5 turns, fills BB gauge to max & probability of activating BB/SBB/UBB twice for 5 turns |
| 59 | 0 | 34 | 0 / 0 | 0 / 0 | 0 / 0 | Burst ATK reduction | Skill 8470200 · 状態異常なりデバフなり＋BB威力低下 |
| 10006 | 0 | 24 | 0 / 0 | 0 / 0 | 0 / 0 | Outside selected usage range. No verified handler. | Skill 13380246 · params (100,1,0) |
| 10027 | 0 | 20 | 0 / 0 | 0 / 0 | 0 / 0 | Outside selected usage range. No verified handler. | Skill 2558904 · A binding spell that shorts out a spirit's essence, disabling them entirely. Effective only on fire cores. |
| 119 | 0 | 15 | 0 / 0 | 0 / 0 | 0 / 0 | Outside selected usage range. No verified handler. | Skill 5001083 · params (0,50,100,3,0) |
| 11004 | 0 | 13 | 0 / 0 | 0 / 0 | 0 / 0 | Outside selected usage range. No verified handler. | Skill 3810357 · 46 combo grand dual attack on all foes (damage relative to remaining HP), boosts Atk, Def, damage against status afflicted foes, Atk, Def relative to Rec, 100% raises allies from KO, massive DoT on all foes, adds status ailment infliction to attack, 100% damage reduction, purges DOT effects & negates critical and elemental damage |
| 11002 | 0 | 10 | 0 / 0 | 0 / 0 | 0 / 0 | Outside selected usage range. No verified handler. | Skill 3760006 · 50 combo grand dual attack on all foes (damage relative to remaining HP), boosts Atk, Def, Rec, critical hit rate, spark damage, BB gauge to max, OD gauge, damage taken restores HP, 100% raises allies from KO, 80% KO resistance, purges LS, ES Lock and DoT & may purge Paralysis and Poison negation from all foes |
| 10029 | 0 | 9 | 0 / 0 | 0 / 0 | 0 / 0 | Outside selected usage range. No verified handler. | Skill 3810558 · 50 combo grand dual attack on all foes (damage relative to remaining HP), boosts Atk, Def, Rec, all elemental damage, BB gauge, OD gauge, Def relative to Atk, fully restores HP, damage taken boosts BB gauge & activates Water barrier |
| 10032 | 0 | 9 | 0 / 0 | 0 / 0 | 0 / 0 | Outside selected usage range. No verified handler. | Skill 3810518 · 48 combo grand dual attack on all foes (damage relative to remaining HP), boosts Def, critical rate, spark damage, own spark damage, Def relative to max HP, OD gauge, KO resistance, damage taken boosts BB gauge and 100% Fire, Thunder damage reduction |
| 42 | 0 | 8 | 0 / 0 | 0 / 0 | 0 / 0 | Outside selected usage range. No verified handler. | Skill 20002230 · params (100,100,50000000,100,0,0,0,0) |
| 10028 | 0 | 8 | 0 / 0 | 0 / 0 | 0 / 0 | Outside selected usage range. No verified handler. | Skill 3750317 · 50 combo grand dual attack on all foes (damage relative to remaining HP), boosts Atk, Def, Rec, critical hit rate, max HP, BB Atk, spark damage, all elemental damage, spark vulnerability infliction, BB gauge & 100% raises allies from KO |
| 10031 | 0 | 8 | 0 / 0 | 0 / 0 | 0 / 0 | Outside selected usage range. No verified handler. | Skill 1400003043 · params (100,2,2,2,5,0) |
| 131 | 0 | 7 | 0 / 0 | 0 / 0 | 0 / 0 | Outside selected usage range. No verified handler. | Skill 13380619 · params (25,999,0) |
| 10033 | 0 | 7 | 0 / 0 | 0 / 0 | 0 / 0 | Outside selected usage range. No verified handler. | Skill 3730287 · 42 combo grand dual attack on all foes (damage relative to remaining HP), boosts Atk, Def, Rec, BB Atk, max HP, all elemental damage, spark vulnerability infliction, BB gauge to max, OD gauge, damage taken restores HP, 80% KO resistance, purges LS, ES Lock and DoT & may purge Paralysis and Poison negation from all foes |
| 11005 | 0 | 5 | 0 / 0 | 0 / 0 | 0 / 0 | Outside selected usage range. No verified handler. | Skill 3820438 · 50 combo grand dual attack on all foes (damage relative to remaining HP), boosts max HP, spark damage, spark critical, spark vulnerability infliction, Atk, Def, Rec relative to max HP, 100% DoT reduction, fully restores HP & purges ES Lock |
| 63 | 0 | 4 | 0 / 0 | 0 / 0 | 0 / 0 | Outside selected usage range. No verified handler. | Skill 2004238 · params (12,100,70) |
| 12 | 0 | 3 | 0 / 0 | 0 / 0 | 0 / 0 | Outside selected usage range. No verified handler. | Skill 2200268 · params (100) |
| 10003 | 0 | 3 | 0 / 0 | 0 / 0 | 0 / 0 | Outside selected usage range. No verified handler. | Skill 85080042 · params (100,999,0) |
| 10024 | 0 | 2 | 0 / 0 | 0 / 0 | 0 / 0 | Outside selected usage range. No verified handler. | Skill 85200496 · params (50,100,100,1,1,1,1,1,1) |
| 60 | 0 | 1 | 0 / 0 | 0 / 0 | 0 / 0 | Outside selected usage range. No verified handler. | Skill 5000253 · params (1&2&3&4&5&6,150,50,0,0,0,0,0) |
| 91 | 0 | 1 | 0 / 0 | 0 / 0 | 0 / 0 | Outside selected usage range. No verified handler. | Skill 870142081 · params (0,0,30,3,0) |

## Passive IDs

| ID | Units | All skills | Leader | Extra | Support / reason | Sample |
|---|---|---|---|---|---|---|
| 1 | 1081 | 1429 | 981 / 1020 | 448 / 292 | Leader supported. Extra conditions unevaluated. | Extra 1500 · 30% boost to all parameters when Blaze Lance is equipped,or when Colt is in the same squad |
| 31 | 489 | 549 | 312 / 416 | 237 / 165 | Passive opcode. No leader/extra handler. | Extra 17600 · 50% boost to Spark damage |
| 2 | 408 | 519 | 355 / 376 | 164 / 60 | Leader supported. Extra conditions unevaluated. | Leader 100 · 25% boost to Atk Power of Fire Types |
| 25 | 257 | 305 | 191 / 186 | 114 / 94 | Passive opcode. No leader/extra handler. | Extra 10500 · Damage taken boosts BB gauge |
| 34 | 252 | 345 | 202 / 203 | 143 / 100 | Passive opcode. No leader/extra handler. | Extra 3300 · Boosts critical hit damage |
| 50 | 221 | 344 | 183 / 171 | 161 / 100 | Passive opcode. No leader/extra handler. | Extra 21900 · Boosts elemental damage |
| 66 | 194 | 231 | 0 / 0 | 231 / 194 | Passive opcode. No leader/extra handler. | Extra 10400 · Adds status ailment removal effect to BB/SBB |
| 62 | 179 | 232 | 179 / 168 | 53 / 20 | Passive opcode. No leader/extra handler. | Extra 6000 · Reduces damage taken from Earth, Thunder types |
| 9 | 172 | 203 | 117 / 130 | 86 / 49 | Passive opcode. No leader/extra handler. | Extra 1800 · Huge boost to BB gauge each turn |
| 48 | 166 | 169 | 111 / 122 | 58 / 51 | Passive opcode. No leader/extra handler. | Extra 22900 · Reduces BB gauge required for BB |
| 64 | 163 | 207 | 151 / 144 | 56 / 25 | Passive opcode. No leader/extra handler. | Extra 15600 · Considerably boosts BB Atk |
| 46 | 160 | 207 | 94 / 90 | 113 / 75 | Passive opcode. No leader/extra handler. | Extra 1700 · Boosts Atk, Def and Rec according to how low current remaining HP is |
| 4 | 154 | 202 | 96 / 106 | 106 / 66 | Passive opcode. No leader/extra handler. | Extra 1000 · Nullifies all status ailments |
| 47 | 153 | 183 | 126 / 127 | 57 / 35 | Passive opcode. No leader/extra handler. | Extra 10100 · Spark damage boosts BB gauge |
| 24 | 145 | 185 | 110 / 102 | 75 / 56 | Passive opcode. No leader/extra handler. | Leader 9350 · Probable slight HP recovery when attacked |
| 32 | 143 | 144 | 125 / 136 | 19 / 7 | Passive opcode. No leader/extra handler. | Leader 1800 · Small boost in the BB Gauge fill rate |
| 43 | 128 | 138 | 45 / 45 | 93 / 90 | Passive opcode. No leader/extra handler. | Extra 830527 · Adds chance of taking only 1 damage when attacked |
| 30 | 122 | 166 | 44 / 37 | 122 / 86 | Passive opcode. No leader/extra handler. | Extra 13300 · Hugely boosts Atk when BB gauge is full |
| 53 | 111 | 151 | 75 / 69 | 76 / 49 | Passive opcode. No leader/extra handler. | Extra 4100 · Negates enemies' element based damage |
| 19 | 111 | 149 | 115 / 105 | 34 / 11 | Passive opcode. No leader/extra handler. | Extra 2300 · Boosts BC and HC drop rate |
| 5 | 108 | 62 | 61 / 108 | 1 / 0 | Passive opcode. No leader/extra handler. | Leader 500 · 10% reduction in damage from Fire Types |
| 73 | 103 | 121 | 32 / 32 | 89 / 78 | Passive opcode. No leader/extra handler. | Extra 5900 · Negates Atk, Def, Rec reduction effects |
| 69 | 103 | 119 | 47 / 45 | 72 / 66 | Passive opcode. No leader/extra handler. | Extra 12400 · Probable resistance against up to 2 KO attacks |
| 33 | 102 | 135 | 75 / 77 | 60 / 32 | Passive opcode. No leader/extra handler. | Extra 810356 · Restores HP each turn |
| 78 | 91 | 100 | 67 / 63 | 33 / 30 | Passive opcode. No leader/extra handler. | Extra 16800 · Enormously boosts OD gauge fill rate for 2 turns when damage taken has exceeded a certain amount |
| 41 | 82 | 56 | 55 / 82 | 1 / 0 | Passive opcode. No leader/extra handler. | Leader 11200 · 15% boost to Rec & max HP when 6 elements are present |
| 37 | 81 | 137 | 55 / 50 | 82 / 52 | Passive opcode. No leader/extra handler. | Extra 21100 · Raises normal hit amount |
| 29 | 79 | 84 | 40 / 44 | 44 / 35 | Passive opcode. No leader/extra handler. | Leader 2800 · Very small chance of ignoring an opponent's Def when attacking |
| 14 | 67 | 78 | 55 / 53 | 23 / 17 | Passive opcode. No leader/extra handler. | Extra 18000 · Probable 20% damage reduction |
| 8 | 66 | 91 | 45 / 43 | 46 / 28 | Passive opcode. No leader/extra handler. | Leader 801014 · 20% boost to max HP, 30% boost to Rec & mitigates 5% of damage received |
| 20 | 63 | 78 | 41 / 53 | 37 / 11 | Passive opcode. No leader/extra handler. | Extra 23300 · Slightly boosts Atk, Def when BB gauge is over 50% & probable Injury effect |
| 70 | 62 | 86 | 56 / 56 | 30 / 6 | Passive opcode. No leader/extra handler. | Extra 8100 · Boosts OD gauge fill rate |
| 143 | 60 | 99 | 14 / 14 | 85 / 50 | Passive opcode. No leader/extra handler. | Extra 38400 · Boosts Atk, Def, Rec each turn for up to 3 turns & raises max Atk value from 99999 to 130000 |
| 92 | 60 | 68 | 25 / 26 | 43 / 35 | Passive opcode. No leader/extra handler. | Extra 11300 · Negates Def ignoring damage & damage taken slightly boosts BB gauge |
| 74 | 57 | 84 | 31 / 29 | 53 / 44 | Passive opcode. No leader/extra handler. | Extra 13500 · 50% boost to Spark damage & hugely boosts damage against status afflicted foes |
| 55 | 56 | 71 | 11 / 11 | 60 / 47 | Passive opcode. No leader/extra handler. | Extra 11600 · Resistance against 1 KO attack when HP is below 20% |
| 100 | 54 | 72 | 45 / 42 | 27 / 13 | Passive opcode. No leader/extra handler. | Extra 35100 · Adds Def ignoring effect for 2 turns to BB/SBB, Spark damage boosts BB gauge & adds probable Spark critical |
| 105 | 53 | 61 | 10 / 10 | 51 / 47 | Passive opcode. No leader/extra handler. | Extra 15200 · Adds Def ignoring effect for 2 turns effect to BB/SBB & boosts Atk each turn (boost increases until 5th turn) |
| 11 | 52 | 91 | 30 / 28 | 61 / 26 | Passive opcode. No leader/extra handler. | Extra 2700 · Huge boost to Atk when HP is full |
| 127 | 52 | 80 | 27 / 28 | 53 / 37 | Passive opcode. No leader/extra handler. | Extra 840557 · 5% additional damage reduction for all allies and considerably boosts Atk when BB gauge is over 50% |
| 21 | 51 | 52 | 27 / 27 | 25 / 24 | Passive opcode. No leader/extra handler. | Leader 2500 · 25% boost to Atk and Def for first 2 turns |
| 10 | 48 | 42 | 33 / 45 | 9 / 3 | Passive opcode. No leader/extra handler. | Leader 1100 · Boost in effectiveness of Heart Crystals |
| 17 | 46 | 54 | 27 / 29 | 27 / 17 | Passive opcode. No leader/extra handler. | Extra 17800 · Probable slight HP absorption |
| 101 | 45 | 51 | 39 / 39 | 12 / 6 | Passive opcode. No leader/extra handler. | Extra 18200 · 30% boost to Spark damage & Spark damage enormously boosts HP |
| 86 | 44 | 54 | 30 / 30 | 24 / 19 | Passive opcode. No leader/extra handler. | Extra 14600 · 50% boost to Spark damage & considerably boosts BB Atk when Spark damage has exceeded certain amount for next turn |
| 96 | 43 | 49 | 43 / 43 | 6 / 0 | Passive opcode. No leader/extra handler. | Leader 11100 · Probable normal attack on all foes |
| 26 | 41 | 44 | 21 / 21 | 23 / 22 | Passive opcode. No leader/extra handler. | Extra 1100 · Adds chance of repelling 15% of damage taken when attacked |
| 65 | 38 | 55 | 33 / 33 | 22 / 12 | Passive opcode. No leader/extra handler. | Extra 5700 · Critical damage boosts BB gauge |
| 80 | 37 | 42 | 37 / 34 | 5 / 4 | Passive opcode. No leader/extra handler. | Extra 6500 · Boosts BC, HC drop rate & boosts Spark damage when damage dealt has exceeded certain amount for next turn |
| 112 | 35 | 35 | 35 / 35 | 0 / 0 | Passive opcode. No leader/extra handler. | Leader 10161 · 80% boost to all parameters, hugely boosts BB/SBB activation rate, normal attacks may hit all foes & enormously boosts ABP and CBP gain |
| 49 | 33 | 39 | 22 / 17 | 17 / 16 | Passive opcode. No leader/extra handler. | Extra 12600 · Negates all status ailments & greatly reduces BB gauge required for BB |
| 58 | 30 | 38 | 27 / 27 | 11 / 3 | Passive opcode. No leader/extra handler. | Leader 9300 · Probable damage reduction when guarding & slightly boosts BB gauge when guarding |
| 77 | 28 | 32 | 15 / 15 | 17 / 14 | Passive opcode. No leader/extra handler. | Extra 820157 · 50% Spark damage reduction |
| 35 | 26 | 36 | 24 / 23 | 12 / 3 | Passive opcode. No leader/extra handler. | Extra 2500 · Huge boost to BB gauge when using normal attack |
| 114 | 25 | 27 | 7 / 7 | 20 / 20 | Passive opcode. No leader/extra handler. | Leader 4396 · 100% boost to Def, max HP & damage taken hugely boosts BB gauge and may considerably reduce foe's BB gauge fill rate for 1 turn |
| 103 | 23 | 24 | 13 / 13 | 11 / 10 | Passive opcode. No leader/extra handler. | Extra 19600 · Considerably boosts BB Atk when HP is over 50% |
| 104 | 23 | 24 | 5 / 5 | 19 / 18 | Passive opcode. No leader/extra handler. | Extra 15000 · 20% boost to Atk, Def, Rec, max HP when a Spark Type Sphere is equipped & 80% boost to Spark damage when HP is full |
| 81 | 21 | 22 | 15 / 15 | 7 / 6 | Passive opcode. No leader/extra handler. | Extra 9400 · Greatly boosts BB gauge when damage dealt has exceeded certain amount |
| 42 | 21 | 19 | 6 / 14 | 13 / 7 | Passive opcode. No leader/extra handler. | Leader 4500 · 25% boost to Atk power of male Units |
| 97 | 20 | 27 | 21 / 20 | 6 / 6 | Passive opcode. No leader/extra handler. | Leader 801096 · 12% boost to Exp received |
| 110 | 18 | 20 | 9 / 9 | 11 / 9 | Passive opcode. No leader/extra handler. | Leader 12401 · Probable 20% damage counter & probable slight reduction of foe's BB gauge |
| 111 | 16 | 43 | 10 / 10 | 33 / 7 | Passive opcode. No leader/extra handler. | Extra 810557 · 15% boost to all parameters of Fire types & greatly boosts BB/SBB activation rates for all allies |
| 128 | 16 | 21 | 2 / 2 | 19 / 15 | Passive opcode. No leader/extra handler. | Extra 840547 · 15% damage reduction from normal attacks when Damage Reducing Sphere is equipped & 25% damage reduction from Water, Thunder types |
| 89 | 16 | 17 | 14 / 14 | 3 / 2 | Passive opcode. No leader/extra handler. | Extra 13000 · Critical damage boosts Atk for 2 turns |
| 75 | 14 | 15 | 9 / 9 | 6 / 5 | Passive opcode. No leader/extra handler. | Extra 13200 · Raises normal hit amount & probable Spark vulnerability for 2 turns |
| 82 | 13 | 17 | 10 / 10 | 7 / 4 | Passive opcode. No leader/extra handler. | Extra 20600 · 30% boost to all parameters when Atk Boost type Sphere is equipped & boosts Atk for 2 turns when BC collected has exceeded a certain amount |
| 102 | 13 | 14 | 13 / 13 | 1 / 0 | Passive opcode. No leader/extra handler. | Leader 11600 · Adds Fire element to attack |
| 88 | 12 | 14 | 2 / 2 | 12 / 11 | Passive opcode. No leader/extra handler. | Extra 830647 · 15% damage reduction from Earth, Thunder types when Damage Reducing Sphere is equipped & greatly restores HP for 3 turns when guarding for all allies |
| 63 | 11 | 39 | 9 / 9 | 30 / 2 | Passive opcode. No leader/extra handler. | Leader 2511 · 120% boost to Atk, Def and 20% damage reduction for first 2 turns & adds probable Def ignoring effect to attack |
| 45 | 11 | 11 | 9 / 9 | 2 / 2 | Passive opcode. No leader/extra handler. | Leader 801206 · Negates critical hits from foes |
| 71 | 10 | 16 | 6 / 6 | 10 / 4 | Passive opcode. No leader/extra handler. | Extra 13100 · Enormously boosts OD gauge fill rate & probable random status ailment counter when attacked |
| 109 | 10 | 11 | 6 / 6 | 5 / 4 | Passive opcode. No leader/extra handler. | Extra 39200 · Considerably boosts BB Atk when HP is over 50% & probable considerable reduction of BB gauge fill rate for 2 turns |
| 61 | 9 | 10 | 7 / 7 | 3 / 2 | Passive opcode. No leader/extra handler. | Extra 7400 · Negates Def ignoring damage & boosts BB gauge when guarding |
| 106 | 7 | 10 | 0 / 0 | 10 / 7 | Passive opcode. No leader/extra handler. | Extra 29000 · 10% boost to all parameters for all allies & adds resistance to 1 KO attack after activating OD |
| 59 | 6 | 10 | 6 / 6 | 4 / 0 | Passive opcode. No leader/extra handler. | Leader 9111 · 30% boost to Def of all allies & boosts BB gauge when guarding |
| 84 | 6 | 10 | 5 / 5 | 5 / 1 | Passive opcode. No leader/extra handler. | Extra 830518 · Negates elemental damage, greatly boosts Spark damage for 2 turns when BC collected has exceeded certain amount & slight damage reduction for 2 turns when HC collected has exceeded certain amount |
| 11009 | 6 | 8 | 1 / 0 | 7 / 6 | Passive opcode. No leader/extra handler. | Extra 860687 · 10% Atk, Def each turn (4 times) and 10% Dark elemental damage for all allies & reduces Skip Turn and ES Lock effect duration by 3 turns |
| 10008 | 4 | 4 | 1 / 1 | 3 / 3 | Passive opcode. No leader/extra handler. | Extra 860738 · Raises Atk parameter limits to 180,000 when Yasakani Jewel is equipped, considerably boosts Atk when HP is below 90%, greatly boosts critical damage & 15% increase to damage received |
| 11006 | 4 | 4 | 0 / 0 | 4 / 4 | Passive opcode. No leader/extra handler. | Extra 810428 · 25% boost to all parameters of Fire types, negates all status ailments for all allies, considerably raises normal hit amount & 5% boost to Summoner Avatar EXP gained |
| 79 | 3 | 10 | 2 / 2 | 8 / 1 | Passive opcode. No leader/extra handler. | Leader 8708 · 15% damage reduction from Light, Dark types, 30% boost to max HP & enormously boosts BB gauge when damage taken has exceeded certain amount |
| 113 | 2 | 3 | 3 / 2 | 0 / 0 | Passive opcode. No leader/extra handler. | Leader 1953 · 80% boost to Atk, 40% boost to max HP, hugely boosts critical damage, hugely boosts Light, Dark elemental damage & enormously boosts BB Atk when HP is over 50% |
| 13 | 2 | 2 | 2 / 2 | 0 / 0 | Passive opcode. No leader/extra handler. | Leader 5100 · Chance of BB gauge greatly filling after defeating an enemy |
| 90 | 2 | 2 | 0 / 0 | 2 / 2 | Passive opcode. No leader/extra handler. | Extra 810627 · 10% boost to all parameters for all allies, adds probable Spark critical & critical damage may inflict random status ailments |
| 85 | 1 | 1 | 1 / 1 | 0 / 0 | Passive opcode. No leader/extra handler. | Leader 12518 · 40% boost to Def, Rec, max HP, negates all status ailments, restores HP each turn & HC collected boosts BB gauge once |
| 3 | 0 | 52 | 41 / 0 | 11 / 0 | Passive opcode. No leader/extra handler. | Extra 1001700 · 20% boost to Atk, Def, Rec, max HP of Lord types |
| 72 | 0 | 10 | 0 / 0 | 10 / 0 | Passive opcode. No leader/extra handler. | Extra 500200 · Anima Omni+0: Fills BB gauge [3 BC] each turn |
| 40 | 0 | 3 | 1 / 0 | 2 / 0 | Passive opcode. No leader/extra handler. | Extra 8850002 · 40% boost to max HP, boosts Atk and Def relative to Rec, enormously boosts BB gauge each turn, activates at turn's end effects during turn's start instead & adds greatly restores HP effect to BB/SBB |
| 11004 | 0 | 3 | 3 / 0 | 0 / 0 | Passive opcode. No leader/extra handler. | Leader 8100100 · params (X,10,0,0,0,0,0) |
| 11005 | 0 | 3 | 3 / 0 | 0 / 0 | Passive opcode. No leader/extra handler. | Leader 8100100 · params (X,0.2) |
| 6 | 0 | 2 | 1 / 0 | 1 / 0 | Passive opcode. No leader/extra handler. | Leader 8 · リーダースキル１説明 |
| 36 | 0 | 2 | 1 / 0 | 1 / 0 | Passive opcode. No leader/extra handler. | Leader 12 · リーダースキル１説明 |
| 38 | 0 | 2 | 1 / 0 | 1 / 0 | Passive opcode. No leader/extra handler. | Leader 14 · リーダースキル１説明 |
| 39 | 0 | 2 | 1 / 0 | 1 / 0 | Passive opcode. No leader/extra handler. | Leader 15 · リーダースキル１説明 |
| 44 | 0 | 2 | 1 / 0 | 1 / 0 | Passive opcode. No leader/extra handler. | Leader 18 · リーダースキル１説明 |
| 93 | 0 | 2 | 0 / 0 | 2 / 0 | Passive opcode. No leader/extra handler. | Extra 8850000 · 120% boost to Atk and 80% boost to Def, Rec, max HP to all Fire, Light type allies, adds powerful attack on all foes (30% active pierce) to BB/SBB for all allies, adds Fire element to attack & raises Atk parameter limits to 200000 |
