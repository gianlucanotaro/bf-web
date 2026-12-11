// Quest-engine tests. Addresses are for libgame.so v2.19.6 (BATTLE_SPEC.md).
// Positional fields are cross-checked with SkillLevelMst and the matching
// entries in BFMT src/buffs/parsers/proc-effect-mapping.ts (linked in the spec).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Battle, rng, type BattleEvent, type BurstDef, type Fighter } from '../src/battle/engine.ts';
import { PROC_REGISTRY } from '../src/battle/procs/index.ts';
import { makeBurst } from '../src/battle/setup.ts';
import { MonsterAi, searchTarget } from '../src/battle/ai.ts';

type Slot = BurstDef['procs'][number];
const slot = (id: number, ...params: number[]): Slot => ({ id, params });
const oneHit = [{ frame: 0, pct: 100 }];
function fighter(key: string, overrides: Partial<Fighter> = {}): Fighter {
  return { key, name: key, unitId: 1, side: 'player', element: 1, hp: 10000, maxHp: 10000,
    atk: 400, def: 90, rec: 200, bc: 0, hits: oneHit, dropChecks: 0,
    buffs: { atk: 0, def: 0, rec: 0, turns: 0 }, ...overrides };
}
function fixture(slots: Slot[], overrides: Partial<Fighter> = {}, allyOverrides: Partial<Fighter> = {}) {
  const burst = { id: 77, name: 'Test', hits: oneHit, procs: slots, cost: 20, targetAll: true, element: 1 };
  const caster = fighter('p', { bc: 20, burst, ...overrides });
  const ally = fighter('q', { burst: { ...burst, procs: [] }, ...allyOverrides });
  const foe = fighter('e', { side: 'enemy', minAct: 0, maxAct: 0 });
  const battle = new Battle([caster, ally], [[foe]], 42);
  return { caster, ally, foe, battle, cast: () => battle.act('p', 'burst', 'e') };
}
function hit(ev: BattleEvent[]) {
  const h = ev.find(e => e.t === 'hit');
  assert.ok(h?.t === 'hit');
  return h;
}
const covered = new Set<number>();
function check(ids: number[], title: string, run: () => void) {
  ids.forEach(id => covered.add(id));
  test(`procs ${ids.join(', ')} — ${title}`, run);
}

// ProcCommand 0x110731c, calcAttack 0x111932c. (base+flat)*(1+ATK%),
// crit variance replaces normal variance, then damage%, then the hit split.
check([1], 'attack modifiers, frames and per-hit crystal checks', () => {
  const attack = { ...slot(1, 50, 20, 100, 100, 100, 25), hits: [{ frame: 4, pct: 20 }, { frame: 12, pct: 80 }] };
  const { cast, battle } = fixture([attack], { dropChecks: 1 });
  const rolls = rng(42);
  rolls(); // crit check
  const variance = 1.5 + 0.1 * rolls();
  const atk = 630;
  const total = Math.floor(((atk - 30) * variance + atk / (25 + Math.floor(8 * rolls()))) * 1.25);
  const hits = cast().filter(e => e.t === 'hit');
  assert.deepEqual(hits.map(h => [h.frame, h.dmg, h.crit]), [[4, Math.floor(total * .2), true], [12, Math.floor(total * .8), true]]);
  assert.equal(battle.result.bcCollected, 2);
  assert.equal(battle.result.hcCollected, 2);
});

// ProcCommand 0x11073f4 / GameUtils::getHealHp. Floor REC*(1+p2/100)*(1+p3/100)/10.
check([2], 'instant heal uses caster REC, clamps HP, excludes KO allies', () => {
  const { caster, ally, cast } = fixture([slot(2, 5, 5, 50, 100)], { hp: 9999 }, { hp: 0 });
  assert.deepEqual(cast().filter(e => e.t === 'heal'), [{ t: 'heal', target: 'p', amount: 65 }]);
  assert.equal(caster.hp, 10000);
  assert.equal(ally.hp, 0);
});

// ProcCommand 0x110774c, buff 8. Legacy §2 HoT ticks per turn with target REC.
check([3], 'gradual heal uses the recipient and stops after its duration', () => {
  const { ally, battle, cast } = fixture([slot(3, 12, 12, 50, 2)], {}, { hp: 100, rec: 100 });
  cast();
  for (const hp of [127, 154, 154]) { battle.endPlayerPhase(); assert.equal(ally.hp, hp); }
});

