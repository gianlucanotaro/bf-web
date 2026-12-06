import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MonsterAi, searchTarget, type AiRow } from '../src/battle/ai.ts';

const row = (p: number, c: number, a: AiRow['a'], sc: AiRow['sc'] = [], t = 2, s = 'random', pc: AiRow['pc'] = []): AiRow => ({ p, c, t, s, sc, pc, a });
const env = (over: Partial<{ hpPct: number; opposing: Set<string> }> = {}) => ({ hpPct: 100, opposing: new Set<string>(), random: () => 0, ...over });

test('no row passing is a plain attack; budget decides how many actions', () => {
  const ai = new MonsterAi([row(1, 100, ['skill', [], 1], [['hp_pr_under', 10]])]);
  assert.deepEqual(ai.turn(1, 2, env()).map(d => d.type), ['attack', 'attack']);
});

test('a skill row names its slot and obeys limited_act', () => {
  const ai = new MonsterAi([row(1, 100, ['skill', [], 1], [['skill', 2], ['limited_act', 1]]), row(2, 100, ['attack', [], 1])]);
  assert.deepEqual(ai.turn(1, 1, env()).map(d => [d.type, d.skill]), [['skill', 2]]);
  assert.deepEqual(ai.turn(2, 1, env()).map(d => [d.type, d.skill]), [['attack', undefined]]);
});

test('actbetween fires every Nth turn; hp conditions read the HP percent', () => {
  const ai = new MonsterAi([row(1, 100, ['skill', [], 1], [['actbetween', 3], ['skill', 1]]), row(2, 100, ['skill', [], 1], [['hp_pr_under', 50], ['skill', 2]]), row(3, 100, ['attack', [], 1])]);
  assert.equal(ai.turn(3, 1, env())[0]!.skill, 1);
  assert.equal(ai.turn(1, 1, env({ hpPct: 40 }))[0]!.skill, 2);
  assert.equal(ai.turn(1, 1, env())[0]!.type, 'attack');
});

test('percent rolls: a failed roll moves to the next row', () => {
  const ai = new MonsterAi([row(1, 30, ['skill', [], 1], [['skill', 1]]), row(2, 100, ['attack', [], 1])]);
  assert.equal(ai.turn(1, 1, { ...env(), random: () => 0.5 })[0]!.type, 'attack');
  assert.equal(new MonsterAi([row(1, 30, ['skill', [], 1], [['skill', 1]])]).turn(1, 1, { ...env(), random: () => 0.1 })[0]!.type, 'skill');
});

test('flags: set on select, tested by flg_on / flg_off', () => {
  const ai = new MonsterAi([row(1, 100, ['skill', [1, 1], 1], [['skill', 1], ['flg_off', 1]]), row(2, 100, ['skill', [], 1], [['skill', 2], ['flg_on', 1]])]);
  assert.equal(ai.turn(1, 1, env())[0]!.skill, 1);
  assert.equal(ai.turn(2, 1, env())[0]!.skill, 2);
});

test('free actions do not use the budget and turn_end stops the turn', () => {
  const free = new MonsterAi([row(1, 100, ['skill', [], 0], [['skill', 1], ['turn_limited_act', 1]]), row(2, 100, ['attack', [], 1])]);
  assert.deepEqual(free.turn(1, 1, env()).map(d => d.type), ['skill', 'attack']);
  const end = new MonsterAi([row(1, 100, ['turn_end', [], 1])]);
  assert.deepEqual(end.turn(1, 5, env()).map(d => d.type), ['turn_end']);
});

test('party conditions read the opposing last-action set', () => {
  const ai = new MonsterAi([row(1, 100, ['skill', [], 1], [['skill', 1]], 2, 'random', [['ubb_use', 5, 'non']]), row(2, 100, ['attack', [], 1])]);
  assert.equal(ai.turn(1, 1, env())[0]!.type, 'attack');
  assert.equal(ai.turn(1, 1, env({ opposing: new Set(['ubb_use']) }))[0]!.type, 'skill');
});

test('searchTarget picks by term', () => {
  const unit = (hp: number, atk: number, element = 1, bc = 0) => ({ hp, maxHp: 100, atk, def: 10, element, bc, cost: 10, ailed: false });
  const pool = [unit(80, 5), unit(20, 50), unit(60, 20, 3, 10)];
  assert.equal(searchTarget('hp_min', pool, 1, () => 0), 1);
  assert.equal(searchTarget('hp_max', pool, 1, () => 0), 0);
  assert.equal(searchTarget('atk_max', pool, 1, () => 0), 1);
  assert.equal(searchTarget('weakness', pool, 1, () => 0), 2); // fire beats earth
  assert.equal(searchTarget('bb_100pr', pool, 1, () => 0), 2);
  assert.equal(searchTarget('hp_50pr_under', pool, 1, () => 0), 1);
  assert.equal(searchTarget('random', [], 1, () => 0), -1);
});
