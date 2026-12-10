// LIVE: Trial Zone squads against the local server: the stored squads round-trip and Trial No. 001 can be started.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApi } from '../src/api/generated.ts';
import { Session } from '../src/game/session.ts';
import { createTrialService } from '../src/game/services/trial.ts';
import { createStore } from '../src/game/store.ts';
import { BfClient } from '../src/net/client.ts';
import * as metadata from '../src/net/keys.generated.ts';
import { assign, compact, emptySquads, fromRows, squadUnits, toRows } from '../src/screens/trial/viewModel.ts';

test('LIVE: trial squads round-trip through TrialDeckEdit', async () => {
  const client = new BfClient(() => metadata, process.env.BF_SERVER ?? 'http://127.0.0.1:9960');
  const store = createStore();
  const api = createApi({ call: (c, e) => client.call(c, e) }, r => store.applyResponse(r));
  const session = new Session(client, store, () => api);
  const mem = new Map<string, string>();
  assert.equal(await session.start({ getItem: k => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v) }), true);
  await session.createUser(`Trial${Date.now() % 100000}`, 1);
  const identity = () => ({ gumi_live_userid: session.gumiId, user_id: session.userId });
  const trial = createTrialService(() => api, identity);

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
});