// ProcCommand 0x11079cc and 0x110a928. Gauge points/100 + cost*pct/100.
// Proc 31 skips the caster; 4 allows self-targeting.
check([4, 31], 'fill uses fractional BC and excludes the caster only for 31', () => {
  const { caster, ally, cast } = fixture([{ ...slot(4, 150, 10), targetType: 3 }, slot(31, 250, 20)]);
  cast();
  assert.equal(caster.bc, 3.5);
  assert.equal(ally.bc, 6.5);
});

// ProcCommand 0x1107e74 and 0x1112940. Element-filtered party buffs and the
// separate self buff slots add to base stat percentages. Proc 5 keeps the higher buff.
check([5, 78], 'element gating, independent self boost, and expiry', () => {
  const { caster, ally, battle, cast } = fixture([slot(5, 1, 50, 30, 20, 10, 1), slot(5, 1, 25),
    { ...slot(78, 10, 20, 30, 40, 1), targetType: 3 }], {}, { element: 2 });
  cast();
  assert.deepEqual([battle.totalAtk(caster), battle.totalDef(caster), battle.totalRec(caster), battle.critChance(caster)], [640, 135, 300, 60]);
  assert.equal(battle.totalAtk(ally), 400);
  battle.endPlayerPhase();
  assert.equal(battle.totalAtk(caster), 600);
  battle.endPlayerPhase();
  assert.equal(battle.totalAtk(caster), 400);
});

// ProcCommand 0x1108000 (buffs 10,9), DamageData::update 0x103c9e8;
// BattleUnit::addBattleCrystal §3. Rates add to 35/10; each BC gives 1*(1+efficacy/100).
check([6, 52], 'guaranteed drops and BC efficacy use distinct rolls and units', () => {
  const { cast, ally, caster, battle } = fixture([slot(6, 65, 90, 0, 1), slot(52, 50, 1)], {}, { dropChecks: 1 });
  cast();
  battle.act(ally.key);
  assert.deepEqual([battle.result.bcCollected, battle.result.hcCollected, ally.bc + caster.bc], [1, 1, 1.5]);
  battle.endPlayerPhase();
  assert.equal(ally.effects?.bcEfficacy, undefined);
});

// ProcCommand 0x1107a88, getTotalMaxHp 0x111e83c. Independent maxima of flat
// and percent boosts; no cumulative increase on a repeat cast.
check([8], 'max HP uses the strongest flat and percent values separately', () => {
  const { ally, cast } = fixture([slot(8, 200, 10), slot(8, 50, 15), slot(8, 50, 15)]);
  cast();
  assert.equal(ally.maxHp, 11700);
  assert.equal(ally.hp, 10000);
});

// ProcCommand 0x1107bf4 and BFMT 9, 51, 73. Two stat/value/chance triples;
// on-attack reductions have independent grant and debuff durations. Resistance
// scales the landing chance by 1 - resist/100.
check([9, 51, 73], 'direct and on-attack stat reductions honor filters, resistance and expiry', () => {
  const { ally, foe, cast, battle } = fixture([
    slot(9, 2, 1, -80, 100, 0, 0, 0, 2), slot(9, 1, 2, -50, 100, 0, 0, 0, 1),
    { ...slot(73, 100, 0, 0, 2), targetType: 2 },
    slot(51, -50, 0, -25, 100, 0, 100, 1, 3),
  ]);
  cast();
  assert.equal(battle.totalDef(foe), 45);
  battle.act(ally.key);
  assert.equal(battle.totalAtk(foe), 400);
  assert.equal(battle.totalRec(foe), 150);
  battle.endPlayerPhase();
  assert.equal(battle.totalDef(foe), 90);
  assert.equal(battle.totalRec(foe), 200);
  assert.equal(ally.effects?.attackDownrec?.turns, 2);
});

