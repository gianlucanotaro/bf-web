import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import { createApi, type RaidFieldResp } from '../src/api/generated.ts';
import { buildRaidBattle } from '../src/battle/raid.ts';
import { setTableSource } from '../src/data/tables.ts';
import { createRaidService, type RaidBattleRef, type RaidRoomRef, type RaidRunRef } from '../src/game/services/raid.ts';
import { Session } from '../src/game/session.ts';
import { createStore } from '../src/game/store.ts';
import { BfClient } from '../src/net/client.ts';
import * as metadata from '../src/net/keys.generated.ts';

async function createGuest(name: string) {
  const client = new BfClient(() => metadata, process.env.BF_SERVER ?? 'http://127.0.0.1:9960');
  const store = createStore();
  const api = createApi({ call: (name, body) => client.call(name, body) }, store.applyResponse);
  const session = new Session(client, store, () => api);
  const device = new Map<string, string>();
  assert.equal(await session.start({
    getItem: key => device.get(key) ?? null,
    setItem: (key, value) => void device.set(key, value),
  }), true);
  await session.createUser(name, 1);
  const raid = createRaidService(() => api, () => ({ gumi_live_userid: session.gumiId, user_id: session.userId }), store);
  assert.equal((await raid.info()).user[0].agreement, 0);
  assert.equal((await raid.acceptTerms()).user[0].agreement, 1);
  return { id: session.userId, raid };
}

const missionId = '2000';
const bossId = '1';
const bossPoint = 4;
const boss = (field: RaidFieldResp) => field.bosses.find(row => row.mission_boss_id === bossId)!;

