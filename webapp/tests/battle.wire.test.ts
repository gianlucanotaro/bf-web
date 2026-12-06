// Live quests against the running server (BF_SERVER, default 127.0.0.1:9960).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { readFile } from 'node:fs/promises';
import { Battle } from '../src/battle/engine.ts';
import { setTableSource } from '../src/data/tables.ts';
import { BfClient } from '../src/net/client.ts';
import * as metadata from '../src/net/keys.generated.ts';
import { createApi, type RequestClass } from '../src/api/generated.ts';
import { createStore } from '../src/game/store.ts';
import { createQuestService, type QuestAttempt } from '../src/game/services/quest.ts';
import { buildParty, buildWaves } from '../src/battle/setup.ts';
import { Session } from '../src/game/session.ts';

setTableSource(async (url) => JSON.parse(await readFile(new URL(`../public${url}`, import.meta.url), 'utf8')));
const SERVER = process.env.BF_SERVER ?? 'http://127.0.0.1:9960';

async function guest() {
  const client = new BfClient(() => metadata, SERVER);
  const mem = new Map<string, string>();
  const store = createStore();
  const calls: RequestClass[] = [];
  const api = createApi({
    async call(request, payload) {
      calls.push(request);
      try {
        return await client.call(request, payload);
      } catch {
        throw new Error(`Wire request failed: ${request}`);
      }
    },
  }, store.applyResponse);
  const session = new Session(client, store, () => api);
  assert.equal(await session.start({ getItem: k => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v) }), true);
  await session.createUser('BattleTest', 1);
  const identity = () => ({ gumi_live_userid: session.gumiId, user_id: session.userId });
  const quests = createQuestService(() => api, identity, store);
  return { store, session, quests, calls, async snapshot() {
    const fresh = createStore();
    await createApi(client, fresh.applyResponse).getUserInfo({ loginInfo: [identity()] });
    return fresh;
  } };
}

async function winningBattle(session: Session, start: QuestAttempt) {
  const battle = new Battle(await buildParty(session.units), buildWaves(start.waves), 7);
  assert.ok(battle.waves.length >= 1 && battle.waves[0]!.length >= 1);
  battle.start();
  for (let turns = 0; !battle.over && turns < 200; turns++) battle.playTurn(battle.autoOrders());
  assert.equal(battle.result.win, true);
  return battle;
}

test('LIVE: new player clears quest 1 with the engine and gets rewards', async () => {
  const { store, session, quests, calls, snapshot } = await guest();
  const zelBefore = store.get('team').zel;
  const from = calls.length;
  const start = await quests.start(1);
  const battle = await winningBattle(session, start);
  const [reward, repeated] = await Promise.all([start.finish(battle.result), start.finish(battle.result)]);
  assert.equal(repeated, reward);
  assert.equal(reward.clear_mission_id, 1);
  assert.deepEqual(calls.slice(from), ['MissionStartRequest', 'MissionEndRequest']);
  const zelAfter = store.get('team').zel;
  assert.ok(zelAfter !== undefined && zelBefore !== undefined && BigInt(zelAfter) > BigInt(zelBefore));

  const fresh = await snapshot();
  assert.equal(store.get('units').size, fresh.get('units').size);
  for (const field of ['zel', 'karma', 'exp', 'level'] as const) {
    assert.ok(store.get('team')[field] !== undefined);
    assert.equal(store.get('team')[field], fresh.get('team')[field], field);
  }
  assert.ok(isDeepStrictEqual(new Map(store.get('items')), new Map(fresh.get('items'))), 'inventory differs');
  assert.ok(store.get('clearMissions').has(1));
  assert.ok(isDeepStrictEqual(store.get('clearMissions').get(1), fresh.get('clearMissions').get(1)), 'clear marker differs');
});

test('LIVE: abandon reconciles charged energy once and sends no MissionEnd; loss submits once', async () => {
  const { store, session, quests, calls, snapshot } = await guest();
  // The two free tutorial missions unlock the first energy-charging quest.
  for (const missionId of [1, 2]) {
    const attempt = await quests.start(missionId);
    await attempt.finish((await winningBattle(session, attempt)).result);
  }
  const from = calls.length;
  const energyBefore = store.get('team').energy;
  const abandoned = await quests.start(10);
  const energyStarted = (await snapshot()).get('team').energy;
  // With scripts/infinite_energy.sql installed the spend never shows (energy is derived as full); without it the start charges energy.
  assert.ok(energyBefore !== undefined && energyStarted !== undefined && energyStarted <= energyBefore);
  assert.equal(store.get('team').energy, energyBefore);
  await Promise.all([abandoned.abandon(), abandoned.abandon()]);
  const energyAbandoned = (await snapshot()).get('team').energy;
  assert.equal(store.get('team').energy, energyAbandoned);
  assert.equal(energyAbandoned, energyStarted);
  console.log(`Energy before start / after start / after abandon: ${energyBefore} / ${energyStarted} / ${energyAbandoned}`);

  const loss = await quests.start(10);
  const battle = new Battle([], buildWaves(loss.waves), 7);
  battle.start();
  assert.equal(battle.result.win, false);
  await assert.rejects(abandoned.finish(battle.result), /abandoned/);
  const [reward, repeated] = await Promise.all([loss.finish(battle.result), loss.finish(battle.result)]);
  assert.equal(reward, repeated);
  assert.equal(store.get('clearMissions').has(10), false);
  assert.deepEqual(calls.slice(from), ['MissionStartRequest', 'GetUserInfoRequest', 'MissionStartRequest', 'MissionEndRequest']);
  const fresh = await snapshot();
  assert.equal(fresh.get('clearMissions').has(10), false);
  assert.equal(store.get('team').energy, fresh.get('team').energy);
});