// ProcCommand 0x1108108 (four id/chance pairs, duration 3), 0x1108674
// (six resists), 0x1107df0/0x110ae74 (selected cures). getTurnDecHp
// 0x1142d3c = 10% max HP; getTotalAtk/Def/Heal subtract 50 percentage points.
// text_local.csv DESC_BADSTATE_CURSE/PARA specify gauge suppression and immobility.
check([10, 11, 17, 38, 40], 'ailments affect actions, stats and HP; cures and resists are selective', () => {
  const { ally, foe, cast, battle } = fixture([
    slot(11, 1, 100, 2, 100, 3, 100, 4, 100), slot(11, 5, 100, 6, 100),
    { ...slot(17, 100, 0, 0, 0, 0, 0, 2), targetType: 2 },
    { ...slot(10, 1, 2), targetType: 2 }, slot(40, 1, 100, 3, 100, 0, 0, 0, 0, 2),
    { ...slot(11, 5, 100), targetType: 1 }, slot(4, 2000, 0),
  ]);
  foe.minAct = 1; foe.maxAct = 1;
  assert.equal(cast().filter(e => e.t === 'ailment').length, 8);
  assert.equal(foe.ailments?.[2], undefined);
  assert.equal(battle.totalDef(foe), 90);
  assert.equal(battle.totalRec(foe), 100);
  assert.equal(battle.totalAtk(foe), 200);
  battle.act(ally.key); // on-attack poison resisted
  assert.equal(foe.ailments?.[1], undefined);
  assert.equal(ally.bc, 0);
  assert.ok(!battle.endPlayerPhase().some(e => e.t === 'hit'));
  const second = fixture([slot(11, 1, 100), slot(9, 0, 1, -25, 100, 0, 0, 0, 2),
    { ...slot(38, 7), targetType: 2 }]);
  second.cast();
  assert.equal(second.battle.totalAtk(second.foe), 400);
  assert.deepEqual(second.battle.endPlayerPhase().filter(e => e.t === 'poison'), [{ t: 'poison', target: 'e', amount: 1000 }]);
});

// procCommand 0x1107e64 and 0x110aec4: 10's code 7 clears all
// six ailments. 38's code 10 clears all three stat reductions only.
test('cleanse sentinel IDs belong to the individual proc', () => {
  const { ally, cast } = fixture([slot(38, 10), slot(10, 7)]);
  ally.ailments = { 1: 2, 4: 2, 5: 2 };
  ally.effects = { downatk: { value: -30, turns: 1 }, downrec: { value: -50, turns: 2 }, selfatk: { value: 20, turns: 2 } };
  cast();
  assert.deepEqual(ally.ailments, {});
  assert.deepEqual(Object.keys(ally.effects), ['selfatk']);
});

// ProcCommand 0x1108374, BFMT 86; drain = floor(action damage * rolled percent / 100).
for (const [id, slots] of [[14, [slot(14, 0, 0, 0, 0, -100, 0, 25, 25)]],
  [86, [slot(86, 25, 25, 100, 1), slot(1, 0, 0, 0, 0, -100)]]] as const) {
  check([id], 'drains the configured share of damage dealt', () => {
    const { caster, cast } = fixture([...slots], { hp: 1000 });
    const damage = hit(cast()).dmg;
    assert.equal(caster.hp, 1000 + Math.floor(damage * .25));
  });
}

// ProcCommand 0x110861c/0x11087f4 and BFMT 39. Element reductions apply to
// matching attackers. calcAttack §1 subtracts mitigation from damage modifiers.
for (const [id, p] of [[16, slot(16, 1, 30, 1)], [18, slot(18, 30, 1)], [39, slot(39, 1, 3, 0, 0, 0, 0, 30, 1)]] as const) {
  check([id], 'incoming damage reduction applies for its configured turn', () => {
    const { caster, foe, battle, cast } = fixture([p]);
    cast();
    const base = new Battle([], [], 42).calcAttack(foe, caster, 1, false, { atkPct: 0, atkAdd: 0, critPct: 0, bcPct: 0, hcPct: 0, dmgPct: 30 });
    const reduced = battle.calcAttack(foe, caster, 1, false);
    assert.ok(Math.abs(reduced - base * .7) <= 1);
    battle.endPlayerPhase();
    assert.deepEqual(caster.effects, {});
  });
}

