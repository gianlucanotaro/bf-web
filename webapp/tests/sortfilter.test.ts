import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SORT_MODES, filterUnits, sortUnits } from '../src/screens/unitList/sortFilter.ts';

const unit = (id: number, master: number) => ({
  user_unit_id: id, unit_id: master, unit_lvl: 1, element: '0', unit_type_id: 1,
  ...Object.fromEntries(['hp', 'atk', 'def', 'rec'].flatMap(stat =>
    ['base', 'add', 'ext', 'limit_over'].map(bucket => [`${bucket}_${stat}`, 1]))),
});
const low = unit(3, 900);
const high = { ...unit(4, 80), unit_lvl: 2, unit_type_id: 6, ext_hp: 4, add_atk: 3, limit_over_def: 2, base_rec: 4 };
const rows = new Map([[900, { rarity: 1, cost: 1, element: 0, disp_order: 1 }],
  [80, { rarity: 8, cost: 45, element: 6, disp_order: 2 }]]);

test('all modes support both directions, break ties by owned ID and preserve input', () => {
  const tie = { ...low, user_unit_id: 2 };
  const roster = Object.freeze([low, high, tie]);
  for (const mode of Object.keys(SORT_MODES)) {
    assert.deepEqual(sortUnits(roster, rows, mode, 'asc'), [tie, low, high], mode);
    assert.deepEqual(sortUnits(roster, rows, mode, 'desc'), mode === 'recent' ? [high, low, tie] : [high, tie, low], mode);
  }
  assert.deepEqual(sortUnits(roster, rows), [high, low, tie]);
});

test('filters combine master fields with owned type and squad/favourite membership', () => {
  const roster = [low, high, { ...high, user_unit_id: 5, unit_type_id: 1 }];
  const ctx = { favourites: new Set(['3', '4']), normalSquad: new Set(['3']) };
  const run = (filter: object) => filterUnits(roster, rows, filter, ctx);
  assert.deepEqual(run({ elements: new Set([0]) }), [low]);
  assert.deepEqual(run({ rarities: new Set([1]) }), [low]);
  assert.deepEqual(run({ unitTypes: new Set([6]) }), [high]);
  assert.deepEqual(run({ favouritesOnly: true, hideNormalSquad: true }), [high]);
  assert.deepEqual(run({ hideNormalSquad: true, hideFavourites: true }), [roster[2]]);
  assert.deepEqual(run({ elements: new Set(), rarities: new Set([1, 8]) }), roster);
});
