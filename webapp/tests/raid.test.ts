import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { codecs, createApi, type RaidBattleOpenResp, type RaidChatLog, type RaidRoomResp } from '../src/api/generated.ts';
import { applyRaidFieldItem, buildRaidBattle } from '../src/battle/raid.ts';
import { setTableSource } from '../src/data/tables.ts';
import { createRaidService, type RaidBattleUpdate } from '../src/game/services/raid.ts';
import { createStore } from '../src/game/store.ts';
import { loadRaidMasters, parseRaidRoomCode, raidChat, raidField, raidLobby, raidMap, raidRoomCode } from '../src/screens/raid/viewModel.ts';

const room = { worldId: '1', roomId: '42' };
const run = { ...room, runId: '7' };
const identity = { gumi_live_userid: 'g1', user_id: 'u1' };
const setLocalTables = () =>
  setTableSource(async url => JSON.parse(await readFile(new URL(`../public${url}`, import.meta.url), 'utf8')));

test('raid request encoding keeps room, run and battle identifiers separate', async () => {
  const sent: { name: string; body: unknown }[] = [];
  let release!: () => void;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  const api = createApi({ async call(name, body) {
    sent.push({ name, body });
    await waiting;
    return { '8iBuZa3n': [], uwH62EZy: [] };
  } }, () => {});
  const raid = createRaidService(() => api, () => identity, createStore());
  const joined = raid.joinRoom({ ...room, password: '0042' });
  assert.equal(raid.joinRoom({ ...room, password: '0042' }), joined);
  await assert.rejects(raid.joinRoom({ ...room, password: '0043' }), /already pending/i);
  release();
  await joined;
  assert.deepEqual(sent, [{
    name: 'RaidEnterRequest',
    body: { IKqx1Cn9: [{ iN7buP2h: 'g1', h7eY3sAK: 'u1' }], '8iBuZa3n': [{ '43hMuY2I': '1', '8VYd6xSX': '42', '4WSu1irc': '0042' }] },
  }]);
  assert.deepEqual(codecs.RaidBattleProgressReq.encode({
    login_info: [identity], room: [{ world_id: '1', room_id: '42' }], run: [{ run_id: '7' }],
    battle: [{ serial: '9000000001', boss_id: '2' }],
    events: [{ event_id: '9007199254740999', type: 1, params: '2:20:5' }],
  }), {
    IKqx1Cn9: [{ iN7buP2h: 'g1', h7eY3sAK: 'u1' }], '8iBuZa3n': [{ '43hMuY2I': '1', '8VYd6xSX': '42' }],
    g97TWISb: [{ ja39HMLq: '7' }], yL3Yrf1M: [{ '1kisc6IF': '9000000001', SP29fLtH: '2' }],
    QP4cwt7n: [{ o96QPNZn: '9007199254740999', NH65Wj0f: 1, xIB0C8PN: '2:20:5' }],
  });
});

test('lobby distinguishes host, ready guest, midway entrant, kicked player and uncollected result', () => {
  const shared = { world_id: '1', room_id: '42', master_user_id: 'h', mission_id: '2000', quick_start_flg: 0 };
  const makeLobby = (user_id: string, options: { active?: boolean; status?: number; ready?: number; kicked?: number } = {}) =>
    raidLobby({
      rooms: [{ ...shared, mission_start_flg: Number(options.active ?? false), mission_joinable_rest_time: 66 }],
      members: [{ user_id, aube: 2, current_room_mission_id: 7, mission_status: options.status ?? 0,
        ready: options.ready ?? 0, kicked_flg: options.kicked ?? 0 }],
    } as RaidRoomResp, user_id);
  assert.equal(makeLobby('h').action, 'start');
  assert.equal(makeLobby('g').action, 'ready');
  assert.equal(makeLobby('g', { ready: 1 }).action, 'unready');
  assert.equal(makeLobby('g', { active: true }).action, 'join-midway');
  assert.equal(makeLobby('g', { active: true, status: 1 }).action, 'sortie');
  assert.equal(makeLobby('g', { active: true, status: 4 }).action, 'results');
  assert.equal(makeLobby('g', { kicked: 1 }).kind, 'kicked');
  assert.deepEqual(parseRaidRoomCode(raidRoomCode(shared)!), room);
  assert.equal(raidRoomCode({ ...shared, quick_start_flg: 1 }), undefined);
  assert.equal(parseRaidRoomCode('1:42:0042'), undefined);
});