// ProcCommand 0x1108844 / 0x1108e8c, BattleUnit::exitAction 0x1100fd4.
// 19 adds p0 gauge points per turn. 20 rolls [lo,hi] points once per attack.
check([19, 20, 85], 'on-hit heals and gauge fills resolve once per enemy attack', () => {
  const { foe, cast, battle, ally, caster } = fixture([slot(19, 125, 2), slot(20, 250, 250, 100, 1), slot(85, 50, 50, 100, 1)]);
  foe.hits = [{ frame: 0, pct: 50 }, { frame: 8, pct: 50 }];
  foe.minAct = 1; foe.maxAct = 1;
  cast();
  const ev = battle.endPlayerPhase();
  const dealt = ev.reduce((sum, e) => sum + (e.t === 'hit' ? e.dmg : 0), 0);
  // exitAction 0x1100ee8..0x1100f24: floor(DamageLogList::getGiveDamage * pct/100).
  assert.equal(ev.find(e => e.t === 'heal')?.amount, Math.floor(dealt / 2));
  assert.equal(caster.bc + ally.bc, 5);
  foe.minAct = 0; foe.maxAct = 0;
  battle.endPlayerPhase();
  assert.equal(caster.bc + ally.bc, 7.5);
});

// BattleUnitBuffList::isIgnoreDef 0x11482f0 rolls p0 percent to ignore DEF.
check([22], 'guaranteed defense ignore bypasses a high-DEF foe', () => {
  const { ally, foe, battle, cast } = fixture([slot(22, 100, 1)]);
  foe.def = 9000;
  cast();
  assert.ok(hit(battle.act(ally.key)).dmg > 350);
});

// getConvertStatus 0x1148f8c: add floor(unconverted source stat * pct/100).
check([24], 'conversion reads the current source without recursing', () => {
  const { caster, battle, cast } = fixture([slot(5, 0, 0, 100), slot(24, 2, 50, 50, 0, 2)]);
  cast();
  assert.equal(battle.totalAtk(caster), 490);
  assert.equal(battle.totalDef(caster), 270);
});

// ProcCommand 0x110a1bc and BFMT 30: augment the attack's element set.
// A water attack gains the fire weakness multiplier against earth.
for (const [id, slots] of [[29, [slot(29, 1, 0, 0)]], [30, [slot(30, 1, 0, 0, 0, 0, 0, 1), slot(1)]]] as const) {
  check([id], 'added elements participate in weakness checks', () => {
    const { caster, foe, cast } = fixture([...slots], { element: 2 });
    caster.burst!.element = 2;
    foe.element = 3;
    assert.equal(hit(cast()).weak, true);
  });
}

// ProcCommand 0x110df24..0x110df64: base+(max-base)*integer HP%/100;
// nonzero mode uses 100-HP%. Remaining attack fields follow the two endpoints and mode.
check([47], 'current and missing HP interpolate the burst ATK multiplier', () => {
  for (const [mode, expected] of [[0, 125], [1, 175]]) {
    const scaled = fixture([slot(47, 100, 200, mode!, 20, 0, 0, 0, 10)], { hp: 2500 });
    const normal = fixture([slot(1, expected!, 20, 0, 0, 0, 10)]);
    assert.equal(hit(scaled.cast()).dmg, hit(normal.cast()).dmg);
  }
});

// BFMT 45 / MST_SKILLS_10336_DESCRIPTION. Add the BB/SBB/UBB-specific
// attack percentage to the corresponding attack's ATK modifier.
check([45], 'selects the burst tier before applying ATK%', () => {
  for (const [tier, pct] of [['bb', 100], ['sbb', 200], ['ubb', 300]] as const) {
    const { caster, cast } = fixture([slot(45, 100, 200, 300, 2), slot(1)]);
    caster.burst!.tier = tier;
    assert.equal(hit(cast()).dmg, hit(fixture([slot(1, pct)]).cast()).dmg);
  }
});

