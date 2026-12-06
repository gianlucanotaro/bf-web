import assert from 'node:assert/strict';
import test from 'node:test';
import { costToNext, inject, karmaToNext, maxLevel, recipesAt, unlocked } from '../src/screens/town/viewModel.ts';

// Row karma = the cost of reaching that level: 0, 100, 300.
const levels = [[1, 0], [2, 100], [3, 300]].map(([lv, karma]) => ({ id: 7, lv: lv!, karma: karma!, release_receipe: lv === 2 ? [5, 6] : [] }));
const f = (lv: number, karma: number) => ({ facility_id: 7, lv, karma });

test('inject fills the bar, levels up with remainder, and stops at the top', () => {
  assert.deepEqual(inject(levels, f(1, 0), 60), { state: f(1, 60), spent: 60 });
  assert.deepEqual(inject(levels, f(1, 60), 40), { state: f(2, 0), spent: 40 });
  assert.deepEqual(inject(levels, f(1, 0), 250), { state: f(2, 150), spent: 250 });
  assert.deepEqual(inject(levels, f(1, 0), 10_000), { state: f(3, 0), spent: 100 + 300 });
  assert.deepEqual(inject(levels, f(3, 0), 50), { state: f(3, 0), spent: 0 });
});
test('karmaToNext, costToNext and maxLevel', () => {
  assert.equal(maxLevel(levels, 7), 3);
  assert.equal(karmaToNext(levels, f(1, 30)), 70);
  assert.equal(karmaToNext(levels, f(2, 50)), 250);
  assert.equal(costToNext(levels, f(2, 0)), 300);
  assert.equal(karmaToNext(levels, f(3, 0)), 0);
  assert.deepEqual(recipesAt(levels, 7, 2), [5, 6]);
});
test('a facility needs its mission cleared', () => {
  assert.equal(unlocked({ id: 1, name: 'a', need_mission_id: 0 }, new Set()), true);
  assert.equal(unlocked({ id: 1, name: 'a', need_mission_id: 9 }, new Set()), false);
  assert.equal(unlocked({ id: 1, name: 'a', need_mission_id: 9 }, new Set([9])), true);
});
