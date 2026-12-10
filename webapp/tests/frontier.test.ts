import assert from 'node:assert/strict';
import { supportBoost } from '../src/screens/frontier/flow.ts';
import test from 'node:test';
import { currentEvent, floorText, gateOpen, orderedGates, phaseText, receiptLine } from '../src/screens/frontier/viewModel.ts';

const gate = (frogate_id: number, start_date: string, end_date: string) => ({ frogate_id, score: 0, state: 1, progress: 2, progress_max: 6, mission_id: '1', start_date, end_date, ranking: 0 });
test('gate windows and ordering', () => {
  const now = Date.UTC(2026, 11, 9);
  const open = gate(2, '2014-01-01 00:00:00', '2037-12-31 23:59:59'), old = gate(1, '2014-01-01 00:00:00', '2020-01-01 00:00:00'), soon = gate(3, '2030-01-01 00:00:00', '2037-12-31 23:59:59');
  assert.deepEqual([gateOpen(open, now), gateOpen(old, now), gateOpen(soon, now)], [true, false, false]);
  assert.deepEqual(orderedGates([old, soon, open], now).map(g => g.frogate_id), [2, 1, 3]);
});
test('texts', () => {
  assert.equal(floorText({ progress: 9, progress_max: 6 }), 'Floor 6/6');
  assert.equal(floorText({ progress: 0, progress_max: 0 }), '');
  assert.equal(phaseText(3), 'Rewards ready to claim');
  assert.equal(phaseText(99), 'Survey Office');
  assert.equal(currentEvent([{ id: 12 }, { frohun_id: 97 }, {}]), 97);
});

test('a support\'s first effect group is atk,def,rec,crit,hp in percent', () => {
  assert.deepEqual(supportBoost('0,0,20,0,20'), { atk: 0, def: 0, rec: 20, hp: 20 });
  assert.deepEqual(supportBoost('20,0,0,0,0'), { atk: 20, def: 0, rec: 0, hp: 0 });
  assert.deepEqual(supportBoost(undefined), { atk: 0, def: 0, rec: 0, hp: 0 });
});

test('claim receipt lines', () => {
  assert.equal(receiptLine({ kind: '1', hr_id: '5', reward_type: '3', reward_id: '1', reward_count: '1' }), 'Hunter Rank 4 -> 5');
  assert.match(receiptLine({ kind: '2', hr_id: '1', reward_type: '8', reward_id: '3', reward_count: '2' }), /^MVP reward.*x2$/);
});
