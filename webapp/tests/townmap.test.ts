import assert from 'node:assert/strict';
import test from 'node:test';
import { afterTap, dropText, nextDrop, parseDrops, tappable } from '../src/screens/town/harvest.ts';
import { canBuy, soundEntries } from '../src/screens/town/sound.ts';

const tile = (tap_cnt: number, drop_item_info: string) => ({ location_id: 1, tap_cnt, drop_item_info });
test('loot is consumed front to back as taps count down', () => {
  const t = tile(3, '10:0:0,0:50:5,20:0:0');
  assert.equal(tappable(t), true);
  assert.deepEqual(nextDrop(t), { item: 10, zel: 0, karma: 0 });
  assert.deepEqual(nextDrop(afterTap(t)), { item: 0, zel: 50, karma: 5 });
  assert.deepEqual(nextDrop(afterTap(afterTap(t))), { item: 20, zel: 0, karma: 0 });
  assert.equal(nextDrop(afterTap(afterTap(afterTap(t)))), undefined);
});
test('a tile with fewer loot entries than taps is not tappable (the client would read out of bounds)', () => {
  assert.equal(tappable(tile(3, '1:0:0')), false);
  assert.equal(tappable(tile(0, '1:0:0')), false);
  assert.equal(tappable(undefined), false);
  assert.deepEqual(parseDrops(''), []);
});
test('dropText lists item, zel and karma', () => {
  assert.equal(dropText({ item: 10, zel: 5, karma: 0 }, id => (id === 10 ? 'Herb' : undefined)), 'Herb · 5 Zel');
  assert.equal(dropText({ item: 0, zel: 0, karma: 9 }, () => undefined), '9 Karma');
});
test('music house: owned, locked and affordable', () => {
  const all = [{ id: 2, name: 'b', file: 'b', need_mission_id: 9, description: '', amount: 100 }, { id: 1, name: 'a', file: 'a', need_mission_id: 0, description: '', amount: 50 }];
  const e = soundEntries(all, new Set([1]), new Set());
  assert.deepEqual(e.map(x => [x.sound.id, x.owned, x.locked]), [[1, true, false], [2, false, true]]);
  assert.equal(canBuy(e[1]!, 1000), false);
  assert.equal(canBuy(soundEntries(all, new Set(), new Set([9]))[1]!, 99), false);
  assert.equal(canBuy(soundEntries(all, new Set(), new Set([9]))[1]!, 100), true);
});
