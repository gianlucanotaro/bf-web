import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Battle, BattleSetupError, RULES, elementMult, parseHits, parseLeaderSkill, applyLeaderSkill, type BattleEvent, type Fighter } from '../src/battle/engine.ts';
import { setTableSource } from '../src/data/tables.ts';
import { encode, type Row } from '../src/data/schema.ts';
import type { MissionWaves } from '../src/battle/protocol.ts';
import { buildParty, buildWaves, levelEntry } from '../src/battle/setup.ts';
import type { UserUnit } from '../src/game/session.ts';

const tables = {
  F_UNIT_MST: { schema: 'UnitMst', rows: [
    { id: 810205, skill_id: 1 },
    { id: 750216, skill_id: 2, drop_check_count: 3 },
  ] },
  F_SKILL_MST: { schema: 'SkillMst', rows: [
    { id: 1, process_id: '1' },
    { id: 2, process_id: '1', drop_check_cnt: 0 },
    { id: 904924, process_id: '1' },
  ] },
  F_SKILL_LEVEL_MST: { schema: 'SkillLevelMst', rows: [
    { skill_id: 1, level_info: '1:2000:100' },
    { skill_id: 2, level_info: '1:1550:100' },
    { skill_id: 904924, level_info: '1:0:100' },
  ] },
  F_LEADER_SKILL_MST: { schema: 'LeaderSkillMst', rows: [] },
} satisfies Record<string, { schema: string; rows: Row[] }>;

setTableSource(async (url) => {
  if (url === '/data/index.json') {
    return Object.fromEntries(Object.keys(tables).map((name) => [name, { file: name }]));
  }
  const table = tables[url.slice('/data/'.length) as keyof typeof tables];
  assert.ok(table, `unexpected synthetic table: ${url}`);
  return { rows: table.rows.map((row) => encode(row, table.schema)) };
});

const f = (over: Partial<Fighter>): Fighter => ({
  key: 'x', side: 'player', unitId: 1, name: 'x', element: 1, maxHp: 1000, hp: 1000, atk: 500, def: 300, rec: 100,
  hits: [{ frame: 0, pct: 100 }], dropChecks: 2, bc: 0, buffs: { atk: 0, def: 0, rec: 0, turns: 0 }, ...over,
});

test('element wheel: weak x1.5, resisted x0.5 (calcAttack/getElementRevise)', () => {
  assert.equal(elementMult(1, 3), 1.5); // fire > earth
  assert.equal(elementMult(2, 1), 1.5); // water > fire
  assert.equal(elementMult(3, 4), 1.5); // earth > thunder
  assert.equal(elementMult(4, 2), 1.5); // thunder > water
  assert.equal(elementMult(1, 2), 0.5); // fire into water is resisted
  assert.equal(elementMult(3, 1), 0.5);
  assert.equal(elementMult(5, 6), 1.5);
  assert.equal(elementMult(6, 5), 1.5);
  assert.equal(elementMult(1, 1), 1);
  assert.equal(elementMult(1, 5), 1);
});

test('hit parsing splits damage', () => {
  assert.deepEqual(parseHits('26:50:2:2,44:30:2:2,62:20:2:2').map((h) => h.pct), [50, 30, 20]);
  assert.deepEqual(parseHits(''), [{ frame: 0, pct: 100 }]);
});

test('damage formula bounds: (ATK - DEF/3) x elem x rand(0.9,1.0) + ATK/rand(25..32)', () => {
  const b = new Battle([], [], 1);
  const a = f({ atk: 1000, element: 1 });
  const d = f({ def: 300, element: 4, side: 'enemy' });
  for (let i = 0; i < 500; i++) {
    const dmg = b.calcAttack(a, d, 1, false);
    // min: 900*0.9 + 1000/32 = 841.25 ; max: 900*1.0 + 1000/25 = 940
    assert.ok(dmg >= 841 && dmg <= 940, `normal ${dmg}`);
    const crit = b.calcAttack(a, d, 1, true);
    // crit: 900*1.5 + 31.25 = 1381 ; 900*1.6 + 40 = 1480
    assert.ok(crit >= 1381 && crit <= 1480, `crit ${crit}`);
  }
  const weak = b.calcAttack(a, f({ def: 300, element: 3, side: 'enemy' }), 1, false);
  assert.ok(weak >= Math.floor(900 * 1.5 * 0.9 + 1000 / 32) && weak <= 900 * 1.5 + 40);
  const resisted = b.calcAttack(a, f({ def: 300, element: 2, side: 'enemy' }), 1, false);
  assert.ok(resisted >= Math.floor(900 * 0.5 * 0.9 + 1000 / 32) && resisted <= 450 + 40);
});

