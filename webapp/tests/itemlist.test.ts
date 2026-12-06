import assert from 'node:assert/strict';
import test from 'node:test';
import { clampCount, sellEntries, sellTotal, stacks, type ItemMstRow } from '../src/screens/itemlist/viewModel.ts';

const m = (id: number, type: number, price = 10): [number, ItemMstRow] => [id, { id, name: `i${id}`, thumbnail: '', item_type: type, sell_price: price, description: '' }];
const mst = new Map([m(1, 2, 30), m(2, 1, 5), m(3, 3, 500)]);
const rows = [{ instance_id: 9, item_id: 1, item_num: 2 }, { instance_id: 4, item_id: 1, item_num: 3 }, { instance_id: 5, item_id: 2, item_num: 7 }, { instance_id: 6, item_id: 3, item_num: 1 }, { instance_id: 7, item_id: 2, item_num: 0 }];

test('stacks group by item, hide spheres and empty rows, order rows by id', () => {
  const s = stacks(rows, mst);
  assert.deepEqual(s.map(x => [x.item, x.total]), [[1, 5], [2, 7]]);
  assert.deepEqual(s[0]!.rows.map(r => r.instance_id), [4, 9]);
});
test('selling takes counts across rows in order and totals the price', () => {
  const s = stacks(rows, mst);
  const marks = new Map([[1, 4], [2, 1]]);
  assert.deepEqual(sellEntries(marks, s), [{ instance_id: 4, item_num: 3 }, { instance_id: 9, item_num: 1 }, { instance_id: 5, item_num: 1 }]);
  assert.equal(sellTotal(marks, mst), 4 * 30 + 5);
  assert.deepEqual(sellEntries(new Map([[1, 99]]), s).reduce((t, e) => t + e.item_num, 0), 5);
});
test('clampCount stays within the stack', () => {
  const s = stacks(rows, mst)[0]!;
  assert.deepEqual([clampCount(-3, s), clampCount(2.9, s), clampCount(99, s), clampCount(NaN, s)], [0, 2, 5, 0]);
});

import { lockedItems, sellable, toggleLock } from '../src/screens/itemlist/viewModel.ts';
import { itemView, viewStacks } from '../src/screens/itemlist/sortFilter.ts';

test('locked rows are not sellable and toggleLock rewrites the complete lock set', () => {
  const locked = new Set([4]);
  assert.deepEqual(sellable(rows, mst, locked).map(s => [s.item, s.total]), [[1, 2], [2, 7]]);
  assert.deepEqual([...lockedItems(rows, locked)], [1]);
  assert.deepEqual(toggleLock(rows, locked, 1), [{ instance_id: 4, favorite: 1 }, { instance_id: 9, favorite: 1 }]);
  assert.deepEqual(toggleLock(rows, new Set([4, 9, 5]), 1), [{ instance_id: 5, favorite: 1 }]);
});
test('sort and filter apply to stacks', () => {
  const s = stacks(rows, mst);
  itemView.state = { sort: 'price', descending: true, filters: {} };
  assert.deepEqual(viewStacks(s, mst).map(x => x.item), [1, 2]);
  itemView.state = { sort: 'id', descending: false, filters: { kind: ['battle'] } };
  assert.deepEqual(viewStacks(s, mst).map(x => x.item), [2]);
  itemView.state = { sort: 'id', descending: false, filters: {} };
});
