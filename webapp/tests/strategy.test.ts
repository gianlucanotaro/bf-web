import assert from 'node:assert/strict';
import test from 'node:test';
import type { Fighter, LeaderPassive } from '../src/battle/engine.ts';
import { StrategyBattle, strategyRulesForMission } from '../src/battle/strategy.ts';
import { strategyDeckFromRows, strategyDeckRows } from '../src/game/services/trial.ts';

const rules = strategyRulesForMission(2100004)!;
const fighter = (key: string, tweaks: Partial<Fighter> = {}): Fighter => ({
  key, side: 'player', name: key, unitId: 1, element: 1, hp: 100, maxHp: 100,
  atk: 25, def: 0, rec: 0, hits: [{ frame: 0, pct: 100 }], dropChecks: 0, bc: 0,
  buffs: { atk: 0, def: 0, rec: 0, crit: 0, turns: 0 }, ...tweaks,
});
const enemy = (key: string, tweaks: Partial<Fighter> = {}) => fighter(key, { side: 'enemy', minAct: 0, ...tweaks });
const skill: NonNullable<Fighter['burst']> = { id: 1, name: 'BB', cost: 20, procs: [], hits: [{ frame: 0, pct: 100 }], targetAll: false, element: 1 };

test('Strategy mission rules and deck 99 reserve slot offset', () => {
  assert.deepEqual(rules, {
    maxReserves: 8, maxHelpers: 3, restTurns: 3, hpRecoveryPct: 10, bbRecoveryPct: 5, leaderChangeWaves: [2],
  });
  assert.equal(strategyRulesForMission(2000000), undefined);
  const deck = { main: ['11', '9007199254740993'], reserves: ['3', '7'] };
  const rows = strategyDeckRows(deck, rules.maxReserves);
  assert.deepEqual(rows.map(({ deck_num, disp_order, member_type }) => [deck_num, disp_order, member_type]),
    [[99, 0, 0], [99, 1, 1], [99, 5, 2], [99, 6, 2]]);
  assert.deepEqual(strategyDeckFromRows([{ ...rows[0]!, deck_num: 0 }, ...rows.reverse()]), deck);
  assert.throws(() => strategyDeckRows({ ...deck, reserves: ['11'] }, rules.maxReserves), /Invalid Strategy Zone deck/);
  assert.throws(() => strategyDeckRows(deck, 1), /Invalid Strategy Zone deck/);
});

test('swap preserves identity, clears transient state, and rests with capped HP and BB recovery', () => {
  const main = fighter('main', { hp: 89, bc: 28, burst: skill, sbb: { ...skill, cost: 10 },
    buffs: { atk: 50, turns: 3 }, ailments: { 5: 3 }, effects: { mitigation: { value: 50, turns: 3 } } });
  const reserve = fighter('reserve');
  const battle = new StrategyBattle({ main: [main], reserves: [reserve] }, [[enemy('enemy')]], rules, 1);
  const field = battle.party;
  assert.deepEqual(battle.swap('main', 'reserve'), [{ t: 'strategySwap', outgoing: 'main', incoming: 'reserve', slot: 0 }]);
  assert.equal(battle.party, field);
  assert.equal(field[0], reserve);
  assert.deepEqual([main.hp, main.bc, battle.restTurnsLeft('main')], [89, 28, 3]);
  assert.equal(main.buffs.atk, 0);
  assert.equal(main.ailments, undefined);
  assert.equal(main.effects, undefined);
  assert.equal(battle.canAct(main), false);
  assert.deepEqual(battle.swap('reserve', 'main'), []);
  battle.endPlayerPhase();
  assert.deepEqual([main.hp, main.bc, battle.restTurnsLeft('main')], [99, 29.5, 2]);
  battle.endPlayerPhase();
  assert.deepEqual([main.hp, main.bc, battle.restTurnsLeft('main')], [100, 30, 1]);
  battle.endPlayerPhase();
  assert.equal(battle.restTurnsLeft('main'), 0);
  battle.act('reserve', 'guard');
  assert.equal(battle.canSwap('reserve', 'main'), false);
  battle.endPlayerPhase();
  assert.equal(battle.swap('reserve', 'main').length, 1);
  assert.deepEqual([main.hp, main.bc], [100, 30]);
});