test('BB proc 1 params: ATK% adds to the ATK multiplier, damage% scales the result', () => {
  const b = new Battle([], [], 3);
  const a = f({ atk: 1000 });
  assert.equal(b.totalAtk(a, { atkPct: 150, atkAdd: 0, critPct: 0, bcPct: 0, hcPct: 0, dmgPct: 0 }), 2500);
  assert.equal(b.totalAtk(a, { atkPct: 0, atkAdd: 200, critPct: 0, bcPct: 0, hcPct: 0, dmgPct: 0 }), 1200);
  assert.equal(b.critChance(a), RULES.critBase);
});

test('leader skill passives 1 and 2 (LeaderSkillMst)', () => {
  const ls = parseLeaderSkill('2', '1,0,25,0,0,0,0')!; // "25% boost to Atk Power of Fire Types"
  assert.deepEqual(ls.elements, [1]);
  const fire = f({ key: 'a', element: 1, atk: 100 });
  const water = f({ key: 'b', element: 2, atk: 100 });
  applyLeaderSkill([fire, water], ls);
  const b = new Battle([fire, water], [], 1);
  assert.equal(b.totalAtk(fire), 125);
  assert.equal(b.totalAtk(water), 100);
  const hp = f({ maxHp: 1000, hp: 1000 });
  applyLeaderSkill([hp], parseLeaderSkill('2', '1,0,0,0,0,0,25')!);
  assert.equal(hp.maxHp, 1250);
});

test('squad leader and friend leader skills both apply and add up', () => {
  const mine = parseLeaderSkill('2', '1,0,25,0,0,0,0')!;
  const friends = parseLeaderSkill('2', '1,0,30,0,0,0,10')!;
  const fire = f({ key: 'a', element: 1, atk: 100, maxHp: 1000, hp: 1000 });
  const water = f({ key: 'b', element: 2, atk: 100 });
  applyLeaderSkill([fire, water], { ...mine, passives: [mine, friends] });
  const b = new Battle([fire, water], [], 1);
  assert.equal(b.totalAtk(fire), 155);
  assert.equal(b.totalAtk(water), 100);
  assert.equal(fire.maxHp, 1100);
});

test('one unit at a time: act() acts once, enemy phase only after endPlayerPhase()', () => {
  const p0 = f({ key: 'p0' });
  const p1 = f({ key: 'p1' });
  const foe = f({ key: 'w0e0', side: 'enemy', hp: 100000, maxHp: 100000, atk: 300, def: 0 });
  const b = new Battle([p0, p1], [[foe]], 9);
  b.start();
  assert.ok(b.act('p0', 'attack').some((e) => e.t === 'hit'));
  assert.deepEqual(b.act('p0', 'attack'), [], 'cannot act twice in a turn');
  assert.equal(b.allActed, false);
  b.act('p1', 'guard');
  assert.equal(b.allActed, true);
  const hpBefore = p0.hp + p1.hp;
  const ev = b.endPlayerPhase();
  assert.ok(ev.some((e) => e.t === 'enemyPhase'));
  assert.ok(p0.hp + p1.hp < hpBefore);
  assert.equal(b.turn, 2);
  assert.equal(b.allActed, false);
});

test('BC orbs fill gauges (35% per check), burst spends the cost', () => {
  const hero = f({ key: 'p0', dropChecks: 10, burst: { id: 1, name: 'b', cost: 4, procs: [{ id: 1, params: [50] }], hits: [{ frame: 0, pct: 100 }], targetAll: true, element: 1 } });
  const foe = () => f({ side: 'enemy', element: 3, maxHp: 400, hp: 400, atk: 100, def: 50, zel: 10, karma: 5, zelDrops: 1, karmaDrops: 1 });
  const b = new Battle([hero], [[{ ...foe(), key: 'w0e0' }], [{ ...foe(), key: 'w1e0', hp: 99999, maxHp: 99999 }]], 42);
  b.start();
  const ev1 = b.act('p0', 'attack');
  assert.ok(ev1.some((e) => e.t === 'crystal' && e.kind === 'bc'), 'ten checks at 35% drop at least one BC');
  while (!b.canBurst(hero) && !b.over) b.playTurn(b.autoOrders());
  if (!b.over) {
    const before = hero.bc;
    b.act('p0', 'burst');
    assert.ok(hero.bc <= before - 4 + 10);
    assert.equal(b.result.burstsUsed, 1);
  }
});

