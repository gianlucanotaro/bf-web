# Battle rules, reversed from the original client (libgame.so v2.19.6, symbols intact)

Tool: `scripts/re/fn.py` (annotated arm64 disassembly; PLT calls resolved). Addresses are virtual
addresses in `lib/arm64-v8a/libgame.so` of the BF Revive APK. "Confirmed" = read from the code;
"Assumed" = not fully traced, marked in the engine as well.

## 1. Normal and BB damage — `BattleUnit::calcAttack(BattleUnit*, BattleUnit*, int elem, bool crit, bool noRandom)` @0x111932c
Key instructions (confirmed):
- `getTotalAtk(1,1,1)` → ATK, `getTotalDef(1,1,1)` → DEF; `smulh x,0x5555…56` = **DEF/3** (0x11195e4–0x111965c).
- Element factor `s12` from the attack element vs target element (jump tables 0x1119794…0x11197f8):
  **weak ×1.5, resisted ×0.5, else ×1**, Light↔Dark mutual ×1.5 (same as `getElementRevise` @0x111bf24).
  Wheel: fire>earth>thunder>water>fire. (+ "strong element damage up" buffs/passives, 0x1119920–0x1119abc.)
- Variance `s11 = getBattleRandomForFloat(0.9, 1.0)` (0x1119ae0–0x1119b00; 0.9 fixed when noRandom).
- **Critical** (flag from caller): `s11 = rand(1.5, 1.6)` (0x1119bb0: 1.5 / 0x3fcccccd=1.6) minus crit-damage resist,
  + crit-damage-up buffs; floor 0.9, cap ×7 (0x1119cf4). A crit replaces the variance.
- Flat part: `R = getBattleRandom(25, 32)` (0x1119cfc), `ATK / R`.
- **damage = max(0, (ATK − DEF/3) × element × (variance | crit) + ATK / rand(25..32))** (0x1119d14–0x1119d34),
  then `× (1 + (BB damage% + damage-up buffs − damage-reduction)/100)` (0x1119d38–0x1119ef8), min 1 (0x111a03c).

Total ATK — `getTotalAtk(bool,bool,bool)` @0x111eaf0 (confirmed):
`(base ATK + BB flat ATK add) × (1 + (BB ATK% + buff ATK% + passive/leader ATK% + …)/100)`.

Crit chance — `getTotalCriticalPer(BattleUnit*)` @0x1101678: **10%** base (0x11016cc) + BB crit% + buffs + passives, cap 100%.
The roll happens in `procCommand` (0x1107394 `judgeBattlePercent`) and is passed into calcAttack.

## 2. Brave Burst procs — `BattleUnit::procCommand` @0x1106db8 (first jump table 0x2324864, IDs 1–29)
- **Proc 1 (attack)** @0x110731c, params (from SkillLevelMst level_info `lv:cost:params`):
  `[0] ATK% (setReviseAtkPer), [1] flat ATK (setReviseAtkAdd), [2] crit% (setReviseCritical),
  [3] BC drop% (setReviseBattleCrystal), [4] HC drop% (setReviseHeartCrystal), [5] damage% (setReviseDamagePer)`.
  So a BB is a normal-formula attack with +ATK% added to the ATK multiplier, over the skill's damage_frame hits,
  on all enemies when `target_area` = 2.
- **Proc 2 (heal)** @0x11073f4 → `GameUtils::getHealHp` @0x11a095c (confirmed):
  `heal = rand(p0..p1) + floor(REC × (1 + p2/100) × (1 + p3/100) / 10)`; REC = `getTotalHeal`.
- **Proc 3 (heal over time)** @0x110774c: reads ints p3, p4 and sets buff 8 (`BattleUnitBuffList::set(8, …)`).
  Engine assumes `p0..p1` range, `p2` REC%, `p3` turns, healed at the start of each player turn (formula as proc 2; assumed).
- **Proc 5 (stat buff)** @0x1107e74: `[0] element (0 = all)`, then four `setStatusChangeBuff` with
  `[1] ATK%, [2] DEF%, [3] REC%, [4] crit%`, `[5] turns` (confirmed indices; buff stacking: assumed "highest wins").

The active registry in `webapp/src/battle/procs` maps a numeric ID to a name, ordered parameter specs (including defaults), and an `apply(ctx)` handler. A slot inherits the burst hits and area when its own metadata is absent. Master data uses parallel `@` groups for parameters, targets and frames. Setup disables the whole burst with a warning for an unknown opcode or an unsupported parameter variant. Leader passives have a separate ID space. The quest party builder equips BB.

