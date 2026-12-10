// LIVE: a Frontier Hunter run (the event quest 1009700) against the local server: MissionStart with the event, a client-scored MissionEnd, the result blocks.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { createApi } from '../src/api/generated.ts';
import { Battle } from '../src/battle/engine.ts';
import { buildParty, buildWaves } from '../src/battle/setup.ts';
import { setTableSource } from '../src/data/tables.ts';
import { scoreFrontierRun } from '../src/frontier/score.ts';
import { createTally } from '../src/frontier/tally.ts';
import { createFrontierService } from '../src/game/services/frontier.ts';
import { createQuestService } from '../src/game/services/quest.ts';
import { Session } from '../src/game/session.ts';
import { createStore } from '../src/game/store.ts';
import { BfClient } from '../src/net/client.ts';
import * as metadata from '../src/net/keys.generated.ts';

setTableSource(async (url) => JSON.parse(await readFile(new URL(`../public${url}`, import.meta.url), 'utf8')));

test('LIVE: a scored Hunter run settles with a result and a best score', async () => {
  const client = new BfClient(() => metadata, process.env.BF_SERVER ?? 'http://127.0.0.1:9960');
  const store = createStore();
  const api = createApi({ call: (c, e) => client.call(c, e) }, r => store.applyResponse(r));
  const session = new Session(client, store, () => api);
  const mem = new Map<string, string>();
  assert.equal(await session.start({ getItem: k => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v) }), true);
  await session.createUser(`Hunter${Date.now() % 100000}`, 1);
  const quests = createQuestService(() => api, () => ({ gumi_live_userid: session.gumiId, user_id: session.userId }), store);
  const mission = (session.init.challenge_mis ?? []).find(m => m.mission_id === 1009700);
  assert.ok(mission, 'the event quest is in the challenge master');
  const event = Math.max(...(session.init.challenge ?? []).map(c => c.id));

  const attempt = await quests.start(1009700, undefined, undefined, event);
  assert.equal(attempt.previousBest, '0');
  const party = await buildParty(session.units);
  const battle = new Battle(party, buildWaves(attempt.waves), 7);
  const keys = new Set(party.map(p => p.key));
  const tally = createTally(() => keys);
  for (const e of battle.start()) tally.feed(e);
  for (let turns = 0; !battle.over && turns < 200; turns++) for (const e of battle.playTurn(battle.autoOrders())) tally.feed(e);
  const battles = tally.battles(battle.result.win);
  const scored = scoreFrontierRun(mission, { battles, ended: true, allClear: battle.result.win, clearBattleOrder: battles.length });
  await attempt.finish(battle.result, { progress: scored.lastBattleCleared, score: 0, note: scored.note, hunter: { score: scored.score, note: scored.note } });
  const end = attempt.end!;
  assert.equal(end.hunter_score?.score, battle.result.win ? String(scored.score) : '0');
  assert.ok(end.hunter_result, 'the result block comes back');
  assert.ok(Array.isArray(end.hunter_bests));

  // Claiming while the week runs pays nothing and leaves the lobby on phase 1.
  const claim = await createFrontierService(() => api, () => ({ gumi_live_userid: session.gumiId, user_id: session.userId })).claim(event);
  assert.equal(claim.cards, undefined);
  assert.equal(claim.lobby.stat, 1);
});
