import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildWorld, dungeonKeyState, nextLocation } from '../src/screens/worldmap/viewModel.ts';
import { decode } from '../src/data/schema.ts';

const land = (land_id: number) => ({ land_id, display_order: land_id, name: 'Land' });
const area = (land_id: number, area_id: number, need_mission_id = '0') =>
  ({ land_id, area_id, need_mission_id, display_order: area_id, name: 'Area' });
const dungeon = (land_id: number, area_id: number, dungeon_id: number, need_mission_id = '0') =>
  ({ land_id, area_id, dungeon_id, display_order: dungeon_id, name: 'Dungeon', need_mission_id });
const mission = (dungeon_id: number, id: number, disp_order = id, need_mission_id = '0') =>
  ({ dungeon_id, id, disp_order, need_mission_id, name_key: 'Quest' });
const tables = {
  lands: [land(4), land(1)], areas: [area(4, 700), area(1, 100), area(1, 200, '12,23')],
  dungeons: [dungeon(4, 700, 700), dungeon(1, 100, 3), dungeon(1, 100, 10), dungeon(1, 100, 1), dungeon(1, 200, 20, '33,43')],
  missions: [mission(1, 2, 1, '1'), mission(1, 1, 2, '999'), mission(10, 10), mission(700, 700), mission(20, 20)],
  keys: [],
};
const progress = (...ids: number[]) => ({ clearMissions: new Map(ids.map(id => [id, { mission_id: id }])), dungeonKeys: [] });

test('land schema decodes the client master through the regular table decoder', () => {
  assert.deepEqual(decode({ '9C64Qwe0': '4', y1pHwW54: 'Lizeria', XuJL4pc5: '4' }, 'LandMst'),
    { land_id: 4, name: 'Lizeria', display_order: 4 });
});

test('Mistral reveals a prefix of populated dungeons and unlocks its lowest mission ID first', () => {
  const original = structuredClone(tables);
  const world = buildWorld(tables, progress());
  const { land, area, dungeon } = nextLocation(world)!;
  assert.deepEqual([land.land_id, area.area_id, dungeon.dungeon_id], [1, 100, 1]);
  assert.deepEqual(dungeon.missions.map(m => [m.id, m.unlocked]), [[2, false], [1, true]]);
  assert.deepEqual(area.dungeons.map(d => d.visible), [true, false, false]);
  assert.equal(land.isNew, true);
  assert.equal(nextLocation(buildWorld(tables, progress(1)))?.dungeon.dungeon_id, 1);
  const continued = buildWorld(tables, progress(1, 2));
  assert.equal(nextLocation(continued)?.dungeon.dungeon_id, 10);
  assert.equal(continued.lands[0].areas[0].dungeons[0].cleared, true);
  assert.equal(nextLocation(buildWorld(tables, progress(1, 2, 10))), undefined);
  assert.deepEqual(tables, original);
});

test('compound prerequisites, parent gates and the Lizeria exception require all clears', () => {
  const partial = buildWorld(tables, progress(12, 33, 666));
  assert.equal(partial.lands[0].areas[1].visible, false);
  assert.equal(partial.lands[1].unlocked, false);
  const after = buildWorld(tables, progress(12, 23, 33, 666, 20067, 700));
  assert.equal(after.lands[0].areas[1].visible, true);
  assert.equal(after.lands[0].areas[1].dungeons[0].unlocked, false);
  assert.equal(after.lands[1].cleared, true);
  assert.equal(after.lands[1].isNew, false);
  assert.equal(buildWorld(tables, progress(12, 23, 33, 43)).lands[0].areas[1].dungeons[0].unlocked, true);
});

test('special permits distinguish a closed parade, held keys, active tier and withdrawn tiles', () => {
  const parade = dungeon(99, 100500, 100600);
  const event = { lands: [land(99)], areas: [area(99, 100500)], dungeons: [parade],
    missions: [mission(100600, 100600), mission(100600, 100601)], keys: [{ id: 1, dungeon_id: 100600 }] };
  const inventory = { keys: event.keys, dungeonKeys: [{ dungeon_key_id: 1, possession: 3 }] };
  assert.deepEqual(dungeonKeyState(parade, inventory), { keyId: 1, needsKey: true, owned: true, count: 3 });
  assert.equal(dungeonKeyState(parade, { ...inventory, dungeonKeys: [] }).owned, false);
  assert.equal(dungeonKeyState({ dungeon_id: 10 }, inventory).needsKey, false);
  const permits = { permitPlace: [{ land_id: 99 }], permitPlaceML: [],
    permitPlaceSP: [{ special_area_id: 100500 }, { dungeon_id: 100600, enterable: true }, { mission_id: 100601 }] };
  const p = { ...progress(), dungeonKeys: inventory.dungeonKeys, permits };
  const closed = buildWorld(event, p).lands[0].areas[0].dungeons[0];
  assert.equal(closed.visible, true);
  assert.equal(closed.unlocked, false);
  const active = buildWorld(event, { ...p, dungeonKeys: [], permits: { ...permits, permitPlaceSP:
    permits.permitPlaceSP.map(row => row.dungeon_id ? { ...row, time_limit: '1800' } : row) } });
  assert.deepEqual(nextLocation(active)?.dungeon.missions.map(m => m.unlocked), [false, true]);
  assert.equal(nextLocation(buildWorld(event, { ...p, permits: { ...permits, permitPlaceSP: [] } })), undefined);
  assert.equal(nextLocation(buildWorld(event, progress())), undefined);
});

test('an authoritative empty snapshot hides locally eligible story locations', () => {
  const world = buildWorld(tables, { ...progress(), permits: { permitPlace: [], permitPlaceML: [], permitPlaceSP: [] } });
  assert.ok(world.lands.every(l => !l.visible));
  assert.equal(nextLocation(world), undefined);
});
