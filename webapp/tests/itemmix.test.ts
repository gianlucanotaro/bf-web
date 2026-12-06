import assert from 'node:assert/strict';
import test from 'node:test';
import { canMix, maxMix, mixCards, mixCsv, parseMaterials, stockOf } from '../src/screens/itemmix/viewModel.ts';

const r = (id: number, item_id: number, materials: string, karma = 0) => ({ id, item_id, item_count: 1, karma, materials });
test('materials parse strictly', () => {
  assert.deepEqual(parseMaterials('800010:1,800011:2'), [{ item: 800010, need: 1 }, { item: 800011, need: 2 }]);
  assert.deepEqual(parseMaterials(''), []);
  for (const bad of ['1', '1:0', 'a:1', '1:1:1', '1:1,,2:1']) assert.equal(parseMaterials(bad), undefined, bad);
});
test('only permitted recipes with usable materials show, filtered by result', () => {
  const cards = mixCards([r(3, 5, '1:1'), r(1, 6, '2:1'), r(2, 7, 'bad'), r(4, 8, '1:1')], new Set([1, 2, 3]), item => item !== 6);
  assert.deepEqual(cards.map(c => c.recipe.id), [3]);
});
test('canMix / maxMix respect materials and karma', () => {
  const card = mixCards([r(1, 5, '10:2,11:1', 100)], new Set([1]), () => true)[0]!;
  const stock = stockOf([{ item_id: 10, item_num: 7 }, { item_id: 11, item_num: 9 }, { item_id: 10, item_num: 1 }]);
  assert.equal(canMix(card, stock, 250), true);
  assert.equal(canMix(card, stock, 99), false);
  assert.equal(canMix(card, stock, 1000, 5), false);
  assert.equal(maxMix(card, stock, 1000), 4);
  assert.equal(maxMix(card, stock, 250), 2);
  assert.equal(mixCsv(1, 3), '1:3');
});
