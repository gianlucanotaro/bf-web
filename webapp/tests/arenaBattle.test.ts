import assert from 'node:assert/strict';
import { test } from 'node:test';
import { codecs, createApi } from '../src/api/generated.ts';
import { ArenaBattle, buildArenaBattle } from '../src/battle/arena.ts';
import { MonsterAi, type AiRow } from '../src/battle/ai.ts';
import type { BurstDef, Fighter } from '../src/battle/engine.ts';
import { encode } from '../src/data/schema.ts';
import { setTableSource } from '../src/data/tables.ts';
import { createArenaService } from '../src/game/services/arena.ts';
import { createStore } from '../src/game/store.ts';

const ai = (action: string, row: Partial<AiRow> = {}) => new MonsterAi([
  { p: 1, c: 100, t: 2, s: 'hp_min', sc: [], pc: [], a: [action, [], 1], ...row },
]);
const skillAi = () => ai('skill', { sc: [['skill', 0]] });
const fighter = (key: string, side: Fighter['side'], over: Partial<Fighter> = {}): Fighter => ({
  key, side, unitId: 101, name: key, element: 1, hp: 5000, maxHp: 5000, atk: 100, def: 0, rec: 0,
  hits: [{ frame: 0, pct: 100 }], dropChecks: 0, bc: 0, buffs: { atk: 0, def: 0, rec: 0, turns: 0 },
  ...over,
});
const burst = (over: Partial<BurstDef> = {}): BurstDef => ({
  id: 90, name: 'Burst', cost: 1, procs: [{ id: 1, params: [0] }],
  hits: [{ frame: 0, pct: 100 }], targetAll: false, element: 1, dropChecks: 0, ...over,
});

test('timeout compares survivors, raw HP, then damage, and awards exact ties to the attacker', () => {
  const judgeOpening = (player: number[], enemy: number[]) => {
    const battle = new ArenaBattle(1, player.map((hp, i) => fighter(`p${i}`, 'player', { hp })),
      enemy.map((hp, i) => fighter(`e${i}`, 'enemy', { hp })), { timeLimitTicks: 0 });
    battle.start();
    assert.equal(battle.result?.timedOut, true);
    assert.deepEqual(battle.result?.flags, { allKnockdown: false, perfect: false });
    return battle.result?.won;
  };
  assert.equal(judgeOpening([1, 1], [5000]), true);
  assert.equal(judgeOpening([5000], [1, 1]), false);
  assert.equal(judgeOpening([200, 0], [100]), true);
  assert.equal(judgeOpening([100], [200, 0]), false);
  assert.equal(judgeOpening([200], [200]), true);

  for (const stronger of ['player', 'enemy'] as const) {
    const make = (side: Fighter['side']) => fighter(side, side, {
      atk: side === stronger ? 1000 : 10,
      effects: { healHit: { value: 100, chance: 100, turns: Infinity } },
    });
    const p = make('player'), e = make('enemy');
    const fight = new ArenaBattle(1, [p], [e], { timeLimitTicks: 90 });
    fight.step();
    assert.equal(fight.phase, 'enemy');
    assert.equal(fight.remainingTicks, 30);
    assert.deepEqual(fight.step().at(-1), { t: 'end', win: stronger === 'player' });
    assert.equal(p.hp, e.hp);
    assert.equal(fight.result?.sideTurns, 2);
    assert.equal(fight.result?.elapsedTicks, 90);
    assert.equal(fight.result?.timedOut, true);
    assert.ok(fight.result!.counters[stronger].totalDamage > fight.result!.counters[stronger === 'player' ? 'enemy' : 'player'].totalDamage);
    assert.deepEqual(fight.step(), []);
    assert.deepEqual(fight.surrender(), []);
  }
});