// getStrongElementDamageUp 0x1149978 and calcAttack 0x1119bcc..0x1119cf4.
// Critical and weak-element buffs add a multiplier, not percentage points.
check([54, 55, 93], 'resists independently scale base and bonus damage components', () => {
  const attacker = fixture([slot(54, 2, 1), slot(55, 1, 0, 0, 0, 0, 0, 1.25, 1),
    { ...slot(93, 0, 100, 0, 100, 0, 0, 2), targetType: 2 }]);
  attacker.foe.element = 3;
  attacker.cast();
  const plain = fixture([]);
  plain.foe.element = 3;
  assert.equal(attacker.battle.calcAttack(attacker.caster, attacker.foe, 1, true),
    plain.battle.calcAttack(plain.caster, plain.foe, 1, true));
  const boosted = fixture([slot(54, 2, 1), slot(55, 1, 0, 0, 0, 0, 0, 1.25, 1)]);
  boosted.foe.element = 3;
  boosted.cast();
  const r = rng(42);
  const expected = Math.floor((400 - 90 / 3) * 2.75 * (3.5 + .1 * r()) + 400 / (25 + Math.floor(8 * r())));
  assert.equal(boosted.battle.calcAttack(boosted.caster, boosted.foe, 1, true), expected);
});

// DamageData::update 0x103b9c8..0x103bb14 adds spark bonuses and vulnerability
// to the 1.5 multiplier. BFMT 67/87 ranges are gauge points and flat HP per spark.
check([23, 58, 67, 83, 87, 88], 'spark bonuses and recovery trigger only on a spark', () => {
  function run(sparked: boolean) {
    const { caster, ally, cast, battle } = fixture([slot(23, 50, 0, 0, 0, 0, 0, 2), slot(88, 30, 0, 0, 0, 0, 0, 2),
      slot(58, 20, 100, 2), slot(83, 100, 50, 2), slot(67, 250, 250, 100, 2), slot(87, 125, 125, 100, 2), slot(1)]);
    cast();
    ally.hp = 1000;
    const events = battle.act(ally.key, 'attack', 'e', sparked ? 0 : 100);
    return { events, bc: ally.bc, caster };
  }
  const single = run(false), spark = run(true);
  assert.equal(hit(single.events).spark, false);
  assert.equal(hit(spark.events).dmg, 3 * hit(single.events).dmg);
  assert.ok(spark.events.some(e => e.t === 'heal' && e.target === 'q' && e.amount === 125));
  assert.ok(spark.bc >= 2.5);
  assert.equal(single.bc, 0);
});

// calcAttack 0x1119534..0x11195ac adds p0 to ATK% before defense.
check([65], 'ailment bonus modifies ATK on an afflicted target', () => {
  const f = fixture([slot(65, 70, 1), slot(1)]);
  f.foe.ailments = { 1: 1 };
  assert.equal(hit(f.cast()).dmg, hit(fixture([slot(1, 70)]).cast()).dmg);
});

// ProcCommand 0x1111cb4 and BattleUnit::revive 0x112b810: on a successful
// roll, restore floor(maxHp * hpPct/100) to KO targets.
check([66], 'revival selects fallen allies and does not heal living targets', () => {
  const { caster, ally, cast } = fixture([slot(66, 25, 100)], { hp: 5000 }, { hp: 0 });
  cast();
  assert.deepEqual([caster.hp, ally.hp], [5000, 2500]);
});

// setDamage 0x1103fa8..0x1103fd8: 50 minus extra guard reduction, min zero.
// BFMT 69: guarding adds flat gauge points plus percent of gauge capacity.
check([68, 69], 'guard mitigation and guard-triggered fill', () => {
  const { ally, foe, cast, battle } = fixture([slot(68, 50, 1), slot(69, 200, 10, 1)]);
  cast();
  battle.act(ally.key, 'guard');
  assert.equal(ally.bc, 4);
  assert.equal(battle.calcAttack(foe, ally, 1, false), 1);
});

check([92, 132], 'Centipede raises only the caster’s max HP and inflicts both vulnerabilities', () => {
  const { caster, ally, foe, battle, cast } = fixture([
    slot(132, 15, 15, 100, 100, 3, 0),
    { ...slot(92, 0, 35, 0), targetType: 3 },
  ]);
  cast();
  assert.deepEqual([caster.hp, caster.maxHp, ally.maxHp], [10000, 13500, 10000]);
  assert.deepEqual([foe.effects?.critVulnerability?.value, foe.effects?.elemVulnerability?.value], [15, 15]);
  const control = fixture([]);
  foe.element = control.foe.element = 3;
  const expected = (rolls: () => number, bonus: number) =>
    Math.floor(370 * (1.5 + bonus) * (1.5 + rolls() * .1 + bonus) + 400 / (25 + Math.floor(rolls() * 8)));
  const rolls = rng(42);
  rolls(); rolls(); // Separate vulnerability rolls on cast.
  assert.equal(battle.calcAttack(ally, foe, 1, true), expected(rolls, .15));
  assert.equal(control.battle.calcAttack(control.ally, control.foe, 1, true), expected(rng(42), 0));
  for (let i = 0; i < 3; i++) battle.endPlayerPhase();
  assert.equal(foe.effects?.critVulnerability, undefined);
});

