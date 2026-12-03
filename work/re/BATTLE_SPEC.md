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

## 2. Brave Burst procs — `BattleUnit::procCommand` @0x1106db8 (jump table 0x2324864, 29 cases)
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
- Other procs: not implemented, logged in `SKIPPED_PROCS`.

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
- Guard: halves incoming damage (assumed; `Guard.sam` effect in `setDamage`, factor not traced).

## Open questions
- Spark window size; exact zel/karma slice; HoT formula and stacking; BB fill when taking damage (passives); guard factor;
  enemy crits (same `getTotalCriticalPer`, so assumed yes); other AI search terms and skills.
