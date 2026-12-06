import assert from 'node:assert/strict';
import test from 'node:test';
import { addItem, changed, fillAll, removeSlot, resetEdit, startEdit, toRequest } from '../src/screens/itemedit/viewModel.ts';

const max = (i: number) => ({ 20000: 10, 20400: 5 } as Record<number, number>)[i] ?? 0;
const start = () => startEdit([{ item_id: 20000, disp_order: 0, item_num: 4 }], new Map([[20000, 20], [20400, 3]]));

test('add tops up an existing slot, then opens a new one', () => {
  let e = addItem(start(), 20000, max);
  assert.deepEqual([e.slots[0]!.count, e.stock.get(20000)], [10, 14]);
  e = addItem(e, 20000, max);
  assert.deepEqual([e.slots[1]!.item, e.slots[1]!.count, e.stock.get(20000)], [20000, 10, 4]);
  e = addItem(e, 20400, max);
  assert.deepEqual([e.slots[2]!.count, e.stock.get(20400)], [3, 0]);
  assert.equal(addItem(e, 20400, max), e);
});
test('unknown or capless items and a full bar change nothing', () => {
  const e = start();
  assert.equal(addItem(e, 99999, max), e);
  const full = startEdit([1, 2, 3, 4, 5].map((n, i) => ({ item_id: 20000 + n, disp_order: i, item_num: 1 })), new Map([[20400, 5]]));
  assert.equal(addItem(full, 20400, max), full);
});
test('remove / reset return stock; fill tops all slots up', () => {
  const e = start();
  assert.equal(removeSlot(e, 0).stock.get(20000), 24);
  assert.deepEqual(toRequest(resetEdit(e)), []);
  assert.equal(fillAll(e, max).slots[0]!.count, 10);
});
test('request lists occupied slots and changed() compares with the saved bar', () => {
  const bar = [{ item_id: 20000, disp_order: 0, item_num: 4 }];
  const e = start();
  assert.deepEqual(toRequest(e), bar);
  assert.equal(changed(e, bar), false);
  assert.equal(changed(addItem(e, 20000, max), bar), true);
});

import { addable } from '../src/screens/itemedit/viewModel.ts';
test('addable reports what an add would move and want limits it', () => {
  const e = start();
  assert.equal(addable(e, 20000, max), 6);
  assert.equal(addItem(e, 20000, max, 2).slots[0]!.count, 6);
  assert.equal(addable(e, 99999, max), 0);
});
