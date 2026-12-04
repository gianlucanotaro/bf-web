import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canSell, sellTotal, toggle } from '../src/screens/sell/viewModel.ts';

test('sellTotal sums sell_price and ignores unknown units', () => {
  const mst = new Map([[1, { id: 1, unit_name: 'a', rarity: 1, sell_price: 100 }], [2, { id: 2, unit_name: 'b', rarity: 1, sell_price: '250' as never }]]);
  assert.equal(sellTotal([1, 2, 3], mst), 350);
});

test('canSell refuses favourites and squad members', () => {
  assert.equal(canSell('1', new Set(['1']), new Set()), false);
  assert.equal(canSell('2', new Set(), new Set(['2'])), false);
  assert.equal(canSell('3', new Set(), new Set()), true);
});

test('toggle adds then removes', () => {
  assert.deepEqual(toggle(['a'], 'b'), ['a', 'b']);
  assert.deepEqual(toggle(['a', 'b'], 'a'), ['b']);
});
