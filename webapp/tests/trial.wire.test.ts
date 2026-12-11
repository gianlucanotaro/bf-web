// LIVE: Trial Zone and Ep3 deck groups round-trip against the local server.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApi } from '../src/api/generated.ts';
import { Session } from '../src/game/session.ts';
import { createTrialService } from '../src/game/services/trial.ts';
import { createQuestService } from '../src/game/services/quest.ts';
import { createStore } from '../src/game/store.ts';
import { BfClient } from '../src/net/client.ts';
import * as metadata from '../src/net/keys.generated.ts';
import { assign, compact, emptySquads, fromRows, squadUnits, toRows } from '../src/screens/trial/viewModel.ts';

async function openTrial(device?: string) {
  const client = new BfClient(() => metadata, process.env.BF_SERVER ?? 'http://127.0.0.1:9960');
  const store = createStore();
  const api = createApi({ call: (c, e) => client.call(c, e) }, r => store.applyResponse(r));
  const session = new Session(client, store, () => api);
  const mem = new Map<string, string>();
  const isNew = await session.start({ getItem: k => device ?? mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v) });
  assert.equal(isNew, !device);
  if (isNew) await session.createUser(`Trial${Date.now() % 100000}`, 1);
  const identity = () => ({ gumi_live_userid: session.gumiId, user_id: session.userId });
  const trial = createTrialService(() => api, identity);
  const quests = createQuestService(() => api, identity, store);
  return { session, store, trial, quests };
}

test('LIVE: Trial Zone and Ep3 squads round-trip independently', async () => {
  const { store, trial } = await openTrial();
  await trial.load();
  const owned = new Set([...store.get('units').values()].map(u => u.user_unit_id));
  const first = fromRows(store.get('trialDecks'), owned);
  assert.ok(squadUnits(first)[0]!.length > 0, 'a new player starts with the active squad as squad 1');

  // Spread the starter units over three squads and save.
  const ids = [...owned];
  assert.ok(ids.length >= 3, 'the starter roster has three units');
  let squads = emptySquads();
  ids.slice(0, 3).forEach((id, i) => { squads = assign(squads, i, 0, id); });
  squads = compact(squads);
  await trial.save(toRows(squads));
  const back = fromRows(store.get('trialDecks'), owned);
  assert.deepEqual(squadUnits(back).map(s => s.length), [1, 1, 1]);
  assert.deepEqual(squadUnits(back), squadUnits(squads));

  const ep3 = ids.slice(0, 2).map(String);
  assert.deepEqual(await trial.loadEp3(), []);
  assert.deepEqual(await trial.saveEp3(ep3), ep3);
  assert.deepEqual(await trial.loadEp3(), ep3);
  assert.deepEqual(fromRows(store.get('trialDecks'), owned), back);
});

const ep3Fixture = process.env.BF_EP3_TRIAL_DEVICE;
test('LIVE: Battle Hall opens a mission with a stored Summoner slot', { skip: !ep3Fixture }, async () => {
  const { trial, quests, session } = await openTrial(ep3Fixture);
  const mission = 600000;
  const before = (await session.refresh()).teamInfo[0]!.energy;
  assert.ok(before >= 50, 'the disposable Ep3 fixture has 50 energy and Battle Hall unlocked');
  const attempt = await trial.startEp3(quests, mission, ['-1'], 0);
  assert.ok(attempt.waves.monsters.length > 0);
  await attempt.abandon();
  assert.ok(session.team!.energy >= before - 50 && session.team!.energy < before);
});

const replayFixture = process.env.BF_TRIAL_REPLAY_DEVICE;
test('LIVE: a cleared Trial 001 replays free and pays no quest rewards', { skip: !replayFixture }, async () => {
  const { trial, quests, session, store } = await openTrial(replayFixture);
  const mission = 2000000;
  const before = (await session.refresh()).teamInfo[0]!.energy;
  const attempt = await trial.startReplay(quests, mission, 2, store.get('clearMissions'));
  assert.ok(attempt.waves.monsters.length > 0);
  assert.ok((await session.refresh()).teamInfo[0]!.energy >= before);
  const result = await attempt.finish({
    win: true, turns: 1, zel: 10, karma: 5, bcCollected: 0, hcCollected: 0,
    maxTurnDamage: 0, oneAttackDamage: 0, burstsUsed: 0, sparks: 0, itemsUsed: {},
  });
  assert.deepEqual([result.inc_exp, result.zel, result.karma, result.clear_bonus], [0, 0, 0, '']);
});