test('both sides share spark, crit, crystal, BB and SBB rules and replay deterministically', () => {
  const play = () => {
    const make = (side: Fighter['side'], i: number) => fighter(`${side}${i}`, side, {
      hp: i === 0 ? 40_000 : 50_000, maxHp: 50_000, burst: burst(), sbb: burst(),
      ls: { atk: 0, def: 0, rec: 0, crit: 100 },
      dropChecks: 4, effects: { bcDrop: { value: 100, turns: Infinity }, hcDrop: { value: 100, turns: Infinity } },
    });
    const party = [make('player', 0), make('player', 1)], rivals = [make('enemy', 0), make('enemy', 1)];
    // The first attack charges a single ally, which can influence that ally's choice later in the turn.
    // Turn one forces normal attacks so both sides take a matched set of crystal rolls.
    for (const f of [...party, ...rivals]) f.ai = new MonsterAi([
      { p: 1, c: 100, t: 2, s: 'random', sc: [['skill', 0], ['act', 2]], pc: [], a: ['skill', [], 1] },
      { p: 2, c: 100, t: 2, s: 'hp_min', sc: [], pc: [], a: ['attack', [], 1] },
    ]);
    const match = new ArenaBattle(88, party, rivals, { seed: 42, timeLimitTicks: 4 * 60 });
    const phases = [match.start(), match.step(), match.step(), match.step(), match.step()];
    for (const [side, offset] of [['player', 1], ['enemy', 2]] as const) {
      const opening = phases[offset]!;
      const followup = phases[offset + 2]!;
      const hits = opening.filter(event => event.t === 'hit');
      assert.equal(hits.length, 2);
      assert.ok(hits.every(event => event.actor.startsWith(side) && event.crit));
      assert.equal(hits[1]!.spark, true);
      assert.ok(opening.filter(e => e.t === 'crystal').every(e => e.to.startsWith(side)));
      assert.ok(followup.some(e => e.t === 'skill' && e.actor.startsWith(side) && e.tier === 'sbb'));
      const counters = match.result!.counters[side];
      assert.ok(counters.bcCollected >= 8);
      assert.ok(counters.hcCollected >= 2);
      assert.ok(counters.maxTurnSparks >= 1);
    }
    assert.equal(match.result!.stats.max_turn_spark, String(match.result!.counters.player.maxTurnSparks));
    return { phases, result: match.result };
  };
  assert.deepEqual(play(), play());
});

test('Arena AI gates a heal on the selected ally pool and the row probability', () => {
  for (const [hp, chance, casts] of [[50, 100, true], [5000, 100, false], [50, 0, false]] as const) {
    const p = fighter('p', 'player', { ai: ai('wait') });
    const rival = fighter('rival', 'enemy', {
      hp, bc: 1, burst: burst({ procs: [{ id: 2, params: [100, 100] }] }),
      ai: ai('skill', { sc: [['skill', 0]], t: 1, s: 'hp_50pr_under', c: chance }),
    });
    const battle = new ArenaBattle(1, [p], [rival]);
    battle.step();
    const events = battle.step();
    assert.equal(events.some(e => e.t === 'skill' && e.tier === 'bb'), casts);
    assert.equal(events.some(e => e.t === 'heal' && e.target === 'rival'), casts);
    assert.equal(rival.bc, casts ? 0 : 1);
  }
});

test('defeating all rivals on the final turn settles a perfect win and encodes BattleEnd', async () => {
  const p = fighter('p', 'player', { ai: skillAi(), bc: 1, burst: burst(), sbb: burst({ cost: 2 }) });
  const q = fighter('q', 'player', {
    ai: skillAi(), bc: 3, burst: burst(),
    sbb: burst({ cost: 2, targetAll: true, hits: [{ frame: 0, pct: 50 }, { frame: 6, pct: 50 }] }),
  });
  const e = (key: string, hp: number, unitId: number) => fighter(key, 'enemy', { hp, unitId });
  const match = new ArenaBattle(101, [p, q], [e('e0', 1, 301), e('e1', 2, 302), e('e2', 3, 302)],
    { timeLimitTicks: 60 });
  const phase = match.step();
  assert.deepEqual(phase.filter(x => x.t === 'skill').map(x => x.tier), ['bb', 'sbb']);
  assert.deepEqual(phase.at(-1), { t: 'end', win: true });
  const result = match.result!;
  const damage = phase.filter(x => x.t === 'hit').reduce((sum, hit) => sum + hit.dmg, 0);
  const hc = phase.filter(x => x.t === 'crystal' && x.kind === 'hc').length;
  assert.equal(result.timedOut, false);
  assert.deepEqual(result.flags, { allKnockdown: true, perfect: true });
  assert.deepEqual(result.survivors, { player: 2, enemy: 0 });
  assert.equal(result.counters.player.multiKillCount, 3);
  assert.equal(result.counters.player.maxMultiKillCount, 3);
  assert.equal(result.counters.player.totalDamage, damage);
  assert.deepEqual(result.stats, {
    b_crystal_cnt: '0', h_crystal_cnt: String(hc), max_turn_damage: String(damage), max_turn_spark: '0',
    defeat_unit_cnt: '3', defeated_unit_ids: '302,301,302', perfect: '1', overkill_count: '2',
    bb_knockdown_count: '3', bb_kill_count: '1', sbb_kill_count: '2', ubb_kill_count: '0',
  });
  const calls: unknown[] = [];
  const store = createStore();
  const api = createApi({
    async call(name, body) {
      calls.push([name, body]);
      return codecs.ArenaBattleEndResp.encode({
        result: [], rewards: [], arena_info: [], arena_archive: [], team_info: [{}],
      });
    },
  }, store.applyResponse);
  await createArenaService(() => api, () => ({ gumi_live_userid: 'guest' }), store).battleEnd(result);
  assert.deepEqual(calls, [['ArenaBattleEndRequest', {
    IKqx1Cn9: [{ iN7buP2h: 'guest' }],
    yTEvm85f: [{
      xL0p2MkY: '101', '3pAQY5KW': '1', hoG2ieT5: '0', '6PLsn8xo': String(hc), '5NRJQ1LU': String(damage),
      XP06YWdT: '0', mFID53JZ: '3', sQ2aMk8B: '302,301,302', s92RgSwp: '1', Wnc6A31E: '2',
      XRoD9Hg7: '3', GRCVD1i8: '1', Uy15wSJd: '2', EfwspXXo: '0',
    }],
  }]]);
  assert.deepEqual(match.step(), []);
});

