import assert from 'node:assert/strict';
import { supportBoost } from '../src/screens/frontier/flow.ts';
import test from 'node:test';
import { currentEvent, floorText, frontierRetryState, gateOpen, orderedGates, phaseText, receiptLine } from '../src/screens/frontier/viewModel.ts';
import { createFrogateService } from '../src/game/services/frogate.ts';
import { createStore } from '../src/game/store.ts';
import type { Api, FrontierGateRetryReq, FrontierGateRunStateResp } from '../src/api/generated.ts';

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

test('retry spends one Hunter Orb and preserves an existing refill deadline', () => {
  const refill = 10800;
  assert.deepEqual(frontierRetryState({ aube: 3, aube_rest_timer: 0 }, refill), { cost: 1, aube: 2, aube_rest_timer: refill });
  assert.deepEqual(frontierRetryState({ aube: 1, aube_rest_timer: 42 }, refill), { cost: 1, aube: 0, aube_rest_timer: 42 });
  assert.deepEqual(frontierRetryState({ aube: 0, aube_rest_timer: 42 }, refill), { cost: 0, aube: 0, aube_rest_timer: 42 });
});

test('retry submits only the run reference and deck, once per pending retry', async () => {
  const login = { user_id: '42' };
  const partyDeck = [{
    deck_num: 1, user_unit_id: '3', friend_id: '0', member_type: 1, disporder: 1,
    now_hp: 0, max_hp: 0, bb_gauge: 0, sb_gauge: 0,
  }];
  const reply: FrontierGateRunStateResp = { num: { frogate_id: 1, frogate_num: 17, mission_status: 3,
    sel_support_id: 100, power_up_rate_hp: 100, power_up_rate_atk: 100, power_up_rate_def: 100 },
    party_deck: partyDeck, units: [] };
  const api = {
    frontierGateRetry: async (request: FrontierGateRetryReq) => {
      assert.deepEqual(request, {
        loginInfo: [login], run: [{ frogate_num: 17, mission_status: 3 }], party_deck: partyDeck,
      });
      return reply;
    },
  };
  const gate = createFrogateService(() => api as Api, () => login, createStore());
  const input = { frogateNum: 17, partyDeck };
  const pending = gate.retry(input);
  assert.equal(gate.retry(input), pending);
  await assert.rejects(gate.retry({ ...input, frogateNum: 18 }), /already pending/);
  assert.equal(await pending, reply);
});
