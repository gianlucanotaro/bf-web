import assert from 'node:assert/strict';
import test from 'node:test';
import { assign, canStart, compact, emptySquads, fromRows, squadUnits, toRows, usedUnits } from '../src/screens/trial/viewModel.ts';

test('rows -> squads skip unowned, duplicate and out-of-range rows; toRows marks the leader', () => {
  const rows = [
    { deck_num: 0, user_unit_id: '11', member_type: 0, disp_order: 0 }, { deck_num: 0, user_unit_id: '12', member_type: 1, disp_order: 1 },
    { deck_num: 1, user_unit_id: '12', member_type: 0, disp_order: 0 }, // already in squad 1
    { deck_num: 1, user_unit_id: '99', member_type: 0, disp_order: 1 }, // not owned
    { deck_num: 2, user_unit_id: '13', member_type: 0, disp_order: 7 }, // slot out of range
    { deck_num: 10, user_unit_id: '14', member_type: 0, disp_order: 0 }, // the Ep3 squad is another group
  ];
  const s = fromRows(rows, new Set([11, 12, 13, 14]));
  assert.deepEqual(squadUnits(s), [[11, 12], [], []]);
  assert.deepEqual(toRows(s), [{ deck_num: 0, user_unit_id: '11', member_type: 0, disp_order: 0 }, { deck_num: 0, user_unit_id: '12', member_type: 1, disp_order: 1 }]);
});
test('assign moves a unit between squads; compact closes gaps', () => {
  let s = assign(emptySquads(), 0, 0, 5);
  s = assign(s, 0, 2, 6);
  s = assign(s, 1, 0, 5);
  assert.deepEqual(squadUnits(s), [[6], [5], []]);
  assert.deepEqual(squadUnits(compact(s))[0], [6]);
  assert.equal(compact(s)[0]![0], 6);
  assert.deepEqual([...usedUnits(s)].sort(), [5, 6]);
  assert.equal(canStart(s), true);
  assert.equal(canStart(emptySquads()), false);
});
