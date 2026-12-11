import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import { createApi, type RaidFieldResp } from '../src/api/generated.ts';
import { buildRaidBattle } from '../src/battle/raid.ts';
import { setTableSource } from '../src/data/tables.ts';
import { createRaidService, type RaidRoomRef, type RaidRunRef } from '../src/game/services/raid.ts';
import { Session } from '../src/game/session.ts';
import { createStore } from '../src/game/store.ts';
import { BfClient } from '../src/net/client.ts';
import * as metadata from '../src/net/keys.generated.ts';
import { loadRaidMasters, raidBagFinds, raidField, raidMap } from '../src/screens/raid/viewModel.ts';

function pathTo(connections: ReturnType<typeof raidMap>['connections'], from: number, to: number) {
  const paths = new Map([[from, [from]]]);
  for (const [point, path] of paths) {
    if (point === to) return path.slice(1);
    for (const edge of connections) {
      if (edge.from === point && !paths.has(edge.to)) paths.set(edge.to, [...path, edge.to]);
    }
  }
  assert.fail(`No raid route from ${from} to ${to}`);
}

test('LIVE: solo quick raid, field supplies, auto battle and payout', { timeout: 90_000 }, async t => {
  setTableSource(async url => JSON.parse(await readFile(new URL(`../public${url}`, import.meta.url), 'utf8')));
  const client = new BfClient(() => metadata, 'http://127.0.0.1:9960',
    (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(4_000) }));
  const store = createStore();
  const api = createApi({ call: (name, body) => client.call(name, body) }, store.applyResponse);
  const session = new Session(client, store, () => api);
  const device = new Map<string, string>();
  assert.equal(await session.start({
    getItem: key => device.get(key) ?? null,
    setItem: (key, value) => void device.set(key, value),
  }), true);
  await session.createUser(`RS${Date.now() % 10000000}`, 1);
  const userId = session.userId;
  assert.ok(userId);
  const raid = createRaidService(() => api, () => ({ gumi_live_userid: session.gumiId, user_id: userId }), store);
  assert.equal((await raid.info()).user[0].agreement, 0);
  const terms = await raid.acceptTerms();
  assert.equal(terms.user[0].agreement, 1);
  const missionId = '2000';
  assert.ok(terms.permit.some(row => row.mission_id === missionId));
  const masters = await loadRaidMasters();
  const mission = masters.missions.find(row => String(row.id) === missionId);
  assert.ok(mission);
  const world = (await raid.worlds()).worlds.find(row => row.open_flg === 1);
  assert.ok(world);
  const worldId = world.world_id;

  const deadline = Date.now() + 55_000;
  let room: RaidRoomRef | undefined;
  let run: (RaidRunRef & { quick: true }) | undefined;
  let collected = false;
  let failed = false;
  try {
    const quick = await raid.quickStart({ worldId, missionId });
    const created = quick.rooms[0];
    assert.ok(created?.room_id);
    room = { worldId: created.world_id, roomId: created.room_id };
    assert.equal(created.quick_start_flg, 1);
    assert.equal(created.mission_id, missionId);
    assert.equal(created.master_user_id, userId);
    assert.deepEqual(quick.members.map(row => row.user_id), [userId]);
    assert.equal(quick.user[0].aube, terms.user[0].aube);

    let field = await raid.start({ ...room, masterId: userId });
    const runId = field.members.find(row => row.user_id === userId)?.current_room_mission_id;
    assert.ok(runId);
    const ref = run = { ...room, runId: String(runId), quick: true };
    assert.equal((await raid.info()).user[0].aube, terms.user[0].aube - 1);
    const self = (snapshot: RaidFieldResp) => {
      const member = snapshot.mission_users.find(row => row.user_id === userId);
      assert.ok(member, 'The guest should be a participant in the run');
      return member;
    };
    const mapAt = () => raidMap(mission, masters, self(field).now_point, raidField(field, userId, Date.now()).harvests);
    const move = async (point: number) => {
      field = await raid.move(ref, point);
      assert.equal(self(field).now_point, point);
    };

    const boss = field.bosses.find(row => row.visible_flg === 1 && BigInt(row.now_hp) > 0n);
    assert.ok(boss);
    const bossHp = (snapshot: RaidFieldResp) => {
      const entry = snapshot.bosses.find(row => row.mission_boss_id === boss.mission_boss_id);
      assert.ok(entry, 'The encounter should appear in the field snapshot');
      return BigInt(entry.now_hp);
    };
    const map = mapAt();
    const origin = self(field).now_point;
    const direct = pathTo(map.connections, origin, boss.current_point);
    const harvestable = new Set(masters.harvests.filter(row => row.mission_id === mission.id && row.item_info)
      .map(row => row.point_id));
    const harvestPoint = [origin, ...direct].find(point => harvestable.has(point))
      ?? map.points.find(row => row.canMove && harvestable.has(row.id))?.id;
    assert.ok(harvestPoint, 'The map should have a reachable harvest point');
    const path = [
      origin, ...pathTo(map.connections, origin, harvestPoint),
      ...pathTo(map.connections, harvestPoint, boss.current_point),
    ];
    const rested = new Set<number>();
    let finds: ReturnType<typeof raidBagFinds> = [];
    for (const [index, point] of path.entries()) {
      if (index > 0) await move(point);
      if (map.points.some(row => row.id === point && row.camp) && !rested.has(point)) {
        field = await raid.camp({ ref: run, step: 'start' });
        assert.equal(self(field).camp_flg, 1);
        const interval = masters.worlds.find(row => String(row.id) === worldId)?.interval_sec ?? 4;
        await delay(interval * 1000 + 150);
        field = await raid.camp({ ref: run, step: 'rest' });
        assert.equal(self(field).camp_flg, 1);
        field = await raid.camp({ ref: run, step: 'end' });
        assert.equal(self(field).camp_flg, 0);
        rested.add(point);
      }
      if (point === harvestPoint && finds.length === 0) {
        const before = mapAt().points.find(row => row.id === point)!.picksLeft;
        const bagBefore = field.bag;
        field = await raid.harvest({ ref: run, point });
        assert.equal(mapAt().points.find(row => row.id === point)!.picksLeft, before - 1);
        finds = raidBagFinds(bagBefore, field.bag);
        assert.ok(finds.length, 'Harvest should put supplies in the bag');
      }
    }

    let attempts = 0;
    let turns = 0;
    let wipes = 0;
    let refills = 0;
    while (field.room_mission[0].result === 1) {
      assert.ok(Date.now() < deadline && attempts < 12 && turns < 150, 'Solo raid exceeded its battle budget');
      const encounter = raidField(field, userId, Date.now()).encounter;
      assert.equal(encounter?.mission_boss_id, boss.mission_boss_id);
      const hearts = self(field).player_rest;
      const before = bossHp(field);
      const opening = await raid.startBattle({ ...run, missionId, point: boss.current_point, bossId: boss.mission_boss_id });
      const controller = await buildRaidBattle(raid, run, userId, opening, { seed: 100 + attempts++ });
      assert.ok(controller.start().some(event => event.t === 'turn'));
      while (!controller.battle.over) {
        assert.ok(Date.now() < deadline && ++turns <= 150, 'Solo raid exceeded its turn budget');
        for (const { key, action, target } of controller.battle.autoOrders()) controller.act(key, action, target, 0);
        if (!controller.battle.over) await controller.endTurn();
      }
      ({ field } = await controller.finish());
      assert.equal(self(field).battle_num, 0);
      assert.ok(bossHp(field) < before, 'Auto battle should make persisted progress against the boss');
      if (controller.battle.result.win) break;

      wipes++;
      assert.equal(self(field).player_rest, hearts - 1, 'A wipe spends one heart');
      assert.ok(field.party.filter(row => row.user_id === userId).every(row => row.now_hp === row.max_hp));
      if (self(field).player_rest === 0) {
        const wallet = (await raid.refreshAccount()).teamInfo?.[0]?.brave_coin;
        assert.ok(wallet && wallet > 0, 'The guest should have a gem for a heart refill');
        const filled = await raid.refill({ kind: 'hearts', cost: 1, ref: run });
        assert.equal(filled.mission_users?.find(row => row.user_id === userId)?.player_rest, 1);
        assert.equal(filled.team_info[0].brave_coin, wallet - 1);
        refills++;
        field = await raid.pollField(run);
      }
      const nearby = mapAt().points.find(row => row.canMove);
      assert.ok(nearby, 'Need a reachable point to clear the post-battle cooldown');
      await move(nearby.id);
      await move(boss.current_point);
    }

    assert.equal(field.room_mission[0].result, 2);
    assert.equal(bossHp(field), 0n);
    const result = await raid.collect(run);
    collected = true;
    assert.equal(result.result[0].first_clear_flg, 1);
    for (const type of [3, 11]) {
      assert.ok(result.rewards?.some(row => row.present_type === type && row.target_cnt > 0));
    }
    for (const find of finds) {
      assert.ok(result.rewards?.some(row => row.present_type === 4 && row.reward_type === 2
        && row.target_id === String(find.itemId) && row.target_cnt >= find.count));
    }
    const account = await raid.info();
    assert.ok(account.clear.some(row => row.mission_id === missionId));
    for (const user of [result.user[0], account.user[0]]) {
      assert.equal(user.login_room_id, '');
      assert.equal(user.login_world_id, '');
    }
    t.diagnostic(`Mission ${missionId}: ${attempts} encounters, ${turns} turns, ${wipes} wipes, ${refills} heart refills`);
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    if (!collected) {
      try {
        if (!room) {
          const { login_world_id, login_room_id } = (await raid.info()).user[0];
          if (login_room_id) room = { worldId: login_world_id, roomId: login_room_id };
        }
        if (room && !run) {
          const lobby = await raid.pollRoom(room);
          const runId = lobby.members.find(row => row.user_id === userId)?.current_room_mission_id;
          if (runId) run = { ...room, runId: String(runId), quick: true };
        }
        if (run) await raid.retire(run);
        else if (room) await raid.dissolveRoom(room);
      } catch (cleanupError) {
        if (!failed) throw cleanupError;
        t.diagnostic(`Solo raid cleanup failed: ${String(cleanupError)}`);
      }
    }
  }
});