check([26], 'Seria’s extra hits repeat each normal frame with their own damage and delay', () => {
  const { ally, foe, battle, cast } = fixture([slot(26, 2, 3, 50, 90, 100, 0, 100, 1, 50)], {}, { dropChecks: 1 });
  foe.zel = 300;
  foe.zelDrops = 3;
  cast();
  const events = battle.act(ally.key);
  const hits = events.filter(e => e.t === 'hit');
  assert.deepEqual(hits.map(h => h.frame), [0, 3, 6]);
  assert.equal(hits[1]!.dmg, Math.floor(hits[0]!.dmg * 1.5));
  assert.equal(hits[2]!.dmg, hits[1]!.dmg);
  assert.equal(foe.hp, 10000 - hits.reduce((sum, h) => sum + h.dmg, 0));
  assert.ok(events.filter(e => e.t === 'crystal' && e.kind === 'bc').length >= 2);
  assert.ok(events.filter(e => e.t === 'crystal' && e.kind === 'hc').length >= 2);
  assert.ok(battle.result.zel >= 200);
  battle.endPlayerPhase();
  assert.equal(ally.extraHits, undefined);
});

check([33, 49], 'Seria can strip buffs and apply delayed lethal damage to the selected target', () => {
  const { foe, cast, battle } = fixture([
    { ...slot(33, 100, 0), targetAll: false },
    { ...slot(49, 100, 150, 1), targetAll: false },
  ]);
  foe.buffs = { atk: 50, def: 80, rec: 0, turns: 3 };
  foe.ailments = { 5: 2 };
  const passive = { value: 10, turns: Infinity };
  foe.effects = { mitigation: { value: 50, turns: 3 } };
  foe.passiveEffects = { mitigation: passive };
  const other = fighter('other', { side: 'enemy' });
  battle.enemies.push(other);
  const events = cast();
  assert.equal(foe.buffs.turns, 0);
  assert.equal(foe.effects.mitigation, passive);
  assert.equal(foe.ailments[5], 2);
  assert.deepEqual([hit(events).dmg, hit(events).frame, foe.hp, other.hp], [10000, 150, 0, 10000]);
  assert.deepEqual(events.find(e => e.t === 'death'), { t: 'death', target: foe.key });
});

check([44], 'end-of-turn damage uses source ATK, full defender DEF and elemental matchup', () => {
  const { foe, battle, cast } = fixture([slot(44, 200, 100, 0, 100, 1, 2, 110)]);
  foe.element = 3;
  cast();
  assert.equal(foe.hp, 10000);
  const rolls = rng(42);
  rolls(); // Slip application chance.
  const expected = () => {
    rolls(); // Enemy action count.
    return Math.trunc((1300 - 90) * 1.5 * (.9 + .1 * rolls()) + Math.trunc(1300 / (25 + Math.floor(rolls() * 8))));
  };
  assert.equal(hit(battle.endPlayerPhase()).dmg, expected());
  assert.equal(hit(battle.endPlayerPhase()).dmg, expected());
  assert.equal(foe.slipDamage, undefined);
  assert.ok(!battle.endPlayerPhase().some(e => e.t === 'hit'));
});

check([27, 28, 48], 'HP-based and fixed attacks use their own formula and hit splits', () => {
  const { cast } = fixture([
    slot(27, 20, 20, 100),
    { ...slot(28, 600), hits: [{ frame: 1, pct: 40 }, { frame: 2, pct: 60 }] },
    slot(48, 10, 10, 5, 5, 100, 100, 1),
  ]);
  assert.deepEqual(cast().filter(e => e.t === 'hit').map(h => h.dmg), [2000, 240, 360, 1340]);
});

