import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import { createApi, type ApiReply } from '../src/api/generated.ts';
import { Battle } from '../src/battle/engine.ts';
import { buildParty, buildWaves } from '../src/battle/setup.ts';
import { setTableSource } from '../src/data/tables.ts';
import { createStore } from '../src/game/store.ts';
import { BfClient } from '../src/net/client.ts';
import * as metadata from '../src/net/keys.generated.ts';

const SERVER = process.env.BF_SERVER ?? 'http://127.0.0.1:9960';
setTableSource(async url => JSON.parse(await readFile(new URL(`../public${url}`, import.meta.url), 'utf8')));

test('LIVE: typed guest creation, deck save, and tutorial mission', async () => {
  const client = new BfClient(() => metadata, SERVER);
  const storage = new Map<string, string>();
  const device = client.getDeviceId({
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => void storage.set(key, value),
  });
  let gumiId: string;
  try {
    gumiId = String((await client.guestLogin(device)).game_user_id);
  } catch {
    throw new Error('Guest login failed');
  }

  const replies: ApiReply[] = [];
  const store = createStore();
  const api = createApi({
    async call(requestClass, encoded) {
      let wire;
      try {
        wire = await client.call(requestClass, encoded);
      } catch {
        throw new Error(`${requestClass} transport failed`);
      }
      if (requestClass === 'CreateUserRequest' || requestClass === 'DeckEditRequest') {
        assert.equal(Object.keys(wire).length, 0, `${requestClass} acknowledgment has fields`);
      }
      return wire;
    },
  }, reply => {
    replies.push(reply);
    store.applyResponse(reply);
  });

  const login = { gumi_live_userid: gumiId };
  const initial = await api.initialize({ loginInfo: [login] });
  assert.ok(initial.progression.length > 0);
  assert.equal(initial.loginInfo[0].user_id, '');
  assert.equal(store.get('user').user_id, '');
  const created = await api.createUser({
    loginInfo: [{ ...login, handle_name: 'ApiTest' }],
    selectedElement: [{ element: 1 }],
  });
  assert.deepEqual(created, {});
  const user = await api.getUserInfo({ loginInfo: [login] });
  const profile = user.loginInfo?.[0];
  assert.equal(profile?.handle_name, 'ApiTest');
  assert.ok(profile?.user_id);
  const identity = { ...login, user_id: profile.user_id };
  const zelBefore = user.teamInfo?.[0].zel;
  assert.equal(typeof zelBefore, 'string');
  assert.ok(user.unitInfo?.length);
  const deck = (user.partyDeckInfo ?? []).filter(row => row.deck_type === 1 && row.deck_num === 0);
  assert.ok(deck.length > 0);
  const edited = await api.deckEdit({ loginInfo: [identity], partyDeckInfo: deck, teamInfo: [{ activeDeck: 0 }] });
  assert.deepEqual(edited, {});

  const friends = await api.friendGet({ loginInfo: [identity] });
  assert.ok(Array.isArray(friends.friend_info));
  const banners = await api.gachaList({ loginInfo: [identity] });
  assert.ok(banners.gachaCategories.length > 0);

  const start = await api.missionStart({
    loginInfo: [identity],
    start_info: [{ mission_id: 1, deck_num: 0, reinforce_user_id: '', friend_point: 0, reinforce_info: '' }],
  });
  const [mission] = start.mission_num;
  const party = await buildParty(user.unitInfo.map(unit => ({ ...unit, is_new: unit.is_new ? '1' : '0' })));
  const waves = buildWaves({
    serial: mission.serial_id, dropInfo: mission.drop_info,
    groups: start.battle_groups.map(group => ({ ...group, boss_flag: group.boss_flag ? '1' : '0' })), monsterGroups: [...start.battle_monster_groups],
    monsters: [...start.monsters], raw: {},
  });
  const battle = new Battle(party, waves, 7);
  battle.start();
  for (let turns = 0; !battle.over && turns < 200; turns++) battle.playTurn(battle.autoOrders());
  const result = battle.result;
  assert.equal(result.win, true);

  const end = await api.missionEnd({
    loginInfo: [identity],
    mission_num: [{ ...mission, mission_status: 2 }],
    battle_result: [{
      use_item_log: '', zel: result.zel, karma: result.karma, clear_turns: String(result.turns),
      item_rewards: '', unit_rewards: '', battle_crystal_num: result.bcCollected, heart_crystal_num: result.hcCollected,
      max_turn_damage: result.maxTurnDamage, max_turn_spark_cnt: 0, spark_cnt: 0, skill_use_cnt: result.burstsUsed,
      mimic_cnt: 0, one_attack_damage: result.oneAttackDamage,
    }],
    party_deck_info: deck,
  });
  assert.equal(end.reward_info[0].clear_mission_id, 1);
  const zelAfter = end.team_info?.[0].zel;
  assert.ok(zelAfter !== undefined && zelBefore !== undefined && BigInt(zelAfter) > BigInt(zelBefore));
  assert.deepEqual(replies.map(reply => reply.requestClass), [
    'InitializeRequest', 'CreateUserRequest', 'GetUserInfoRequest', 'DeckEditRequest',
    'FriendGetRequest', 'GachaListRequest', 'MissionStartRequest', 'MissionEndRequest',
  ]);

  const slices = ['units', 'items', 'decks', 'clearMissions', 'gifts'] as const;
  const freshStore = createStore();
  const refresh = createApi(client, freshStore.applyResponse);
  try {
    await refresh.getUserInfo({ loginInfo: [identity] });
  } catch {
    throw new Error('GetUserInfo reconciliation failed');
  }
  for (const slice of slices) {
    const actual = new Map<string | number, unknown>(store.get(slice));
    const expected = new Map<string | number, unknown>(freshStore.get(slice));
    assert.ok(isDeepStrictEqual(actual, expected), `${slice} differs from refreshed snapshot`);
  }
  for (const field of ['level', 'exp', 'energy', 'zel', 'karma'] as const) {
    assert.ok(store.get('team')[field] === freshStore.get('team')[field], `team.${field} differs from refreshed snapshot`);
  }
});