test('sparks: two units hitting the same target on the same frame get x1.5', () => {
  const p0 = f({ key: 'p0', hits: [{ frame: 10, pct: 100 }] });
  const p1 = f({ key: 'p1', hits: [{ frame: 12, pct: 100 }] });
  const foe = f({ key: 'w0e0', side: 'enemy', hp: 1e6, maxHp: 1e6 });
  const b = new Battle([p0, p1], [[foe]], 5);
  const ev = b.playTurn([{ key: 'p0', action: 'attack', target: 'w0e0' }, { key: 'p1', action: 'attack', target: 'w0e0' }]);
  assert.ok(ev.some((e) => e.t === 'spark'));
  assert.equal(b.result.sparks, 1);
});

test('a full auto battle is won, a wiped party loses', () => {
  const hero = f({ key: 'p0' });
  const mk = (k: string) => f({ key: k, side: 'enemy', element: 3, maxHp: 400, hp: 400, atk: 100, def: 50, zel: 10, karma: 5, zelDrops: 2, karmaDrops: 2 });
  const b = new Battle([hero], [[mk('w0e0')], [mk('w1e0')]], 42);
  while (!b.over) b.playTurn(b.autoOrders());
  assert.equal(b.result.win, true);
  const weak = f({ key: 'p0', hp: 10, maxHp: 10, atk: 1 });
  const boss = f({ key: 'w0e0', side: 'enemy', hp: 99999, maxHp: 99999, atk: 9999 });
  const l = new Battle([weak], [[boss]], 1);
  while (!l.over) l.playTurn(l.autoOrders());
  assert.equal(l.result.win, false);
});

// ---------- regressions for work/reviews/codex-engine-review.md ----------

const ends = (ev: BattleEvent[]) => ev.filter((e) => e.t === 'end');
const monster = (id: number, over: Record<string, unknown> = {}) => ({
  monster_id: id, base_name: `m${id}`, hp: 100, atk: 10, def: 0, element: 1, unit_id: id, damage_frame: '0:100',
  drop_check_count: 1, max_zel_drop: 0, max_karma_drop: 0, ai_id: 0, ...over,
});
const mission = (monsters: ReturnType<typeof monster>[], members: { id: number; pos?: string }[], groups = [1]): MissionWaves => ({
  groups: groups.map((g, i) => ({ battle_monster_group_id: g, battle_order: i })),
  monsterGroups: members.map((m, i) => ({ battle_monster_group_id: groups[0]!, monster_id: m.id, group_order: i, position: m.pos ?? '100:200' })),
  monsters,
});

test('#1 empty waves are skipped at start and on wave transitions', () => {
  const hero = f({ key: 'p0', atk: 5000 });
  const foe = f({ key: 'w1e0', side: 'enemy', hp: 10, maxHp: 10 });
  const b = new Battle([hero], [[], [foe]], 1);
  const st = b.start();
  assert.deepEqual(st[0] && st[0].t === 'wave' && st[0].wave, 1);
  assert.ok(b.act('p0', 'attack', 'w1e0').some((e) => e.t === 'hit'));
  assert.equal(b.result.win, true);
  // Empty wave in the middle: clearing wave 0 jumps over it.
  const h2 = f({ key: 'p0', atk: 5000 });
  const b2 = new Battle([h2], [[f({ key: 'a', side: 'enemy', hp: 10 })], [], [f({ key: 'c', side: 'enemy', hp: 10 })]], 1);
  b2.start();
  const ev = b2.act('p0', 'attack');
  assert.ok(ev.some((e) => e.t === 'wave' && e.wave === 2));
  // Only empty waves: auto play finishes instead of looping.
  const b3 = new Battle([f({ key: 'p0' })], [[], []], 1);
  let n = 0;
  while (!b3.over && n++ < 5) b3.playTurn(b3.autoOrders());
  assert.equal(b3.over, true);
  assert.ok(n < 5);
});

test('#2 a missing monster row is a BattleSetupError naming the group and monster', () => {
  assert.throws(() => buildWaves(mission([monster(1)], [{ id: 1 }, { id: 999 }])),
    (e: unknown) => e instanceof BattleSetupError && /battle_monster_group 1/.test(e.message) && /monster 999/.test(e.message));
});