test('LIVE: ordinary raid room, guest sortie, shared boss HP, restart and independent payout', { timeout: 45_000 }, async () => {
  setTableSource(async url => JSON.parse(await readFile(new URL(`../public${url}`, import.meta.url), 'utf8')));
  const suffix = Date.now() % 10000000;
  const host = await createGuest(`RH${suffix}`);
  const guest = await createGuest(`RG${suffix}`);
  let room: RaidRoomRef | undefined;
  let run: RaidRunRef | undefined;
  let collected = false;
  try {
    const world = (await host.raid.worlds()).worlds.find(w => w.open_flg === 1);
    assert.ok(world);
    const worldId = world.world_id;
    assert.ok((await host.raid.info()).permit.some(row => row.mission_id === missionId));

    const created = await host.raid.createRoom(worldId, { missionId, password: '0420', allowKick: true });
    const roomId = created.rooms[0]!.room_id;
    room = { worldId, roomId };
    assert.equal(created.rooms[0]!.master_user_id, host.id);
    assert.equal(created.user?.[0]?.login_room_id, roomId);
    assert.equal((await guest.raid.searchRooms({ world_id: worldId })).find(row => row.room_id === roomId)?.password_flg, 1);
    await assert.rejects(guest.raid.joinRoom({ ...room, password: '0000' }), /password/i);
    const joined = await guest.raid.joinRoom({ ...room, password: '0420' });
    assert.deepEqual(new Set(joined.members.map(m => m.user_id)), new Set([host.id, guest.id]));

    const stamp = (await host.raid.sendStamp({ ref: room, stampId: 1 })).chat?.[0];
    assert.ok(stamp);
    assert.ok((await guest.raid.pollRoom(room)).chat?.some(row => row.log_id === stamp.log_id));
    assert.equal((await guest.raid.getChat(room, stamp.log_id)).chat?.length ?? 0, 0);
    await guest.raid.setReady({ ref: room, ready: 1 });
    assert.equal((await host.raid.pollRoom(room)).members.find(m => m.user_id === guest.id)?.ready, 1);
    const field = await host.raid.start({ ...room, masterId: host.id });
    const runId = String(field.members.find(m => m.user_id === host.id)!.current_room_mission_id);
    run = { ...room, runId };
    assert.equal(field.room_mission[0].result, 1);
    assert.equal((await guest.raid.pollRoom(room)).members.find(m => m.user_id === guest.id)?.mission_status, 1);
    const guestField = await guest.raid.start({ ...room, masterId: host.id });
    assert.equal(guestField.members.find(m => m.user_id === guest.id)?.current_room_mission_id, Number(runId));
    for (const player of [host, guest]) {
      assert.equal((await player.raid.info()).user[0].aube, 2);
      await player.raid.start({ ...room, masterId: host.id, resume: true });
      assert.equal((await player.raid.info()).user[0].aube, 2);
    }

    const { max_hp, ...starter } = field.party.find(unit => unit.user_id === host.id)!;
    const injuredHp = BigInt(max_hp) / 2n;
    await host.raid.updateFieldParty({ ref: run, party: [{ ...starter, now_hp: String(injuredHp) }] });
    await host.raid.camp({ ref: run, step: 'start' });
    const campTick = delay(4_200);
    const wallet = (await guest.raid.refreshAccount()).teamInfo?.[0]?.brave_coin;
    assert.ok(wallet && wallet > 0);
    const filled = await guest.raid.refill({ kind: 'orbs', cost: 1 });
    assert.equal(filled.user?.[0]?.aube, 3);
    assert.equal(filled.team_info[0].brave_coin, wallet - 1);
    assert.equal((await guest.raid.refill({ kind: 'orbs', cost: 1 })).team_info[0].brave_coin, wallet - 1);
    await campTick;
    const rested = await host.raid.camp({ ref: run, step: 'rest' });
    assert.equal(rested.mission_users.find(u => u.user_id === host.id)?.camp_flg, 1);
    assert.ok(BigInt(rested.party.find(unit => unit.user_unit_id === starter.user_unit_id)!.now_hp) > injuredHp);
    await host.raid.camp({ ref: run, step: 'end' });
    for (const player of [host, guest]) {
      await player.raid.move(run, 2);
      const picked = await player.raid.harvest({ ref: run, point: 2 });
      assert.match(picked.mission_users.find(u => u.user_id === player.id)!.search_info, /(?:^|,)2:1(?:,|$)/);
      assert.ok(picked.bag?.some(row => row.item_id && row.item_num === 1));
      assert.equal((await player.raid.move(run, bossPoint)).mission_users.find(u => u.user_id === player.id)?.now_point, bossPoint);
    }

    const opening = await host.raid.startBattle({ ...run, missionId, point: bossPoint, bossId });
    const other = await guest.raid.startBattle({ ...run, missionId, point: bossPoint, bossId });
    const initial = BigInt(boss(opening).now_hp);
    assert.ok(initial > 0n);
    const body = opening.boss_parts?.find(p => p.body_flg === 1);
    assert.ok(body);
    const hostBattle = await buildRaidBattle(host.raid, run, host.id, opening, { seed: 100 });
    const guestBattle: RaidBattleRef = { ...run, serial: other.battle_status![0]!.serial, bossId };
    assert.ok(hostBattle.start().some(event => event.t === 'turn'));
    const group = [...opening.battle_monster_groups!].sort((a, b) => a.group_order - b.group_order);
    const bodyFighter = hostBattle.battle.enemies[group.findIndex(row => String(row.monster_id) === body.monster_id)];
    assert.ok(bodyFighter);
    assert.ok(hostBattle.act(hostBattle.battle.party[0]!.key, 'attack', bodyFighter.key).some(event => event.t === 'hit'));
    const turn = await hostBattle.endTurn();
    assert.ok(turn.events.some(event => event.t === 'enemyPhase'));

    const before = BigInt(boss((await guest.raid.pollField(run))).now_hp);
    assert.ok(before > 1000n && before < initial);
    const hit = { event_id: other.battle_status![0]!.next_event_id, type: 1, params: `${bossId}:${body.monster_id}:1000` };
    for (let i = 0; i < 2; i++) {
      const reply = await guest.raid.updateBattle({ battle: guestBattle, events: [hit] });
      assert.equal(boss(reply).now_hp, String(before - 1000n));
      assert.ok(reply.acks?.some(a => a.event_id === hit.event_id));
    }
    const restart = await host.raid.restartBattle(hostBattle.ref);
    assert.equal(restart.battle_status![0]!.serial, hostBattle.ref.serial);
    assert.equal(restart.boss_parts?.find(part => part.body_flg === 1)?.now_hp, String(before - 1000n));

    // A deterministic final damage report exercises settlement without a long AI fight on guest squads.
    const finalId = String(BigInt(hit.event_id) + 1n);
    const end = await guest.raid.endBattle({
      battle: guestBattle, events: [{ event_id: finalId, type: 1, params: `${bossId}:${body.monster_id}:${before}` }],
    });
    assert.equal(end.room_mission[0].result, 2);
    assert.equal(boss(end).now_hp, '0');
    await hostBattle.sync();
    assert.equal(hostBattle.battle.result.win, true);
    await hostBattle.finish();
    for (const player of [guest, host]) {
      const result = await player.raid.collect(run);
      assert.equal(result.result[0].first_clear_flg, 1);
      assert.ok(result.rewards?.some(reward => reward.present_type === 3 && reward.target_cnt > 0));
      assert.ok(result.rewards?.some(reward => reward.reward_type === 2 && reward.present_type === 4));
      const retry = await player.raid.collect(run);
      assert.deepEqual(retry.rewards, result.rewards);
      assert.ok((await player.raid.info()).clear.some(row => row.mission_id === missionId));
    }
    collected = true;
    assert.equal((await host.raid.pollRoom(room)).rooms[0]?.mission_start_flg, 0);
  } finally {
    if (room) {
      try {
        if (run && !collected) {
          await Promise.allSettled([host.raid.retire(run), guest.raid.retire(run)]);
        }
        assert.equal((await guest.raid.leaveRoom(room)).user[0].login_room_id, '');
      } finally {
        assert.equal((await host.raid.dissolveRoom(room)).user[0].login_room_id, '');
      }
    }
  }
});
