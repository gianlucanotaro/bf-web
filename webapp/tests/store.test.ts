import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  codecs, createApi, type FriendInfo, type MissionRewardInfo, type ReinforcementInfo,
  type UserGiftInfo, type UserInfoResp, type UserUnitInfo, type UserWarehouseInfo,
} from '../src/api/generated.ts';
import { createStore, type Slices } from '../src/game/store.ts';
import { BfServerError } from '../src/net/client.ts';
import { headerView, observeHeader } from '../src/ui/chromeModel.ts';
import { observeUnitCount } from '../src/screens/units/viewModel.ts';

const userId = '9007199254740993';
const deck = { user_unit_id: '9007199254740995', deck_type: 1, deck_num: 0, member_type: 1, disp_order: 0 };
const reward: MissionRewardInfo = {
  clear_bonus: '', lvlup_flag: 0, before_level: 1, inc_exp: 5, reinforcement_request_state: 0,
  clear_dungeon_id: '1', clear_area_id: '1', clear_mission_id: 1, reward_units: '', zel: 100,
  karma: 200, guild_exp: 0, guild_karma: 0, guild_zel: 0, event_token: 0, repeat_clear_bonus: '',
};

function unit(id: number, level = 1): UserUnitInfo {
  return {
    user_unit_id: id, user_id: userId, unit_id: 10011, unit_type_id: 1, unit_lvl: level, exp: 0,
    total_exp: 0, base_hp: 1, add_hp: 0, ext_hp: 0, limit_over_hp: 0,
    base_atk: 1, add_atk: 0, ext_atk: 0, limit_over_atk: 0,
    base_def: 1, add_def: 0, ext_def: 0, limit_over_def: 0,
    base_rec: 1, add_rec: 0, ext_rec: 0, limit_over_rec: 0,
    unk: 0, element: '1', leader_skill_id: 0, bb_id: '0', bb_lvl: 0, sbb_id: '0', sbb_lvl: 0,
    equipitem_frame_id: 0, equipitem_id: 0, equipitem_frame_id2: 0, equipitem_id2: 0,
    received_order: id, unk2: 0, is_new: false, extra_passive_skill_id: 0, extra_passive_skill_id2: 0,
    add_extra_passive_skill_id: 0, unit_img_type: 0, omni_level: 0, ext_count: 0,
    fe_bp: 0, fe_used_bp: 0, fe_max_usable_bp: 0, fe_skill_info: '',
  };
}

function item(id: number): UserWarehouseInfo {
  return { instance_id: id, item_id: 1, item_num: 2, new_flg: 0, disp_order: 0 };
}

const gift: UserGiftInfo = {
  gift_identify_id: 7, user_id_from: '0', user_id_to: userId, gift_id: 1, gift_type: 1,
  item_id: 1, possession: 1, gift_date: '', gift_ymd: 0, recieve_flg: 0, unit_id: 0,
  handle_name: '', unit_img_type: 0, ep3_flg: 0, sex: 0, element: 0, hair_id: '0', arm_id: '0',
};

// Social fixtures contain only the fields the policy reads.
const friend = { user_id: userId, handle_name: 'Friend' } as FriendInfo;
const helper = { user_id: userId, handle_name: 'Helper' } as ReinforcementInfo;
const friendPoints = [{ friend_point_num: '0', normal_point_num: '0' }];

function userInfo(): UserInfoResp {
  return {
    loginInfo: [{ user_id: userId, handle_name: 'Tester', tutorial_status: 3, tutorial_end_flag: true }],
    teamInfo: [{ level: 1, energy: 6, zel: '90', karma: '50', reinforcement_deck: [1, 2] }],
    unitInfo: [unit(1), unit(2)], warehouseInfo: [item(1), item(2)],
    partyDeckInfo: [deck, { ...deck, member_type: 2 }, { ...deck, disp_order: 1 }, { ...deck, deck_num: 1 }],
    clearMissionInfo: [{ mission_id: 1, clear_cnt: 1, clear_date: 'yesterday' }, { mission_id: 2 }],
    giftInfo: [gift],
  };
}

test('snapshots are immutable and detached from decoded replies', () => {
  const store = createStore();
  const body = userInfo();
  store.applyResponse({ requestClass: 'GetUserInfoRequest', body });
  const units = store.get('units');
  const team = store.get('team');
  const row = units.get('1')!;
  assert.throws(() => Object.assign(row, { unit_lvl: 9 }), TypeError);
  assert.throws(() => Object.assign(team, { level: 9 }), TypeError);
  assert.throws(() => Array.prototype.push.call(team.reinforcement_deck, 3), TypeError);
  assert.throws(() => Map.prototype.set.call(units, '3', row), TypeError);
  units.forEach((_, __, view) => assert.equal(view, units));
  Object.assign(body.unitInfo![0]!, { unit_lvl: 9 });
  Object.assign(body.teamInfo![0], { level: 9 });
  assert.equal(team.level, 1);
  assert.equal(row.unit_lvl, 1);
  store.applyResponse({ requestClass: 'GetUserInfoRequest', body: { unitInfo: [] } });
  assert.equal(store.get('units').size, 0);
  assert.equal(units.size, 2);
});