test('surrender preserves the battle ID and produces a loss without spending a side turn', () => {
  const match = new ArenaBattle(7, [fighter('p', 'player')], [fighter('e', 'enemy')]);
  assert.deepEqual(match.surrender(), [{ t: 'end', win: false }]);
  assert.equal(match.result?.battleId, 7);
  assert.equal(match.result?.won, false);
  assert.equal(match.result?.surrendered, true);
  assert.equal(match.result?.timedOut, false);
  assert.equal(match.result?.sideTurns, 0);
  assert.deepEqual(match.result?.flags, { allKnockdown: false, perfect: false });
});

test('a rival squad wipe of the attacker settles as a loss before timeout', () => {
  const attacker = fighter('p', 'player', { hp: 1, ai: ai('wait') });
  const rival = fighter('e', 'enemy', { ai: skillAi(), bc: 1, burst: burst() });
  const match = new ArenaBattle(8, [attacker], [rival], { timeLimitTicks: 120 });
  assert.equal(match.timeLimitTicks, 120);
  match.step();
  assert.deepEqual(match.step().at(-1), { t: 'end', win: false });
  assert.equal(match.result?.timedOut, false);
  assert.equal(match.result?.counters.enemy.bbKills, 1);
  assert.equal(match.result?.stats.defeat_unit_cnt, '0');
  assert.deepEqual(match.result?.flags, { allKnockdown: false, perfect: false });
});