| IDs | Quest rule |
|---|---|
| 14, 29, 30, 47 | Drain a rolled percentage of total action damage, or augment the set of attack elements. Each target uses the strongest matchup. HP scaling interpolates between two ATK% endpoints using integer current or missing HP% relative to base max HP (0x110df1c–0x110df64). |
| 4, 19, 20, 31, 52, 67, 69 | Flat fill is in gauge points (100 per BC). Percent fill uses burst capacity. Proc 31 excludes the caster. Fill can occur on cast, turn change, incoming attack, spark or guard. Efficacy scales collected BC. |
| 6, 8, 66, 85–87 | Proc 6 adds BC/HC drop chances. Item-roll variants disable the burst. Max HP retains the highest flat and percentage increases independently. Revive rolls on KO targets. Incoming-damage heals and HP drain scale with action damage. Spark healing is a flat range. |
| 9, 24, 45, 51, 73, 78 | Stat reductions can target an element or accompany an attack. Conversions add a percentage of a source stat computed without conversions (0x1148f8c). Self boosts and leader bonuses add to party buffs. Proc 45 adds the appropriate tier’s ATK% to burst attacks. |
| 10, 11, 17, 38, 40, 65 | Infliction chance is scaled by resistance. Standard ailments last three turns. Poison ticks for 10% max HP, weak/sick/injury subtract 50 percentage points from DEF/REC/ATK, curse blocks gauge gain and burst use, and paralysis prevents acting. Proc 10 code 7 cures all ailments. Proc 38 codes 7–9 cure individual stat reductions and 10 clears all three. Proc 65 adds ATK% against an ailed target before defense. |
| 16, 18, 22, 39, 54, 55, 68, 93 | General or element-specific mitigation reduces incoming damage. Defense ignore rolls before the DEF term. Critical and elemental weakness boosts add to their multipliers. Proc 93 scales base and buff components separately for critical, elemental and spark damage. |
| 23, 58, 83, 88 | Party boost, self boost, target vulnerability and successful spark criticals add their percentage bonuses to the spark multiplier. Unsupported secondary spark fields disable the burst. |

The engine decrements new timed effects at the next turn boundary after resolving ticks. A new grant replaces the same effect key. Proc 5 retains its legacy strongest-value and per-stat timer rules. The poison tick in this simulation leaves at least 1 HP. Exact stacking across different skill sources and client event ordering remain unverified.