check([34, 71], 'gauge reduction and reduced incoming fill', () => {
  const { ally, cast, battle } = fixture([
    { ...slot(34, 100, 100, 20, 20, 100), targetType: 1 },
    { ...slot(71, -50, 3), targetType: 1 },
    slot(4, 400, 0),
  ], {}, { bc: 20 });
  assert.deepEqual(cast().filter(e => e.t === 'bc' && e.target === ally.key).map(e => e.bc), [15, 17]);
  battle.endPlayerPhase();
  const item = { id: 55, name: 'Fill', cost: 0, hits: oneHit, element: 1, targetAll: false, procs: [slot(4, 400)] };
  battle.useItem(55, item, ally.key);
  assert.equal(ally.bc, 19);
});

check([7, 56], 'reraise restores HP once and a later lethal action can KO the target', () => {
  for (const proc of [slot(7, 20, 0), slot(56, 100, 20, 2, 0)]) {
    const { foe, cast, battle } = fixture([{ ...proc, targetType: 2 }, slot(28, 15000)]);
    const events = cast();
    assert.deepEqual(events.find(e => e.t === 'heal'), { t: 'heal', target: foe.key, amount: 2000 });
    assert.equal(foe.hp, 2000);
    battle.useItem(28, { id: 28, cost: 0, name: 'Hit', element: 1, targetAll: true, hits: oneHit, procs: [slot(28, 15000)] });
    assert.equal(foe.hp, 0);
  }
});

check([50, 53, 59], 'reflect, ailment counters and burst ATK reductions affect their combat paths', () => {
  const { caster, foe, cast } = fixture([
    { ...slot(50, 25, 25, 100, 2), targetType: 2 },
    { ...slot(53, 100, 0, 0, 0, 0, 0, 2), targetType: 2 },
    { ...slot(59, -100, 0, 0, 2), targetType: 3 },
    slot(1, 100, 0, -10, 0, -100, 0),
  ]);
  const events = cast();
  const attack = hit(events);
  assert.ok(attack.dmg > 340 && attack.dmg < 388);
  assert.equal(caster.hp, 10000 - Math.trunc(attack.dmg / 4));
  assert.equal(caster.ailments?.[1], 3);
  assert.equal(foe.hp, 10000 - attack.dmg);
});

check([62, 126, 127], 'barriers absorb up to remaining capacity, slip damage is reduced, and markers expire', () => {
  const { battle, foe, ally, cast } = fixture([
    { ...slot(62, 1, 300, 0, 100, 0), targetType: 2 },
    { ...slot(126, 50, 2), targetType: 2 },
    slot(127, 2, 0), slot(28, 500), slot(44, 0, 0, 0, 100, 0, 1),
  ]);
  assert.equal(hit(cast()).dmg, 200);
  assert.equal(foe.barrier, undefined);
  assert.equal(foe.effects?.targetMark?.value, 1);
  const candidates = [ally, foe].map(f => ({
    ...f, cost: 0, ailed: false, marked: !!f.effects?.targetMark,
  }));
  assert.equal(searchTarget('target_mark', candidates, 1, () => 0), 1);
  assert.equal(searchTarget('target_mark_off', candidates, 1, () => 0), 0);
  assert.equal(foe.effects?.slipMitigation?.value, 50);
  const rolls = rng(42);
  rolls(); rolls(); // Slip application and enemy action count.
  const slip = (ally.atk - foe.def) * (.9 + .1 * rolls()) + Math.trunc(ally.atk / (25 + Math.floor(rolls() * 8)));
  assert.equal(hit(battle.endPlayerPhase()).dmg, Math.floor(slip / 2));
  battle.endPlayerPhase();
  assert.equal(foe.effects?.targetMark, undefined);
});

check([13, 32], 'random strikes use a preselected target list and the caster can change element', () => {
  const { caster, foe, cast, battle } = fixture([
    { ...slot(32, 2), targetType: 3 },
    { ...slot(13, 50, 0, 100, 0, -100, 3, 5, 4), hits: [{ frame: 2, pct: 100 }] },
  ]);
  caster.burst!.useCasterElement = true;
  foe.element = 1;
  battle.enemies.push(fighter('second', { side: 'enemy', element: 1 }));
  const events = cast();
  const hits = events.filter(e => e.t === 'hit');
  assert.equal(caster.element, 2);
  assert.deepEqual(hits.map(h => h.frame), [7, 11, 15]);
  assert.deepEqual(hits.map(h => h.target), ['second', 'e', 'second']);
  assert.ok(hits.every(h => h.weak && !h.crit));
  assert.equal(events.filter(e => e.t === 'attack').length, 1);
});