test('BattleStart joins snapshot units, applies both leaders and equipment, and uses wire AI priorities', async () => {
  const table = (schema: string, rows: Record<string, unknown>[]) => rows.map(row => encode(row, schema));
  const tables = {
    F_UNIT_MST: table('UnitMst', [
      { id: 101, ai_id: 110, unit_name: 'Local hero', element: 1, leader_skill_id: 11 },
      { id: 201, ai_id: 160, unit_name: 'Rival member', element: 1 },
      { id: 202, ai_id: 150, unit_name: 'Rival leader', element: 1, leader_skill_id: 12 },
    ]),
    F_SKILL_MST: table('SkillMst', [90, 91].map(id => ({
      id, skill_name: 'Burst', target_area: '2', target_type: '2', process_id: '1', damage_frame: '0:100',
    }))),
    F_SKILL_LEVEL_MST: table('SkillLevelMst', [
      { skill_id: 90, level_info: '1:400:0|2:300:25' }, { skill_id: 91, level_info: '1:500:0|3:800:50' },
    ]),
    F_LEADER_SKILL_MST: table('LeaderSkillMst', [
      { leader_skill_id: 11, process_id: '1', process_param: '20,0,0,0,0' },
      { leader_skill_id: 12, process_id: '1', process_param: '0,0,0,0,100' },
    ]),
    F_EXTRA_PASSIVE_SKILL_MST: table('ExtraPassiveSkillMst', [
      { id: 7, skill_type: 2, term_param: '1#1,27%1,28', process_id: '1,1', process_param: '25' },
      { id: 8, skill_type: 2, term_param: '', process_id: '1,1', process_param: '0,15' },
    ]),
    F_ITEM_MST: table('ItemMst', [
      { id: 27, item_type: 3, skill_type: '1,1', passive_skill_info: '10' },
      { id: 28, item_type: 3, skill_type: '1,1', passive_skill_info: '0,0,30' },
    ]),
  };
  setTableSource(async url => {
    if (url.endsWith('index.json')) return Object.fromEntries(Object.keys(tables).map(key => [key, { file: key }]));
    const table = url.split('/').at(-1)! as keyof typeof tables;
    assert.ok(tables[table]);
    return { rows: tables[table] };
  });

  const row = (id: number, master: number) => ({
    P_USER_UNIT_ID: String(id), P_UNIT_ID: String(master), P_UNIT_TYPE_ID: '3', P_LV: '7',
    P_HP: '1000', P_ADD_HP: '10', P_EXT_HP: '50',
    P_ATK: '100', P_ADD_ATK: '10', P_EXT_ATK: '20',
    P_DEF: '50', P_ADD_DEF: '5', P_EXT_DEF: '3',
    P_HEL: '20', P_ADD_HEL: '10', P_EXT_HEL: '5',
    P_SKILL_ID: '90', P_SKILL_LV: '2', P_EXTRA_SKILL_ID: '91', P_EXTRA_SKILL_LV: '3',
    P_EXTRA_PASSIVE_SKILL_ID: '7', P_EXTRA_PASSIVE_SKILL_ID2: '8', P_EQP_ITEM_ID: '27', P_EQP_ITEM_ID2: '28',
  });
  const member = (id: number, slot: number, leader = false) =>
    ({ P_USER_UNIT_ID: String(id), P_DISPORDER: String(slot), P_MEMBER_TYPE: leader ? '0' : '1' });
  const wireAi = (id: number, priority: number, action: string, conditions = 'non:0@') => ({
    ai_id: id, priority, name: '', conditions: '0:non:non:non@#' + conditions,
    act_target: 2, search_term: 'random', action: action + '@-1,-1,@1@0@0', percent: 100,
  });
  const start = {
    enemy_info: [{
      user_id: 'rival', battle_id: 7, rule: 0, friend_message: '', team: '{"P_LV":"20"}',
      party: JSON.stringify([member(20, 3, true), member(99, 2), member(19, 0)]),
      units: JSON.stringify([row(20, 202), row(19, 201), row(99, 999)]),
    }],
    ais: [
      wireAi(110, 1, 'guard'), wireAi(150, 2, 'guard'), wireAi(150, 1, 'skill', 'skill:0@'),
    ],
  };
  const local = [{
    user_unit_id: 1, unit_id: 101, unit_type_id: 1, unit_lvl: 1, exp: 0, is_new: '0', leader_skill_id: 0,
    base_hp: 5000, add_hp: 0, ext_hp: 0, base_atk: 50, add_atk: 0, ext_atk: 0,
    base_def: 0, add_def: 0, ext_def: 0, base_rec: 0, add_rec: 0, ext_rec: 0,
    bb_id: '', bb_lvl: 0, sbb_id: '', sbb_lvl: 0,
  }];
  const match = await buildArenaBattle(start, local);
  const [first, leader] = match.rivals;
  assert.deepEqual(match.rivals.map(f => [f.slot, f.unitId, f.side, f.maxHp]), [[0, 201, 'enemy', 2120], [3, 202, 'enemy', 2120]]);
  assert.ok(first && leader);
  assert.deepEqual([first.atk, first.def, first.rec], [130, 58, 35]);
  assert.deepEqual(first.ls, { atk: 35, def: 15, rec: 30, crit: 0 });
  assert.deepEqual(match.party[0]?.ls, { atk: 20, def: 0, rec: 0, crit: 0 });
  assert.deepEqual([leader.burst?.id, leader.burst?.cost, leader.burst?.procs[0]?.params], [90, 3, [25]]);
  assert.deepEqual([leader.sbb?.id, leader.sbb?.cost, leader.sbb?.procs[0]?.params], [91, 8, [50]]);
  assert.deepEqual(match.step().filter(e => e.t === 'guard'), [{ t: 'guard', target: 'p0' }]);
  leader.bc = 11;
  const rivalTurn = match.step();
  assert.ok(rivalTurn.some(e => e.t === 'attack' && e.actor === first.key));
  assert.ok(rivalTurn.some(e => e.t === 'skill' && e.actor === leader.key && e.tier === 'sbb'));

  const restart = await buildArenaBattle({ ...start, party_info: [{
    party: JSON.stringify([member(1, 2, true)]), units: JSON.stringify([row(1, 101)]),
  }] }, []);
  assert.deepEqual(restart.party.map(f => [f.slot, f.unitId, f.side, f.maxHp]), [[2, 101, 'player', 1060]]);
  await assert.rejects(buildArenaBattle({
    ...start, enemy_info: [{ ...start.enemy_info[0]!, units: '{' }],
  }, local), /invalid units JSON/);
});
