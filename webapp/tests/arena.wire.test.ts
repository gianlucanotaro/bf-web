import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApi } from '../src/api/generated.ts';
import { createArenaService } from '../src/game/services/arena.ts';
import { Session } from '../src/game/session.ts';
import { createStore } from '../src/game/store.ts';
import { BfClient } from '../src/net/client.ts';
import * as metadata from '../src/net/keys.generated.ts';

test('LIVE: Arena offer, battle snapshots, settlement, rankings and refill', async () => {
  const client = new BfClient(() => metadata, process.env.BF_SERVER ?? 'http://127.0.0.1:9960');
  const store = createStore();
  const api = createApi({ call: (c, e) => client.call(c, e) }, r => store.applyResponse(r));
  const session = new Session(client, store, () => api);
  const storage = new Map<string, string>();
  assert.equal(await session.start({
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => void storage.set(key, value),
  }), true);
  await session.createUser(`Arena${Date.now() % 100000}`, 1);
  const arena = createArenaService(() => api, () => ({ gumi_live_userid: session.gumiId, user_id: session.userId }), store);

  const init = await arena.start();
  assert.equal(init.arena_info[0]?.arena_rank_id, '1');
  const info = await arena.info();
  assert.equal(info.arena_info[0]?.ranking_point, 0);
  const orbs = info.team_info[0].fight_point!;
  assert.ok(orbs > 0);
  const gems = info.team_info[0].brave_coin!;
  const [{ user_id: enemyUserId }] = (await arena.matching()).enemy;
  assert.notEqual(enemyUserId, session.userId);

  const battle = await arena.battleStart({ enemyUserId });
  const enemy = battle.enemy_info[0]!;
  const party = JSON.parse(enemy.party);
  const units = JSON.parse(enemy.units);
  assert.equal(enemy.user_id, enemyUserId);
  assert.equal(JSON.parse(enemy.team).P_USER_ID, enemyUserId);
  assert.ok(party.length > 0);
  assert.ok(party.every((member: { P_USER_UNIT_ID: string }) =>
    units.some((unit: { P_USER_UNIT_ID: string }) => unit.P_USER_UNIT_ID === member.P_USER_UNIT_ID)));
  assert.ok(battle.ais.length > 0);
  assert.equal(store.get('team').fight_point, orbs - 1);

  const restart = await arena.battleRestart();
  assert.deepEqual(restart.enemy_info, battle.enemy_info);
  assert.deepEqual(restart.ais, battle.ais);
  const ownUnits = JSON.parse(restart.party_info![0]!.units);
  assert.ok(ownUnits.length > 0);
  assert.ok(ownUnits.every((unit: { P_USER_UNIT_ID: string }) => store.get('units').has(unit.P_USER_UNIT_ID)));
  assert.equal(store.get('team').fight_point, orbs - 1);

  const report = { battleId: enemy.battle_id, won: true, stats: { defeat_unit_cnt: '2', b_crystal_cnt: '9' } };
  const end = await arena.battleEnd(report);
  const result = end.result[0]!;
  assert.equal(result.battle_id, String(enemy.battle_id));
  assert.equal(result.result, '1');
  assert.ok(result.after_point > 0);
  assert.equal(store.get('arena').standing?.ranking_point, result.after_point);
  assert.equal(store.get('arena').archive?.arena_defeat_unit_cnt, 2);
  assert.deepEqual((await arena.battleEnd(report)).result, end.result);
  assert.equal((await arena.info()).arena_info[0]?.battle_cnt, 1);
  assert.equal(store.get('team').fight_point, orbs - 1);
  await arena.retire(enemy.battle_id);

  const [ranking, friends] = await Promise.all([arena.ranking(), arena.friends()]);
  assert.ok(ranking.every((row, index) => row.info_type === 0 && row.position === index + 1 && row.user_id !== session.userId));
  assert.deepEqual(friends, []);

  for (let left = orbs - 1; left > 0; left--) {
    const offer = (await arena.matching()).enemy[0]!;
    const opened = await arena.battleStart({ enemyUserId: offer.user_id });
    await arena.retire(opened.enemy_info[0]!.battle_id);
    assert.equal(store.get('team').fight_point, left - 1);
  }
  const offer = (await arena.matching()).enemy[0]!;
  await assert.rejects(arena.battleStart({ enemyUserId: offer.user_id }), /no Arena Orbs left/i);

  const refillCost = session.init.defines!.fight_point_heal_count;
  assert.ok(gems >= refillCost);
  const restore = await arena.refillOrbs(refillCost);
  assert.equal(restore.team_info[0].fight_point, restore.team_info[0].max_fight_point);
  assert.equal(store.get('team').fight_point, restore.team_info[0].fight_point);
  assert.equal(store.get('team').brave_coin, (end.team_info[0].brave_coin ?? gems) - refillCost);
  assert.deepEqual((await arena.battleEnd(report)).result, end.result);
  assert.equal(store.get('team').fight_point, restore.team_info[0].fight_point);

  // Choosing the Arena squad is a DeckEdit team node; the refreshed team reports it.
  const refreshed = await arena.setArenaDeck(2);
  assert.equal(refreshed.teamInfo?.[0].arena_deck_num, 2);
  assert.equal(store.get('team').arena_deck_num, 2);
});
