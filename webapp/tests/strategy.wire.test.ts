import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApi } from '../src/api/generated.ts';
import { Battle } from '../src/battle/engine.ts';
import { buildWaves } from '../src/battle/setup.ts';
import { createQuestService } from '../src/game/services/quest.ts';
import { createTrialService, strategyDeckRows } from '../src/game/services/trial.ts';
import { Session } from '../src/game/session.ts';
import { createStore } from '../src/game/store.ts';
import { BfClient, BfServerError } from '../src/net/client.ts';
import * as metadata from '../src/net/keys.generated.ts';

test('LIVE: Strategy deck 99 storage and MissionStart routing', async t => {
  const client = new BfClient(() => metadata, process.env.BF_SERVER ?? 'http://127.0.0.1:9960');
  const store = createStore();
  const api = createApi({ call: (c, e) => client.call(c, e) }, reply => store.applyResponse(reply));
  const session = new Session(client, store, () => api);
  assert.equal(await session.start({ getItem: () => null, setItem() {} }), true);
  await session.createUser(`Strat${Date.now() % 1000000}`, 1);
  const identity = () => ({ gumi_live_userid: session.gumiId, user_id: session.userId });
  const trial = createTrialService(() => api, identity);
  const quest = createQuestService(() => api, identity, store);
  const [leader, member, reserve] = [...store.get('units').keys()];
  assert.ok(leader && member && reserve);
  const before = await api.trialDeckGet({ loginInfo: [identity()] });
  assert.ok(before.decks?.some(row => row.deck_num === 0));
  assert.deepEqual(await trial.loadStrategy(), { main: [], reserves: [] });

  const deck = { main: [leader, member], reserves: [reserve] };
  assert.deepEqual(await trial.saveStrategy(deck, 8), deck);
  const after = await api.trialDeckGet({ loginInfo: [identity()] });
  assert.deepEqual(after.decks?.filter(row => row.deck_num === 99), strategyDeckRows(deck, 8));
  assert.deepEqual(after.decks?.filter(row => row.deck_num !== 99), before.decks);
  const smaller = { main: [leader], reserves: [reserve] };
  assert.deepEqual(await trial.saveStrategy(smaller, 8), smaller);
  assert.deepEqual(await trial.loadStrategy(), smaller);

  // A reserve already belongs to the Strategy roster, even if the normal deck differs.
  await assert.rejects(quest.start(2100004, { user_id: `MYUNIT${reserve}`, friend_point: 0 }), /already in the squad|trial group 99/i);

  await t.test('MissionStart respects the energy gate, or opens the authored waves and settles a loss', async () => {
    const team = store.get('team');
    if ((team.energy ?? 0) < 50) {
      await assert.rejects(quest.start(2100004), BfServerError);
      return;
    }
    const attempt = await quest.start(2100004);
    assert.equal(buildWaves(attempt.waves).length, 2);
    await attempt.finish(new Battle([], []).result);
    assert.equal(attempt.end?.reward_info[0]?.clear_mission_id ?? 0, 0);
    assert.deepEqual(await trial.loadStrategy(), smaller);
  });
});