test('UserInfo, MissionEnd and GachaAction apply their keyed section policies', () => {
  const store = createStore();
  store.applyResponse({ requestClass: 'GetUserInfoRequest', body: userInfo() });
  const units = store.get('units');
  const decks = store.get('decks');
  const gifts = store.get('gifts');
  assert.equal(decks.size, 4);
  assert.equal(decks.get('1:0:1:0')?.user_unit_id, '9007199254740995');
  assert.equal(gifts.get(7)?.possession, 1);
  store.applyResponse({
    requestClass: 'MissionEndRequest',
    body: {
      loginInfo: [{ user_id: userId, handle_name: '', tutorial_status: 0, tutorial_end_flag: false }],
      team_info: [{ energy: 0, zel: '100' }], reward_info: [reward],
      unit_info: [unit(1, 9), unit(3), unit(3, 9)], warehouse_info: [{ ...item(2), item_num: 5 }],
      clear_mission_info: [{ mission_id: 1, clear_cnt: 2 }, { mission_id: 1, get_bc: 0 }, { mission_id: 3 }],
    },
  });
  assert.deepEqual(store.get('user'), { user_id: userId, handle_name: '', tutorial_status: 0, tutorial_end_flag: false });
  assert.deepEqual(store.get('team'), { level: 1, energy: 0, zel: '100', karma: '50', reinforcement_deck: [1, 2] });
  assert.equal(store.get('units').get('1'), units.get('1'));
  assert.equal(store.get('units').get('3')?.unit_lvl, 1);
  assert.deepEqual([...store.get('items').values()], [{ ...item(2), item_num: 5 }]);
  assert.deepEqual([...store.get('clearMissions').values()], [
    { mission_id: 1, clear_cnt: 2, clear_date: 'yesterday', get_bc: 0 }, { mission_id: 2 }, { mission_id: 3 },
  ]);

  const gacha = {
    ope_user_unit: [{ user_unit_id: 99, change_rate_info: '', gacha_effect_id: 0 }],
    team_info: [{ free_gems: 0 }] as const,
    unit_info: [unit(3, 9), unit(4)],
  };
  store.applyResponse({ requestClass: 'GachaActionRequest', body: gacha });
  assert.deepEqual([...store.get('units').keys()], ['1', '2', '3', '4']);
  assert.equal(store.get('units').get('3')?.unit_lvl, 1);
  assert.equal(store.get('team').zel, '100');
  assert.equal(store.get('team').free_gems, 0);
  assert.equal(store.get('decks'), decks);
  assert.equal(store.get('gifts'), gifts);

  const after = store.get('units');
  const team = store.get('team');
  store.applyResponse({ requestClass: 'GachaActionRequest', body: gacha });
  assert.equal(store.get('units'), after);
  assert.equal(store.get('team'), team);
});

test('absent sections preserve state, empty snapshots clear, and empty deltas preserve', () => {
  const store = createStore();
  store.applyResponse({ requestClass: 'GetUserInfoRequest', body: userInfo() });
  const sections = ['units', 'items', 'decks', 'clearMissions', 'gifts'] as const;
  const before = sections.map(slice => store.get(slice));
  store.applyResponse({ requestClass: 'GetUserInfoRequest', body: userInfo() });
  store.applyResponse({ requestClass: 'GetUserInfoRequest', body: {} });
  store.applyResponse({ requestClass: 'DeckEditRequest', body: {} });
  store.applyResponse({
    requestClass: 'MissionEndRequest',
    body: { reward_info: [reward], unit_info: [], clear_mission_info: [] },
  });
  sections.forEach((slice, i) => assert.equal(store.get(slice), before[i]));
  store.applyResponse({ requestClass: 'MissionEndRequest', body: { reward_info: [reward], warehouse_info: [] } });
  assert.equal(store.get('items').size, 0);
  store.applyResponse({
    requestClass: 'GetUserInfoRequest',
    body: { unitInfo: [], partyDeckInfo: [], clearMissionInfo: [], giftInfo: [] },
  });
  sections.forEach(slice => assert.equal(store.get(slice).size, 0));
});

test('FriendGet independently replaces friend and helper snapshots', () => {
  const store = createStore();
  store.applyResponse({
    requestClass: 'FriendGetRequest',
    body: { friend_info: [friend], reinforce_info: [helper], friend_point_info: friendPoints },
  });
  const helpers = store.get('helpers');
  assert.equal(store.get('friends').get(userId)?.handle_name, 'Friend');
  assert.throws(() => Object.assign(helpers[0]!, { handle_name: 'Changed' }), TypeError);
  assert.throws(() => Array.prototype.pop.call(helpers), TypeError);
  store.applyResponse({ requestClass: 'FriendGetRequest', body: { friend_info: [], friend_point_info: friendPoints } });
  assert.equal(store.get('friends').size, 0);
  assert.equal(store.get('helpers'), helpers);
  store.applyResponse({ requestClass: 'FriendGetRequest', body: { reinforce_info: [], friend_point_info: friendPoints } });
  assert.equal(store.get('helpers').length, 0);
});

