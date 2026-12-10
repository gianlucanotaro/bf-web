// LIVE: the Vortex key economy against the local server: claim the day's key, spend it, and see the parade in the permit snapshot.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApi } from '../src/api/generated.ts';
import { Session } from '../src/game/session.ts';
import { createVortexService } from '../src/game/services/vortex.ts';
import { createStore } from '../src/game/store.ts';
import { BfClient } from '../src/net/client.ts';
import * as metadata from '../src/net/keys.generated.ts';
import { canReceive, canUse, parseUsagePattern, type KeyMst } from '../src/screens/vortex/viewModel.ts';

test('LIVE: claim a key, spend it, and the parade opens', async () => {
  const client = new BfClient(() => metadata, process.env.BF_SERVER ?? 'http://127.0.0.1:9960');
  const store = createStore();
  const api = createApi({ call: (c, e) => client.call(c, e) }, r => store.applyResponse(r));
  const session = new Session(client, store, () => api);
  const mem = new Map<string, string>();
  assert.equal(await session.start({ getItem: k => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v) }), true);
  await session.createUser(`Vortex${Date.now() % 100000}`, 1);
  const vortex = createVortexService(() => api, () => ({ gumi_live_userid: session.gumiId, user_id: session.userId }));

  const masters = (session.init.dungeonKeys ?? []) as readonly KeyMst[];
  assert.equal(masters.length, 3, 'three key masters');
  await vortex.refresh();
  const metal = masters.find(k => k.id === 1)!;
  const before = store.get('dungeonKeys').get(1)!;
  assert.ok(canReceive(metal, before), 'the day\'s Metal key can be claimed');
  await vortex.receive(1);
  const claimed = store.get('dungeonKeys').get(1)!;
  assert.ok(claimed.possession > before.possession, 'claiming adds keys');
  assert.equal(canReceive(metal, claimed), false, 'only one claim per day');

  const tier = parseUsagePattern(metal.usage_pattern)[0]!;
  assert.ok(canUse(tier, claimed));
  const parades = new Set(tier.dungeons);
  // Vortex parades are special areas, so they arrive in the SP channel; an opened parade carries its time_limit (seconds).
  const timed = () => store.get('permits').permitPlaceSP.filter(p => parades.has(p.dungeon_id) && Number(p.time_limit) > 0);
  assert.equal(timed().length, 0, 'no parade is running yet');
  await vortex.use({ keyId: 1, count: tier.count });
  assert.equal(store.get('dungeonKeys').get(1)!.possession, claimed.possession - tier.count);
  assert.ok(timed().length > 0, 'the parade now runs with a time limit');
  assert.equal(Number(timed()[0]!.time_limit), metal.limit_sec);
});