test('a wipe pauses for a ready reserve and keeps the enemy and wave, then loses when none qualifies', () => {
  const main = fighter('main', { hp: 1 });
  const reserve = fighter('reserve', { hp: 1 });
  const ko = fighter('ko', { hp: 0 });
  const foe = enemy('boss', { hp: 73, atk: 200, minAct: 1 });
  const battle = new StrategyBattle({ main: [main], reserves: [reserve, ko] }, [[foe]], rules, 1);
  const events = battle.endPlayerPhase();
  assert.ok(events.some(e => e.t === 'death'));
  assert.ok(!events.some(e => e.t === 'end' || e.t === 'squad'));
  assert.equal(battle.needsReserve, true);
  assert.deepEqual(battle.endPlayerPhase(), []);
  assert.deepEqual(battle.swap('main', 'ko'), []);
  assert.equal(battle.swap('main', 'reserve').length, 1);
  assert.equal(battle.needsReserve, false);
  assert.deepEqual([battle.turn, battle.wave, foe.hp, ko.hp], [2, 0, 73, 0]);
  assert.deepEqual(battle.endPlayerPhase().at(-1), { t: 'end', win: false });
});

test('a wiped field loses while the only living reserve still needs rest', () => {
  const battle = new StrategyBattle({ main: [fighter('main')], reserves: [fighter('reserve', { hp: 1 })] },
    [[enemy('enemy', { atk: 200, minAct: 1 })]], rules, 1);
  battle.swap('main', 'reserve');
  assert.deepEqual(battle.endPlayerPhase().at(-1), { t: 'end', win: false });
  assert.equal(battle.restTurnsLeft('main'), 2);
  assert.deepEqual(battle.swap('reserve', 'main'), []);
});

test('party extra skills follow deployment while a reserve keeps its personal extra skill', () => {
  const main = fighter('main');
  const reserve = fighter('reserve', {
    extraPassiveSource: {
      sbbLevel: 0, unitType: 1, sphereIds: [], sphereTypes: [],
      skills: [{ id: 1, skill_type: 2, process_id: '1,1@1,2', process_param: '10@25', term_param: '1#0,0@1#0,0' }],
    },
  });
  const battle = new StrategyBattle({ main: [main], reserves: [reserve] }, [[enemy('enemy')]], rules, 1);
  assert.deepEqual([main.ls?.atk, reserve.ls?.atk], [undefined, 10]);
  battle.swap('main', 'reserve');
  assert.deepEqual([main.ls?.atk, reserve.ls?.atk], [25, 35]);
});

test('helper swaps stay in the helper slot and leader changes are distinct from lineup swaps', () => {
  const passive = (hp: number): LeaderPassive => ({ hp, atk: 0, def: 0, rec: 0, crit: 0, elements: [] });
  const main = fighter('main', { leaderPassives: [passive(25)], atk: 300, burst: skill, bc: 7 });
  const helper = fighter('helper', { leaderPassives: [passive(10)] });
  const reserve = fighter('reserve', { leaderPassives: [passive(50)] });
  const sub = fighter('sub', { leaderPassives: [passive(20)] });
  const battle = new StrategyBattle({ main: [main], reserves: [reserve], helpers: [helper, sub] },
    [[enemy('w0', { hp: 1 })], [enemy('w1', { atk: 500, minAct: 2 })]], rules, 1);
  assert.equal(battle.canChangeLeaders, false);
  assert.deepEqual(battle.swap('helper', 'reserve'), []);
  assert.deepEqual(battle.swap('helper', 'sub'), [{ t: 'strategySwap', outgoing: 'helper', incoming: 'sub', slot: 5 }]);
  assert.equal(battle.helperLeaderKey, 'helper');
  assert.equal(main.maxHp, 135);
  main.hp = 100;
  battle.act('main', 'attack');
  assert.deepEqual([battle.wave, main.hp, main.bc, battle.restTurnsLeft('helper')], [1, 100, 7, 2]);
  assert.equal(battle.changeLeader('own', 'reserve').length, 1);
  assert.equal(battle.changeLeader('helper', 'sub').length, 1);
  assert.deepEqual([main.hp, main.maxHp, main.bc], [135, 170, 7]);
  const events = battle.endPlayerPhase();
  assert.ok(events.some(e => e.t === 'strategyLeaders'));
  assert.equal(reserve.maxHp, 150);
  assert.equal(battle.canChangeLeaders, false);
});
