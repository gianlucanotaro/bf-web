import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { createApi } from '../src/api/generated.ts';
import { buildColosseumMatch, colosseumMatchReport } from '../src/battle/colosseum.ts';
import { setTableSource } from '../src/data/tables.ts';
import { createColosseumService } from '../src/game/services/colosseum.ts';
import { Session } from '../src/game/session.ts';
import { createStore } from '../src/game/store.ts';
import { BfClient } from '../src/net/client.ts';
import * as metadata from '../src/net/keys.generated.ts';
import { colosseumDecks, colosseumRankings, colosseumResult, nextColosseumRewardStage } from '../src/screens/colosseum/viewModel.ts';

test('LIVE: Colosseum hub, deck save, two fights, restart, settlement, ranks, exchange and tickets', async () => {
  setTableSource(async url => JSON.parse(await readFile(new URL(`../public${url}`, import.meta.url), 'utf8')));
  const client = new BfClient(() => metadata, process.env.BF_SERVER ?? 'http://127.0.0.1:9960');
  const store = createStore();
  const api = createApi({ call: (name, body) => client.call(name, body) }, store.applyResponse);
  const session = new Session(client, store, () => api);
  const storage = new Map<string, string>();
  assert.equal(await session.start({
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => void storage.set(key, value),
  }), true);
  await session.createUser(`Colo${Date.now() % 10000000}`, 1);

  const colo = createColosseumService(() => api, () => ({ gumi_live_userid: session.gumiId, user_id: session.userId }), store);
  const hub = await colo.info();
  assert.deepEqual(hub.classes.map(row => row.class_id), [1, 2, 3, 4]);
  assert.equal(hub.user_info.length, 1);
  const user = hub.user_info[0]!;
  assert.equal(user.cbp, 0);
  assert.match(user.duration_id, /^\d{6}$/);
  const tickets = hub.team_info[0].colosseum_ticket!;
  assert.equal(tickets, 10);
  const ids = [...store.get('units').keys()];
  assert.ok(ids.length >= 2);
  const classId = 1;
  const attack = { formationId: 102, supportId: 600, members: [{ unitId: ids[0]!, slot: 2, leader: true }] };
  const defence = { formationId: 201, supportId: 400, members: [{ unitId: ids[1]!, slot: 0, leader: true }] };
  const saved = await colo.saveDecks({ classId, attack, defence });
  assert.equal(saved.user_info.length, 1);
  assert.deepEqual(colosseumDecks((await colo.info()).classes[0]!), { attack, defence });

  const opening = await colo.battleStart({ classId, tickets, bonus: { bonus_type: '0', bonus_param: '0' } });
  assert.equal(opening.team_info[0].colosseum_ticket, 0);
  assert.equal(store.get('team').colosseum_ticket, 0);
  assert.ok(opening.ais.length > 0);
  const restart = await colo.battleRestart(classId);
  assert.deepEqual(restart.party_info, opening.party_info);
  assert.deepEqual(restart.enemy_info, opening.enemy_info);
  assert.deepEqual(restart.ais, opening.ais);
  assert.equal(restart.team_info[0].colosseum_ticket, 0);
  const match = await buildColosseumMatch(restart);
  assert.deepEqual(match.attack.battle.party.map(fighter => fighter.slot), [2]);
  assert.equal(match.defence.battle.phase, 'enemy');
  for (const { battle } of [match.attack, match.defence]) {
    while (!battle.result) battle.step();
  }
  const report = colosseumMatchReport(match, classId);
  const settled = await colo.battleEnd(report);
  const result = colosseumResult(settled.results);
  const wins = Number(report.attack.won) + Number(report.defence.won);
  assert.equal(result.attack.result, Number(report.attack.won));
  assert.equal(result.defence.result, Number(report.defence.won));
  assert.equal(result.summary.battle_num, match.battleId);
  assert.equal(result.summary.battle_cnt, tickets);
  assert.equal(result.summary.bonus_point, wins === 2 ? 20 * tickets : 0);
  assert.equal(result.earnedCbp, tickets * (wins * 40 + (2 - wins) * 10) + result.summary.bonus_point);
  assert.equal(settled.classes[0]?.all_win_cnt, Number(wins === 2));
  assert.equal(settled.user_info[0]?.cbp, result.earnedCbp);
  assert.deepEqual((await colo.battleEnd(report)).results, settled.results);
  assert.equal((await colo.info()).classes[0]?.battle_cnt, 1);
  await assert.rejects(colo.battleRestart(classId), /already ended/i);

  for (const seasonId of [user.duration_id, '0']) {
    const ranks = colosseumRankings(await colo.rankings({ classId, seasonId }), session.userId);
    assert.equal(ranks.friends.find(row => row.user_id === session.userId)?.ranking_point, result.earnedCbp);
    assert.equal(ranks.self?.ranking_point, result.earnedCbp);
    assert.ok(ranks.durations.some(row => row.duration_id === user.duration_id));
  }
  const shop = await colo.rewards();
  const reward = shop.rewards.find(row => row.receive_status === 1 && row.need_cbp <= result.earnedCbp);
  assert.ok(reward);
  const exchange = await colo.exchangeRewards([reward]);
  assert.equal(exchange.rewards.find(row => row.reward_id === reward.reward_id)?.receive_status, 2);
  assert.equal(exchange.user_info[0]?.cbp, result.earnedCbp - reward.need_cbp);
  const next = nextColosseumRewardStage(exchange.stages, Number(exchange.user_info[0]?.stage_id));
  assert.ok(next);
  assert.equal((await colo.rewards(next.stage_id)).user_info[0]?.stage_id, String(next.stage_id));

  const { colosseum_shop_ticket: ticketsPerGem, max_colosseum_ticket: capacity } = session.init.defines!;
  const gems = store.get('team').brave_coin!;
  assert.ok(gems > 0);
  const bought = await colo.buyTickets({ tickets: ticketsPerGem, ticketsPerGem, capacity });
  assert.equal(bought.team_info[0].colosseum_ticket, ticketsPerGem);
  assert.equal(bought.team_info[0].brave_coin, gems - 1);
  await colo.battleEnd(report);
  assert.equal(store.get('team').colosseum_ticket, ticketsPerGem);
  assert.equal((await colo.info()).user_info[0]?.cbp, result.earnedCbp - reward.need_cbp);
});
