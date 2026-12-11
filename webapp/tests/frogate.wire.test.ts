// LIVE: Frontier Gate run control and Retry's Hunter Orb debit.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApi } from '../src/api/generated.ts';
import { createFrogateService, unitSnapshot } from '../src/game/services/frogate.ts';
import { createFrontierService } from '../src/game/services/frontier.ts';
import { activeParty } from '../src/game/party.ts';
import { currentEvent } from '../src/screens/frontier/viewModel.ts';
import { Session } from '../src/game/session.ts';
import { createStore } from '../src/game/store.ts';
import { BfClient } from '../src/net/client.ts';
import * as metadata from '../src/net/keys.generated.ts';

test('LIVE: a gate run can be paused, continued, retried and restarted', async () => {
  const client = new BfClient(() => metadata, process.env.BF_SERVER ?? 'http://127.0.0.1:9960');
  const store = createStore();
  const api = createApi({ call: (c, e) => client.call(c, e) }, r => store.applyResponse(r));
  const session = new Session(client, store, () => api);
  const mem = new Map<string, string>();
  assert.equal(await session.start({ getItem: k => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v) }), true);
  await session.createUser(`Gate${Date.now() % 100000}`, 1);
  const identity = () => ({ gumi_live_userid: session.gumiId, user_id: session.userId });
  const gate = createFrogateService(() => api, identity, store);
  const frontier = createFrontierService(() => api, identity);
  const event = currentEvent(session.init.challenge ?? []);
  const orbs = async () => (await frontier.hunter(event)).user_team;

  const started = await gate.start({ gateId: 1, supportId: 100 });
  await gate.pause(1);
  const back = await gate.resume(started.frogate_num);
  assert.equal(back.frogate_num, started.frogate_num);
  assert.equal(back.sel_support_id, 100);
  const { deck, units } = activeParty(store);
  assert.ok(deck.length > 0);
  const partyDeck = deck.map(row => ({
    deck_num: row.deck_num, user_unit_id: String(row.user_unit_id), friend_id: '0', member_type: row.member_type,
    disporder: row.disp_order, now_hp: 123, max_hp: 123, bb_gauge: 0, sb_gauge: 0,
  }));
  const before = await orbs();
  assert.ok(before.aube > 0);
  const retried = await gate.retry({ frogateNum: started.frogate_num, partyDeck });
  assert.equal(retried.num.frogate_num, started.frogate_num);
  assert.equal(retried.num.sel_support_id, 100);
  assert.deepEqual(retried.party_deck, partyDeck);
  assert.deepEqual(retried.units, units.map(unit => unitSnapshot(unit, session.userId)));
  const after = await orbs();
  assert.equal(after.aube, before.aube - 1);
  if (before.aube_rest_timer > 0) {
    assert.ok(after.aube_rest_timer > 0 && after.aube_rest_timer <= before.aube_rest_timer);
  }
  await gate.restart(1);
  const again = await gate.start({ gateId: 1, supportId: 101 });
  assert.equal(again.sel_support_id, 101);
  assert.equal((await orbs()).aube, 0);
  const atZero = await gate.retry({ frogateNum: again.frogate_num, partyDeck });
  assert.equal(atZero.num.frogate_num, again.frogate_num);
  assert.equal((await orbs()).aube, 0);
  await gate.end({ frogateNum: again.frogate_num, missionStatus: 3 });
});
