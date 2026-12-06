import assert from 'node:assert/strict';
import test from 'node:test';
import { equipSphere, unequipSphere, wearers, type SphereMst } from '../src/screens/spheres/viewModel.ts';

const mst = new Map<number, SphereMst>([
  [30000, { id: 30000, name: 'a', thumbnail: '', item_type: 3, sphere_type: 1, description: '' }],
  [30001, { id: 30001, name: 'b', thumbnail: '', item_type: 3, sphere_type: 1, description: '' }],
  [31000, { id: 31000, name: 'c', thumbnail: '', item_type: 3, sphere_type: 2, description: '' }],
]);
const unit = (over = {}) => ({ user_unit_id: 7, equipitem_id: 0, equipitem_id2: 0, equipitem_frame_id: 0, equipitem_frame_id2: -1, ...over });

test('equip into the first slot of a one-slot unit', () => {
  assert.deepEqual(equipSphere(unit(), 30000, mst), { ok: true, packed: '0:-1:7:30000:0' });
});
test('second slot only when earned; same type refused there', () => {
  const two = unit({ equipitem_id: 30000, equipitem_frame_id: 55, equipitem_frame_id2: 0 });
  assert.deepEqual(equipSphere(two, 31000, mst), { ok: true, packed: '55:0:7:30000:31000' });
  assert.equal(equipSphere(two, 30001, mst).ok, false);
  assert.equal(equipSphere(two, 30000, mst).ok, false);
});
test('a full one-slot unit replaces slot 1; moving from another unit clears the source first', () => {
  const full = unit({ equipitem_id: 30000, equipitem_frame_id: 55 });
  assert.deepEqual(equipSphere(full, 31000, mst), { ok: true, packed: '0:-1:7:31000:0' });
  const src = unit({ user_unit_id: 9, equipitem_id: 31000, equipitem_frame_id: 60 });
  assert.deepEqual(equipSphere(unit(), 31000, mst, { ...src, userUnitId: 9, slot: 1 }), { ok: true, packed: '0:-1:9:0:0,0:-1:7:31000:0' });
});
test('unequip keeps the other slot and the locked-slot sentinel', () => {
  assert.equal(unequipSphere(unit({ equipitem_id: 30000, equipitem_frame_id: 55 }), 1), '0:-1:7:0:0');
  assert.equal(unequipSphere(unit({ equipitem_id: 30000, equipitem_frame_id: 55, equipitem_id2: 31000, equipitem_frame_id2: 61 }), 2), '55:0:7:30000:0');
});
test('wearers lists both slots', () => {
  const w = wearers([unit({ equipitem_id: 30000, equipitem_id2: 31000, equipitem_frame_id2: 1 })]);
  assert.deepEqual(w.get(31000), [{ userUnitId: 7, slot: 2 }]);
});

import { sphereSkill } from '../src/battle/setup.ts';
import { resolveExtraPassives } from '../src/battle/extra.ts';

test('an equipped sphere becomes a self passive on its wearer only', () => {
  const skills = sphereSkill({ id: 30000, sphere_type: 1, item_type: 3, skill_type: '1,1@1,1', passive_skill_info: '5,0,0,0,0@0,10,0,0,0' });
  const m = (s: typeof skills) => ({ unitType: 1, sbbLevel: 0, sphereIds: [], sphereTypes: [], skills: s });
  const [wearer, other] = resolveExtraPassives([m(skills), m([])]);
  assert.equal(wearer!.length, 2);
  assert.equal(wearer![0]!.atk, 5);
  assert.equal(wearer![1]!.def, 10);
  assert.equal(other!.length, 0);
});
test('non-sphere items give no skill', () => {
  assert.deepEqual(sphereSkill({ id: 1, sphere_type: 0, item_type: 1, skill_type: '2', passive_skill_info: '1' }), []);
});