check([57], 'target crystal resistance scales the base and buffed drop chances independently', () => {
  const { foe, battle, cast } = fixture([
    { ...slot(57, 100, 100, 100, 100, 1), targetType: 2 },
    slot(6, 100, 100, 0, 1), slot(1, 0, 0, 0, 100, 100, 0),
  ], { dropChecks: 3 });
  assert.ok(!cast().some(e => e.t === 'crystal'));
  battle.endPlayerPhase();
  assert.equal(foe.effects?.bcBaseDropResist, undefined);
});

test('Kaneki Centipede and Seria Resonant Blaze run through master-row setup', () => {
  const kaneki = makeBurst({
    id: 850768, skill_name: 'Centipede', process_id: '47@9@58@132@19@92',
    target_type: '2@2@2@2@3@3', target_area: '2@2@2@2@1@1', element: 6, damage_frame: '0:100',
  }, '1:1500:200,450,0,200,0,0,0,0@0,1,-60,40,2,-60,40,3,0@40,100,3,0@15,15,100,100,3,0@5000,1,0@0,35,0@0', 1, 6, 'Kaneki');
  const seria = makeBurst({
    id: 5000824, skill_name: 'Resonant Blaze', process_id: '1@9@33@49',
    target_type: '2@2@2@2', target_area: '1@1@1@1', element: 1, damage_frame: '0:100@0:100@0:100@0:100',
  }, '1:2500:600,100,0,0,0,0@0,1,-100,100,0,0,0,3,50@100,0@100,150,1@0', 1, 1, 'Seria');
  assert.ok(kaneki && seria);
  const caster = fighter('kaneki', { unitId: 850768, bc: 15, burst: kaneki });
  const monster = fighter('seria', { side: 'enemy', maxHp: 50000, hp: 50000, atk: 30, skills: [seria],
    ai: new MonsterAi([{ p: 1, c: 100, t: 2, s: 'random', pc: [], sc: [['skill', 1]], a: ['skill', [], 1] }]) });
  const battle = new Battle([caster], [[monster]], 42);
  battle.act(caster.key, 'burst');
  assert.equal(caster.maxHp, 13500);
  assert.equal(monster.effects?.critVulnerability?.value, 15);
  const events = battle.endPlayerPhase();
  assert.ok(events.some(e => e.t === 'hit' && e.actor === monster.key && e.frame === 150));
  assert.equal(caster.hp, 0);
});

check([64], 'consecutive uses of the same skill add ATK until another action resets the streak', () => {
  const { caster, battle, cast } = fixture([slot(64, 100, 100, 1, 0, -10, 0, -100, 0)]);
  const fire = () => {
    caster.bc = 20;
    const dmg = hit(cast()).dmg;
    battle.endPlayerPhase();
    return dmg;
  };
  const first = fire(), second = fire(), third = fire();
  battle.act(caster.key, 'guard');
  battle.endPlayerPhase();
  const afterGuard = fire();
  assert.ok(first < second && first < third);
  assert.ok(afterGuard < second && afterGuard < third);
});

test('every registered ID has a formula case', () => {
  assert.deepEqual([...covered].sort((a, b) => a - b), [...PROC_REGISTRY.keys()].sort((a, b) => a - b));
});

test('unknown slots and unsupported item rolls disable the entire burst before spending gauge', t => {
  const warn = t.mock.method(console, 'warn', () => {});
  for (const bad of [slot(999999), slot(6, 0, 0, 50, 1)]) {
    const { caster, battle } = fixture([slot(1), bad]);
    assert.equal(caster.burst, undefined);
    assert.equal(battle.canBurst(caster), false);
    assert.equal(caster.bc, 20);
  }
  assert.match(warn.mock.calls[0]!.arguments.join(' '), /999999.*burst disabled/);
  assert.match(warn.mock.calls[1]!.arguments.join(' '), /item drop.*burst disabled/);
});