test('#3 malformed numbers never reach the damage formula', () => {
  // Leader skill: a malformed passive is rejected, not turned into NaN.
  assert.equal(parseLeaderSkill('1', 'bad,0,0,0,0'), undefined);
  const mixed = parseLeaderSkill('1@1', 'bad@10')!;
  assert.equal(mixed.atk, 10);
  assert.ok([mixed.atk, mixed.def, mixed.rec, mixed.crit, mixed.hp].every(Number.isFinite));
  // Absent params still default.
  assert.equal(parseLeaderSkill('1', '20')!.def, 0);
  // Burst: bad cost / bad ATK param are rejected at setup and by the Battle constructor.
  assert.throws(() => levelEntry('1:oops:100', 1), BattleSetupError);
  assert.throws(() => levelEntry('1:0:100', 1), BattleSetupError);
  assert.equal(levelEntry('1::100', 1).cost, 20, 'absent cost defaults to 2000 points');
  const burst = { id: 1, name: 'b', cost: 1, procs: [{ id: 1, params: [NaN] }], hits: [{ frame: 0, pct: 100 }], targetAll: true, element: 1 };
  assert.throws(() => new Battle([f({ key: 'p0', burst })], [[f({ key: 'w0e0', side: 'enemy' })]], 1), BattleSetupError);
  assert.throws(() => new Battle([f({ key: 'p0', burst: { ...burst, procs: [], cost: NaN } })], [[f({ key: 'w0e0', side: 'enemy' })]], 1), BattleSetupError);
  // A NaN leader skill object passed directly is rejected too (no false victory).
  assert.throws(() => new Battle([f({ key: 'p0' })], [[f({ key: 'w0e0', side: 'enemy' })]], 1,
    { elements: [], atk: NaN, def: 0, rec: 0, crit: 0, hp: 0 }), BattleSetupError);
  // Unimplemented procs may carry non-numeric data (real tables do); that does not reject the burst.
  assert.doesNotThrow(() => new Battle([f({ key: 'p0', burst: { ...burst, procs: [{ id: 99, params: [NaN] }] } })], [[f({ key: 'w0e0', side: 'enemy' })]], 1));
});

test('#3 buildParty drops a malformed burst instead of using NaN', async () => {
  const unit = (over: Partial<UserUnit>): UserUnit => ({
    user_unit_id: 1, unit_id: 810205, unit_lvl: 1, exp: 0, base_hp: 1000, add_hp: 0, ext_hp: 0, base_atk: 300, add_atk: 0, ext_atk: 0,
    base_def: 100, add_def: 0, ext_def: 0, base_rec: 100, add_rec: 0, ext_rec: 0, bb_id: '', bb_lvl: 1, sbb_id: '', sbb_lvl: 0,
    leader_skill_id: 0, unit_type_id: 1, is_new: '0', ...over,
  });
  const [p] = await buildParty([unit({})]);
  assert.ok(p!.burst && p!.burst.procs.every((pr) => pr.params.every(Number.isFinite)));
  // bb_id pointing at a cost-0 skill (no valid cost): the unit has no burst rather than a free one.
  const warn = console.warn; console.warn = () => {};
  try {
    const [q] = await buildParty([unit({ bb_id: '904924' })]);
    assert.equal(q!.burst, undefined);
  } finally { console.warn = warn; }
});

test('#4 a battle that starts decided emits an end event', () => {
  const noParty = new Battle([], [[f({ key: 'w0e0', side: 'enemy' })]], 1);
  assert.deepEqual(ends(noParty.start()), [{ t: 'end', win: false }]);
  assert.equal(noParty.result.win, false);
  assert.deepEqual(noParty.playTurn([]), [], 'end is emitted once');
  const noWaves = new Battle([f({ key: 'p0' })], [], 1);
  assert.deepEqual(ends(noWaves.start()), [{ t: 'end', win: true }]);
  // Callers that skip start() still get the end event from the first turn call.
  const b = new Battle([f({ key: 'p0' })], [], 1);
  assert.equal(ends(b.playTurn(b.autoOrders())).length, 1);
  // Setup rejects a mission without monsters.
  assert.throws(() => buildWaves({ ...mission([], []), groups: [] }), BattleSetupError);
  assert.throws(() => buildWaves(mission([], [])), BattleSetupError);
});

