import assert from 'node:assert/strict';
import { test } from 'node:test';
import { burstPages, evolutionPath, expProgress, skillId, unitStats, unitTypeName } from '../src/screens/unitdetail/viewModel.ts';

const pattern = [
  { id: 10, lv: 1, need_exp: 0 }, { id: 10, lv: 2, need_exp: 15 }, { id: 10, lv: 3, need_exp: 30 },
  { id: 11, lv: 2, need_exp: 999 },
];

test('exp: need_exp is the step into a level; remaining counts from the cumulative floor', () => {
  assert.deepEqual(expProgress(pattern, 10, 1, 3, 0), { next: 15, ratio: 0, max: false });
  assert.deepEqual(expProgress(pattern, 10, 2, 3, 15 + 6), { next: 24, ratio: 0.2, max: false });
  assert.deepEqual(expProgress(pattern, 10, 3, 3, 45), { next: 0, ratio: 1, max: true });
});

test('evolution path walks down to the base and up to the last form', () => {
  const evo = [{ unit_id: 1, evo_unit_id: 2 }, { unit_id: 2, evo_unit_id: 3 }, { unit_id: 9, evo_unit_id: 0 }];
  assert.deepEqual(evolutionPath(evo, 2), [1, 2, 3]);
  assert.deepEqual(evolutionPath(evo, 3), [1, 2, 3]);
  assert.deepEqual(evolutionPath(evo, 7), [7]);
  assert.deepEqual(evolutionPath([{ unit_id: 1, evo_unit_id: 2 }, { unit_id: 2, evo_unit_id: 1 }], 1).length, 2);
});

test('stats add base and add, keep ext apart; skill ids and pages', () => {
  const z = { base_hp: 100, add_hp: 5, ext_hp: 7, base_atk: 1, add_atk: 0, ext_atk: 0, base_def: 2, add_def: 0, ext_def: 0, base_rec: 3, add_rec: 1, ext_rec: 0 };
  assert.deepEqual(unitStats(z).hp, { base: 105, ext: 7 });
  assert.deepEqual(unitStats(z).rec, { base: 4, ext: 0 });
  assert.equal(skillId('0', 42), 42);
  assert.equal(skillId('110017'), 110017);
  assert.deepEqual(burstPages({ bb: 1, sbb: 0, ubb: 0 }), ['bb']);
  assert.deepEqual(burstPages({ bb: 1, sbb: 2, ubb: 3 }), ['bb', 'sbb', 'ubb']);
  assert.equal(unitTypeName(4), 'Guardian');
});