test('listeners read all committed slices once per change and can unsubscribe', () => {
  const store = createStore();
  const seen: [string | undefined, number, number][] = [];
  const unsubscribe = store.subscribe('team', team => {
    assert.equal(store.get('team'), team);
    seen.push([team.zel, store.get('units').size, store.get('items').size]);
  });
  const unitChanges: Slices['units'][] = [];
  store.subscribe('units', units => unitChanges.push(units));
  store.applyResponse({ requestClass: 'GetUserInfoRequest', body: userInfo() });
  store.applyResponse({ requestClass: 'GetUserInfoRequest', body: userInfo() });
  assert.deepEqual(seen, [['90', 2, 2]]);
  assert.equal(unitChanges.length, 1);
  unsubscribe();
  store.applyResponse({ requestClass: 'GetUserInfoRequest', body: { teamInfo: [{ zel: '0' }] } });
  assert.deepEqual(seen, [['90', 2, 2]]);
});

test('account reset atomically clears every slice and preserves already-empty slices', () => {
  const store = createStore();
  store.applyResponse({ requestClass: 'GetUserInfoRequest', body: userInfo() });
  store.applyResponse({
    requestClass: 'FriendGetRequest',
    body: { friend_info: [friend], reinforce_info: [helper], friend_point_info: friendPoints },
  });
  const old = store.get('units');
  let calls = 0;
  store.subscribe('user', user => {
    calls++;
    assert.deepEqual(user, {});
    assert.deepEqual(store.get('team'), {});
    for (const slice of ['units', 'items', 'decks', 'clearMissions', 'friends', 'gifts'] as const) {
      assert.equal(store.get(slice).size, 0);
    }
    assert.deepEqual(store.get('helpers'), []);
  });
  store.reset();
  const empty = store.get('units');
  store.reset();
  assert.equal(store.get('units'), empty);
  assert.equal(old.size, 2);
  assert.equal(calls, 1);
});

test('transport failure, game rejection and invalid required data do not publish a reply', async () => {
  const store = createStore();
  const input = { loginInfo: [{ gumi_live_userid: userId }] } as const;
  const wire = codecs.UserInfoResp.encode({ loginInfo: [{ user_id: userId }], teamInfo: [{ energy: 2 }] });
  const malformed = codecs.UserInfoResp.encode({ teamInfo: [{ energy: 0 }] });
  const loginKey = Object.keys(codecs.UserInfoResp.encode({ loginInfo: [{ user_id: userId }] }))[0]!;
  let response = async () => wire;
  const api = createApi({ call: () => response() }, store.applyResponse);
  await api.getUserInfo(input);
  const team = store.get('team');
  const profile = store.get('user');
  let writes = 0;
  store.subscribe('team', () => writes++);
  response = async () => { throw new Error('network unavailable'); };
  await assert.rejects(api.getUserInfo(input), /network unavailable/);
  response = async () => { throw new BfServerError('rejected', {}); };
  await assert.rejects(api.getUserInfo(input), BfServerError);
  response = async () => ({ ...malformed, [loginKey]: [{}] });
  await assert.rejects(api.getUserInfo(input), /required field/);
  assert.equal(writes, 0);
  assert.equal(store.get('team'), team);
  assert.equal(store.get('user'), profile);
});


test('mounted header and unit count receive store updates until disposal', () => {
  const store = createStore();
  const initial = userInfo();
  initial.teamInfo = [{ zel: '90', free_gems: 1, add_unit_count: 10 }];
  store.applyResponse({ requestClass: 'GetUserInfoRequest', body: initial });

  const balances: string[][] = [];
  const counts: string[] = [];
  const disposeHeader = observeHeader(store, [], view => balances.push([view.name, view.zel, view.gems]));
  const disposeCount = observeUnitCount(store, count => counts.push(count));
  assert.deepEqual(balances, [['Tester', '90', '1']]);
  assert.deepEqual(counts, ['2/10']);

  store.applyResponse({
    requestClass: 'MissionEndRequest',
    body: {
      team_info: [{ zel: '100', free_gems: 0, add_unit_count: 12 }],
      reward_info: [reward],
      unit_info: [unit(3)],
    },
  });
  assert.deepEqual(balances, [['Tester', '90', '1'], ['Tester', '100', '0']]);
  assert.equal(counts.at(-1), '3/12');
  assert.ok(counts.slice(1).every(count => count === '3/12'));

  disposeHeader();
  disposeCount();
  const lastCount = counts.length;
  store.reset();
  assert.equal(balances.length, 2);
  assert.equal(counts.length, lastCount);
});

test('header energy stays full and unlabeled at every stored energy', () => {
  for (const team of [{}, { energy: 0, max_action_point: 0 }, { energy: 3, max_action_point: 15 },
    { energy: 15, max_action_point: 15 }, { energy: 30, max_action_point: 15 }]) {
    const view = headerView({}, team, []);
    assert.equal(view.energyWidth, 70);
    assert.equal(view.energy, '');
  }
});