test('raid masters, directed movement, harvest limits and exact chat cursors', async () => {
  setLocalTables();
  const masters = await loadRaidMasters();
  const mission = masters.missions.find(row => row.id === 2000)!;
  assert.equal(mission.name, 'Fire Eater');
  assert.ok(masters.maps.some(row => row.map_id === mission.map_id));
  assert.ok(masters.encounters.some(row => row.mission_id === mission.id));
  const map = raidMap(mission, masters, 1, new Map([[2, 1_000]]));
  assert.equal(map.points.find(point => point.id === 1)?.camp, true);
  assert.equal(map.points.find(point => point.id === 2)?.picksLeft, 0);
  assert.equal(map.points.find(point => point.id === 4)?.canMove, true);
  const chat = (log_id: string) => ({ log_id } as RaidChatLog);
  const first = chat('9007199254740992');
  const second = chat('9007199254740993');
  assert.deepEqual(raidChat([second], [first, second]), { messages: [first, second], cursor: second.log_id });
});

function openingBattle() {
  return {
    rooms: [], members: [],
    room_mission: [{ mission_id: '2000', result: 1, rest_time: 10, attainment: '', point_set_item: '' }],
    mission_users: [{ user_id: 'u1', now_point: 4, player_rest: 3, battle_num: 44, search_info: '2:2' }],
    bosses: [{ mission_boss_id: '1', now_hp: '40000', current_point: 4, visible_flg: 1 }],
    party: [{
      user_id: 'u1', user_unit_id: '100', unit_id: '10011', unit_lv: 1, member_type: 0, disp_order: 0,
      max_hp: '2000', now_hp: '1600', bb_gauge: 100, sb_gauge: 0, hel: 120, friend_id: '', unit_type_id: '1', img_type: 1,
    }],
    battle_status: [{ serial: '44', next_event_id: '9' }],
    battle_info: [{ room_mission_id: '7', point_num: 4, boss_id: '1' }],
    battle_groups: [{ battle_monster_group_id: 1, battle_order: 1 }],
    battle_monster_groups: [
      { battle_monster_group_id: 1, monster_id: 20, group_order: 0, position: '0:0' },
      { battle_monster_group_id: 1, monster_id: 21, group_order: 1, position: '0:0' },
    ],
    monsters: [20, 21].map(monster_id => ({
      monster_id, base_name: 'Boss', hp: 40_000, atk: 70, def: 0, element: 2, unit_id: 10011,
      damage_frame: '1:100', drop_check_count: 0, max_zel_drop: 0, max_karma_drop: 0,
    })),
    boss_parts: [20, 21].map(monster_id => ({
      monster_id: String(monster_id), body_flg: Number(monster_id === 20), total_recover: 0, now_hp: '40000',
    })),
    units: [{
      user_unit_id: 100, unit_id: 10011, unit_lvl: 1, unit_type_id: 1,
      base_hp: 2000, base_atk: 500, base_def: 100, base_rec: 100,
      add_hp: 0, ext_hp: 0, add_atk: 0, ext_atk: 0, add_def: 0, ext_def: 0, add_rec: 0, ext_rec: 0,
      is_new: false,
    }],
    ais: [],
  } as RaidBattleOpenResp;
}

test('field items heal, revive and fill only eligible raid party slots', () => {
  const injured = openingBattle().party[0]!;
  const fallen = { ...injured, disp_order: 1, now_hp: '0', bb_gauge: 0 };
  const party = [injured, fallen];
  const cure = { skill_type: '2', target_area: 2, passive_skill_info: '100,120,0,0' };
  const healed = applyRaidFieldItem(party, cure, { random: () => 0 })!;
  assert.deepEqual(healed.map(unit => unit.now_hp), ['1832', '0']);
  const revive = { skill_type: '12', target_area: 1, passive_skill_info: '1' };
  assert.equal(applyRaidFieldItem(party, revive, { targetSlot: 0 }), undefined);
  assert.equal(applyRaidFieldItem(party, revive, { targetSlot: 1 })?.[1]?.now_hp, '20');
  const fill = { skill_type: '4', target_area: 2, passive_skill_info: '0,100' };
  const charged = applyRaidFieldItem(party, fill, { skillTiers: new Map([[0, 2], [1, 2]]) })!;
  assert.deepEqual(charged.map(unit => unit.sb_gauge), [100, 0]);
  assert.equal(party[0]?.now_hp, '1600');
});