test('#6 each stat buff keeps its own duration', () => {
  const buff = (atk: number, def: number, turns: number) => ({ id: 1, name: 'b', cost: 1, procs: [{ id: 5, params: [0, atk, def, 0, 0, turns] }], hits: [{ frame: 0, pct: 100 }], targetAll: false, element: 1 });
  const p0 = f({ key: 'p0', bc: 1, burst: buff(100, 0, 1) });
  const p1 = f({ key: 'p1', bc: 1, burst: buff(0, 20, 3) });
  const foe = f({ key: 'w0e0', side: 'enemy', hp: 1e9, maxHp: 1e9, atk: 1 });
  const b = new Battle([p0, p1], [[foe]], 1);
  b.start();
  b.act('p0', 'burst');
  b.act('p1', 'burst');
  assert.equal(p0.buffs.atk, 100);
  assert.equal(p0.buffs.def, 20);
  b.endPlayerPhase(); // turn 2: both still active (buffs last through the next enemy phase)
  assert.equal(p0.buffs.atk, 100);
  b.playTurn([{ key: 'p0', action: 'guard' }, { key: 'p1', action: 'guard' }]); // turn 3
  assert.equal(p0.buffs.atk, 0, 'the 1-turn ATK buff expired');
  assert.equal(p0.buffs.def, 20, 'the 3-turn DEF buff is still up');
  b.playTurn([{ key: 'p0', action: 'guard' }, { key: 'p1', action: 'guard' }]);
  b.playTurn([{ key: 'p0', action: 'guard' }, { key: 'p1', action: 'guard' }]); // turn 5
  assert.equal(p0.buffs.def, 0);
  assert.equal(p0.buffs.turns, 0);
});

test('#7 mixed leader passives keep their own element filters', () => {
  const ls = parseLeaderSkill('1@2', '10@1,0,25,0,0,0,0')!;
  const fire = f({ key: 'a', element: 1, atk: 100 });
  const water = f({ key: 'b', element: 2, atk: 100 });
  const b = new Battle([fire, water], [], 1, ls);
  assert.equal(b.totalAtk(fire), 135);
  assert.equal(b.totalAtk(water), 110);
});

test('#8 enemy action counts: zero is valid, absent max defaults to min, bad ranges are rejected', () => {
  const p0 = f({ key: 'p0', hp: 1000 });
  const idle = f({ key: 'w0e0', side: 'enemy', hp: 1e9, maxHp: 1e9, atk: 9999, minAct: 0, maxAct: 0 });
  const b = new Battle([p0], [[idle]], 1);
  b.start();
  for (let i = 0; i < 5; i++) b.playTurn([{ key: 'p0', action: 'guard' }]);
  assert.equal(p0.hp, 1000, 'a 0..0 monster never attacks');
  const [w] = buildWaves(mission([monster(1, { min_act_count: 3 })], [{ id: 1 }]));
  assert.deepEqual([w![0]!.minAct, w![0]!.maxAct], [3, 3]);
  assert.throws(() => buildWaves(mission([monster(1, { min_act_count: 3, max_act_count: 1 })], [{ id: 1 }])), BattleSetupError);
  // A fighter built by hand with an omitted max and min 2 acts exactly twice.
  const p = f({ key: 'p0', hp: 1e9, maxHp: 1e9, def: 0 });
  const two = f({ key: 'w0e0', side: 'enemy', hp: 1e9, maxHp: 1e9, minAct: 2 });
  const b2 = new Battle([p], [[two]], 1);
  const ev = b2.playTurn([{ key: 'p0', action: 'guard' }]);
  assert.equal(ev.filter((e) => e.t === 'attack' && e.actor === 'w0e0').length, 2);
});

test('#9 exact burst cost and explicit zero drop checks', async () => {
  assert.equal(levelEntry('1:1550:100', 1).cost, 15.5);
  const hero = f({ key: 'p0', bc: 16, burst: { id: 1, name: 'b', cost: 15.5, procs: [{ id: 1, params: [0] }], hits: [{ frame: 0, pct: 100 }], targetAll: true, element: 1, dropChecks: 0 } });
  const foe = f({ key: 'w0e0', side: 'enemy', hp: 1e9, maxHp: 1e9 });
  const b = new Battle([hero], [[foe]], 1);
  b.start();
  const ev = b.act('p0', 'burst');
  assert.equal(b.result.burstsUsed, 1);
  assert.ok(!ev.some((e) => e.t === 'crystal' && e.kind === 'bc'), 'drop_check_cnt 0 drops no BC');
  assert.equal(hero.bc, 0.5, '16 BC - 15.5 BC leaves 50 gauge points');
  // Setup keeps an explicit drop_check_cnt of 0 (unit 750216's BB has 0, the unit has 3).
  const [p] = await buildParty([{ user_unit_id: 1, unit_id: 750216, unit_lvl: 1, exp: 0, base_hp: 1000, add_hp: 0, ext_hp: 0, base_atk: 300, add_atk: 0, ext_atk: 0,
    base_def: 100, add_def: 0, ext_def: 0, base_rec: 100, add_rec: 0, ext_rec: 0, bb_id: '', bb_lvl: 1, sbb_id: '', sbb_lvl: 0, leader_skill_id: 0, unit_type_id: 1, is_new: '0' }]);
  assert.equal(p!.burst?.dropChecks, 0);
});

