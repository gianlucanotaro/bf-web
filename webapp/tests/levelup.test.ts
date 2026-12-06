import assert from 'node:assert/strict';
import { test } from 'node:test';
import { levelUp } from '../src/game/levelUp.ts';

const progression = [0, 20, 40, 70].map((exp, i) => ({ level: i + 1, exp: String(exp) }));
const before = { level: 1, exp: 10, max_action_point: 15 };

test('multi-level gain uses cumulative EXP and progress within the resulting level', () => {
  assert.deepEqual(levelUp(before, { level: 3, exp: 55, max_action_point: 16 }, progression), {
    leveled: true, from: 1, to: 3, expGained: 45, expToNext: 15, expRatio: 0.5, maxEnergyGain: 1,
  });
});

test('EXP gain within a level preserves level and cap', () => {
  assert.deepEqual(levelUp(before, { exp: 15 }, progression), {
    leveled: false, from: 1, to: 1, expGained: 5, expToNext: 5, expRatio: 0.75, maxEnergyGain: 0,
  });
});

test('EXP bar starts empty on the threshold and stays full at the last level', () => {
  assert.equal(levelUp(before, { level: 2, exp: 20 }, progression).expRatio, 0);
  const result = levelUp(before, { level: 4, exp: 80 }, progression);
  assert.equal(result.expToNext, 0);
  assert.equal(result.expRatio, 1);
  assert.equal(levelUp(before, before, []).expRatio, 0);
});