test('raid battle retries preserve event ids and do not replay a local enemy phase', async () => {
  setLocalTables();
  const opening = openingBattle();
  const writes: RaidBattleUpdate[] = [];
  let closed = 0;
  let mainHp = 40_000;
  let won = false;
  const state = () => ({
    ...opening, bosses: [{ ...opening.bosses[0]!, now_hp: String(mainHp) }],
    room_mission: [{ ...opening.room_mission[0], result: won ? 2 : 1 }] as const,
  });
  const controller = await buildRaidBattle({
    async updateBattle(input) {
      writes.push(input);
      if (writes.length === 1) return state();
      if (writes.length === 3) throw new Error('Lost enemy phase reply');
      const event = input.events?.[0];
      if (event) mainHp -= Number(event.params.split(':').at(-1));
      return { ...state(), acks: event && [{ event_id: event.event_id }] };
    },
    async restartBattle() { return { ...state(), boss_parts: [opening.boss_parts![0]!] }; },
    async endBattle() { closed++; return state(); },
  }, run, 'u1', opening, { seed: 42 });

  assert.equal(raidField(opening, 'u1', 0, 2_001).seconds, 8);
  assert.equal(controller.battle.party[0]?.hp, 1600);
  assert.ok(controller.battle.party[0]?.burst);
  assert.equal(controller.battle.party[0]?.bc, controller.battle.party[0]?.burst?.cost);
  const actor = controller.battle.party[0]!;
  controller.start();
  assert.ok(controller.act(actor.key, 'attack', 'w0e0').some(event => event.t === 'hit'));
  await assert.rejects(controller.endTurn(), /acknowledgements/);
  assert.deepEqual(controller.act(actor.key, 'guard'), []);
  await assert.rejects(controller.endTurn(), /Lost enemy phase reply/);
  assert.deepEqual(writes[0]?.events, writes[1]?.events);
  assert.equal(writes[0]?.party?.[0]?.bb_gauge, 100);
  assert.equal(writes[0]?.events?.[0]?.event_id, '9');
  assert.equal(controller.battle.enemies[1]?.hp, 0, 'Restart omitted the broken part');
  const health = actor.hp;
  const turn = await controller.endTurn();
  assert.equal(turn.events.filter(event => event.t === 'enemyPhase').length, 1);
  assert.equal(controller.battle.turn, 2);
  assert.equal(actor.hp, health);
  assert.deepEqual(writes[2]?.party, writes[3]?.party);
  assert.deepEqual(writes[3]?.events, []);

  mainHp = 0;
  won = true;
  const sharedResult = await controller.sync();
  assert.deepEqual(sharedResult.events, [{ t: 'end', win: true }]);
  assert.equal(controller.battle.result.win, true);
  await controller.finish();
  await controller.finish();
  assert.equal(closed, 1);
});

test('killing the body ends the encounter with living side parts and an unacted ally', async () => {
  setLocalTables();
  const initial = openingBattle();
  const opening: RaidBattleOpenResp = {
    ...initial,
    party: [...initial.party, { ...initial.party[0]!, user_unit_id: '101', member_type: 1, disp_order: 1 }],
    units: [...initial.units!, { ...initial.units![0]!, user_unit_id: 101 }],
    boss_parts: initial.boss_parts!.map(row => row.body_flg === 1 ? { ...row, now_hp: '1' } : row),
    bosses: initial.bosses.map(row => ({ ...row, now_hp: '1' })),
  };
  const won: RaidBattleOpenResp = {
    ...opening, room_mission: [{ ...opening.room_mission[0], result: 2 }],
    bosses: opening.bosses.map(row => ({ ...row, now_hp: '0' })),
  };
  let writes = 0;
  const controller = await buildRaidBattle({
    async updateBattle({ events }) {
      writes++;
      assert.deepEqual(events, [{ event_id: '9', type: 1, params: '1:20:1' }]);
      return { ...won, acks: [{ event_id: '9' }] };
    },
    async restartBattle() { assert.fail('Closing the encounter should not restart it'); },
    async endBattle() { return won; },
  }, run, 'u1', opening, { seed: 42 });

  controller.start();
  const [actor, ally] = controller.battle.party;
  assert.ok(controller.battle.canAct(ally!));
  const events = controller.act(actor!.key, 'attack', 'w0e0');
  assert.ok(events.some(event => event.t === 'end' && event.win));
  assert.equal(controller.battle.enemies[1]?.hp, 40_000);
  assert.equal(controller.battle.over, true);
  assert.equal((await controller.finish()).field.room_mission[0].result, 2);
  assert.equal(writes, 1);
});