Evidence includes `procCommand`, `BattleUnit::exitAction` (0x1100c40), `getTurnDecHp` (0x1142d3c), client `sgtext` descriptions, and the decoded master rows. The server’s `gen_battle_simulator.py` authors training enemies and AI. Combat resolution is client-side. Per-proc formula checks and ranked examples are in [the unit tests](../../webapp/tests/procs.test.ts) and [the coverage report](PROC_COVERAGE.md). Field positions were also cross-checked against [BFMT’s decoder](https://github.com/BluuArc/bfmt-utilities/blob/master/src/buffs/parsers/proc-effect-mapping.ts).


## 3. BB gauge, Brave Crystals (BC) and Heart Crystals (HC) — `DamageData::update` @0x103b000 (per hit)
- Checks per hit: attacker's `drop_check_count` (normal attack) or the skill's `drop_check_cnt` (BB) (0x103c95c–0x103c9a8).
- **BC chance per check: 35%** (`getDropBattleCrystalPer` @0x111f35c, 0x420c0000) + BB BC% + buffs; **doubled on a spark** (0x103c9f0).
- Each BC orb goes to a **random alive party unit** (`BattleItemCrystal::getTargetUnit` @0x1044588 → `getActiveUnitForRandom`)
  and adds **100 gauge points** × (1 + gauge-up%) (`BattleUnit::addBattleCrystal` @0x1134fa0, 0x4059000000000000 = 100.0).
- **BB cost**: SkillLevelMst `level_info` "lv:**cost**:params" — cost is in gauge points (1500 = 15 BC) (`getSkillCost` @0x1121f74; units confirmed by addBattleCrystal).
- **HC**: 1 check per hit, **10%** (`getDropHeartCrystalPer` @0x111f58c) + BB HC%, doubled on a spark.
  Heals one unit chosen by `BattleParty::getHeartCrystalTarget` @0x10b85ec (random among units below max HP, else random)
  for **REC / rand(3.0, 4.2)**, min 1 (`getHeartCrystalRecover` @0x111fd1c).
- Drops only come from hits on enemies in quests (`MissionBattleManager::isDropBattleCrystal/isDropHeartCrystal`).

## 4. Zel / Karma — `DamageData::update` 0x103cd60–0x103cfa0
- Per hit, chance **10%** (`getDropZelPer` @0x111fa74 base 10.0, ×2 on spark), while the monster still has drops
  (`zel_drop_count` / `getZelDropRest`); each drop is a slice of `max_zel_drop` (exact split via `getZelDropValue` not fully traced — engine: `max_zel_drop / zel_drop_count`). Karma: same scheme (`getDropKarmaPer` @0x111fbcc), assumed 10%.

## 5. Spark — `DamageData::update` 0x103b9c8–0x103bad8, `DamageList::setSparkEffect`
- A spark gives the hit **×1.5** (base 0.5 bonus, 0x103bacc) + spark-damage buffs; and doubles BC/HC/zel/karma chances.
- The spark window (frames between two units' hits on one target) was not traced; engine assumes **±4 frames**.

## 6. Leader skill — LeaderSkillMst `process_id`/`process_param` (data; descriptions match)
- Passive 1: `atk%, def%, rec%, crit%, hp%` for the whole party.
- Passive 2: `elem1, elem2, atk%, def%, rec%, crit%, hp%` for units of those elements
  (e.g. id 100 "25% boost to Atk Power of Fire Types" = `1,0,25,0,0,0,0`).
- Applied as additive % in total ATK/DEF/REC (`BattleUnitPassive::getAtkUpPer` in getTotalAtk) and max HP.

## 7. Turn flow (MissionBattleManager / BattleUnit::initTurn/exitTurn)
- Player phase: each living unit acts once, **immediately when tapped** (attack, BB/SBB when the gauge is full, or guard).
- Enemy phase starts after every living unit has acted (or the player ends the turn).
- Each enemy acts `rand(min_act_count, max_act_count)` times (MonsterMst), AI "attack random" = random living target
  (`BattleUnit::searchAiTarget` handles other search terms — not implemented).
- When all enemies of a wave die, the next wave starts with a new player phase; the last wave cleared = win.
- Guard uses 50% of incoming damage before extra guard mitigation. `BattleUnit::setDamage` at 0x1103fa8–0x1103fd8 subtracts the guard bonus from 50 and floors the remaining percentage at zero.

## Open questions
- Spark window size; exact zel/karma slice; HoT formula and stacking; BB fill when taking damage (passives);
  enemy crits (same `getTotalCriticalPer`, so assumed yes); other AI search terms and skills.

## Enemy AI and monster skills (#31; `webapp/src/battle/ai.ts`, `setup.ts` attachEnemyBehaviour)
- Source of truth: the server repo's `scripts/ai_model.py` + `packet-generator/assets/archive/ai.kdl`, built from the disassembled client (`BattleUnit::setAiTargetList`, `checkAiActionTerm`, `searchAiTarget`, `MonsterUnit::initTurnChild`). Table: `deploy/archive/ai.json` (470 records, all 56,617 archived monsters reference one) compacted into `webapp/public/ai.json` by `scripts/gen_ai_table.py`.
- Turn: action budget = `act_min` plus one roll per extra action up to `act_max` at `act_rate`%. Rows are tried in wire order; the first whose self / party conditions all pass AND whose percent roll succeeds runs; none passing = plain attack. Conditions modelled: skill, act, actbetween, hp_pr_under/over, limited_act, turn_limited_act, flg_on/off (flags with immediate and deferred ops), turn_act, and the party terms bb_use / sbb_use / ubb_use / skill_use against the last action of any player unit. Unmodelled terms never pass. `turn_end` stops the turn; rows whose `counts_as_action` is false are free extra actions.
- Targets: `act_target` 1 own side, 2 opposing; `search_term` random / hp_min / hp_max / atk_max / atk_min / def_max / def_min / weakness / bb_50pr_over / bb_100pr / bad_status / hp_xxpr_under|over (filters fall back to random when nothing matches; "weakness" = units the monster's element beats; this reading of the filter terms is an assumption).
- Skills: `monster_skill_id` = `skillId[:showName]@...` joining to the ordinary skill table (monster-only rows come in `MissionStart.battle_skills`); the slot number in a `skill` condition is the 1-based index; skills run through the same proc registry as player bursts with the sides swapped and no gauge cost, at skill level 1 (the client never sets another level). A slot that cannot be built stays inert.
- Not done: AI `script` rows, mission-script boss mechanics, `skill` percent bonus from passive 111, the enemy skill cut-in / name banner, `guard` expiry for monsters.

## Golden and fuzz tests (#32; `webapp/tests/golden.test.ts`, `webapp/tests/golden/battles.json`)
- **Golden**: five archived missions (1, 10, 21, 22, 23) are auto-played with a fixed party and fixed seeds; the summary (turns, win, hits, bursts, damage, sparks, event count) must equal `tests/golden/battles.json`. These are regression snapshots of OUR engine, not recordings of the original game: a deliberate rule change shows up as a diff and is approved with `npm run golden:update`. No recorded battles of the original client exist in this repository (`forge-clears.jsonl` holds only per-clear summaries); real golden numbers would have to be captured from the original game.
- **Fuzz**: all 3,386 archived missions (real enemy stats, real AI rows) are replayed with an overpowered party; every mission must end within 120 turns without NaN, and nearly all must be won. Result at the time of writing: 3,326 missions with monsters, all ended and all won. Data quirk found: archived mission 8381000 has a monster with `act_min 3 > act_max 2`, which `buildWaves` rejects with a BattleSetupError (the real client's handling is unknown).