test('#10 zel/karma slices use the original drop count', () => {
  const hero = f({ key: 'p0', dropChecks: 0, atk: 1 });
  const foe = f({ key: 'w0e0', side: 'enemy', hp: 1e9, maxHp: 1e9, def: 0, zel: 100, karma: 50, zelDrops: 2, karmaDrops: 2, minAct: 0, maxAct: 0 });
  const b = new Battle([hero], [[foe]], 3);
  b.start();
  const zels: number[] = [];
  const karmas: number[] = [];
  for (let i = 0; i < 300 && (foe.zelDrops! > 0 || foe.karmaDrops! > 0); i++) {
    for (const e of b.playTurn([{ key: 'p0', action: 'attack' }])) {
      if (e.t === 'drops') { if (e.zel) zels.push(e.zel); if (e.karma) karmas.push(e.karma); }
    }
  }
  assert.deepEqual(zels, [50, 50]);
  assert.deepEqual(karmas, [25, 25]);
  assert.equal(b.result.zel, 100);
});

test('#11 invalid frame and position strings fall back instead of NaN', () => {
  assert.deepEqual(parseHits('bad:100'), [{ frame: 0, pct: 100 }]);
  assert.deepEqual(parseHits('bad:100,10:50'), [{ frame: 10, pct: 50 }]);
  assert.deepEqual(parseHits('10:bad'), [{ frame: 0, pct: 100 }]);
  const [w] = buildWaves(mission([monster(1)], [{ id: 1, pos: 'bad:300' }, { id: 1, pos: '120:' }, { id: 1, pos: '' }]));
  assert.deepEqual(w!.map((e) => e.pos), [{ x: 200, y: 300 }, { x: 120, y: 300 }, { x: 200, y: 300 }]);
});

test('monster AI: a skill row casts the monster skill with the sides swapped, then plain attacks', async () => {
  const { MonsterAi } = await import('../src/battle/ai.ts');
  // Skill 1 = proc 2 (heal all allies); AI: heal once while hurt, otherwise attack.
  const heal = { id: 7, name: 'Mend', cost: 0, procs: [{ id: 2, params: [100, 100, 0, 0] }], hits: [{ frame: 0, pct: 100 }], targetAll: false, element: 1 };
  const ai = new MonsterAi([
    { p: 1, c: 100, t: 1, s: 'random', sc: [['skill', 1], ['hp_pr_under', 90], ['limited_act', 1]], pc: [], a: ['skill', [], 1] },
    { p: 2, c: 100, t: 2, s: 'random', sc: [], pc: [], a: ['attack', [], 1] },
  ]);
  const foe = f({ key: 'w0e0', side: 'enemy', maxHp: 1000, hp: 400, ai, skills: [heal], minAct: 1, maxAct: 1 });
  const hero = f({ key: 'p0', maxHp: 100000, hp: 100000, def: 1000, atk: 1 });
  const b = new Battle([hero], [[foe]], 5);
  const first = b.endPlayerPhase();
  assert.ok(first.some((e) => e.t === 'heal' && e.target === 'w0e0'), 'the monster healed itself with its skill');
  assert.ok(foe.hp > 400);
  const second = b.endPlayerPhase();
  assert.ok(second.some((e) => e.t === 'hit' && e.actor === 'w0e0'), 'then it attacks (the skill row is limited to one use)');
});

test('monster AI: act budget comes from min/max act and act_rate', async () => {
  const { MonsterAi } = await import('../src/battle/ai.ts');
  const ai = new MonsterAi([]);
  const foe = f({ key: 'w0e0', side: 'enemy', ai, minAct: 2, maxAct: 2 });
  const hero = f({ key: 'p0', maxHp: 1e6, hp: 1e6, def: 1e6 });
  const hits = new Battle([hero], [[foe]], 3).endPlayerPhase().filter((e) => e.t === 'attack' && e.actor === 'w0e0');
  assert.equal(hits.length, 2);
});
