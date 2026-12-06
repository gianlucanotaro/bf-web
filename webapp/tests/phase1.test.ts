import assert from 'node:assert/strict';
import { test } from 'node:test';
import { codecs, createApi, type RequestClass, type WireTransport } from '../src/api/generated.ts';
import { createStore } from '../src/game/store.ts';
import { createSquadService } from '../src/game/services/squad.ts';
import { createUnitsService } from '../src/game/services/units.ts';
import { createFriendsService, missionReinforcement } from '../src/game/services/friends.ts';
import { createGiftsService } from '../src/game/services/gifts.ts';

const identity = () => ({ gumi_live_userid: 'test-account' });

function setup(respond: WireTransport['call']) {
  const calls: RequestClass[] = [];
  const store = createStore();
  const api = createApi({
    call(requestClass, request) {
      calls.push(requestClass);
      return respond(requestClass, request);
    },
  }, store.applyResponse);
  return { getApi: () => api, calls, store };
}

test('squad edit stays single-flight through reconciliation', async () => {
  let refresh!: (value: Record<string, unknown>) => void;
  const refreshing = new Promise<Record<string, unknown>>(resolve => { refresh = resolve; });
  const { getApi, calls, store } = setup(async requestClass => {
    return requestClass === 'DeckEditRequest' ? {} : refreshing;
  });
  const squad = createSquadService(getApi, identity);
  const input = { partyDeckInfo: [], teamInfo: [{ activeDeck: 1 }] } as const;
  const pending = squad.edit(input);
  await Promise.resolve();
  assert.equal(squad.edit(input), pending);
  await assert.rejects(squad.edit({ ...input, teamInfo: [{ activeDeck: 2 }] }), /already pending/);
  assert.deepEqual(calls, ['DeckEditRequest', 'GetUserInfoRequest']);
  assert.equal(store.get('team').active_deck, undefined);
  refresh(codecs.UserInfoResp.encode({ teamInfo: [{ active_deck: 1 }] }));
  await pending;
  assert.equal(store.get('team').active_deck, 1);
});

test('unit service merges wallet, reconciles a sale, and releases a rejected mutation', async () => {
  let rejected = true;
  const { getApi, calls, store } = setup(async (requestClass, input) => {
    if (requestClass === 'UnitSellRequest') {
      assert.deepEqual(Object.values(input).at(-1), [{ edy7fq3L: '42' }]);
      if (rejected) throw new Error('sale rejected');
      return codecs.UnitSellResp.encode({ team_info: [{ zel: '17' }] });
    }
    return codecs.UserInfoResp.encode({ unitInfo: [], favorite: [] });
  });
  const units = createUnitsService(getApi, identity);
  const selection = [{ user_unit_id: 42 }];
  const failed = units.sell(selection);
  assert.equal(units.sell(selection), failed);
  await assert.rejects(failed, /sale rejected/);
  assert.deepEqual(calls, ['UnitSellRequest']);
  assert.equal(store.get('team').zel, undefined);
  rejected = false;
  await units.sell(selection);
  assert.deepEqual(calls, ['UnitSellRequest', 'UnitSellRequest', 'GetUserInfoRequest']);
  assert.equal(store.get('team').zel, '17');
});

test('friend deletion reconciles a missing roster and keeps helper identity intact', async () => {
  let includesRoster = false;
  const { getApi, calls } = setup(async requestClass => requestClass === 'FriendGetRequest'
    ? codecs.FriendGetResp.encode({ friend_info: [], reinforce_info: [], friend_point_info: [] })
    : codecs.FriendSocialResp.encode(includesRoster ? { friend_info: [] } : {}));
  const friends = createFriendsService(getApi, identity);
  const pending = friends.remove('9007199254740993');
  assert.equal(pending, friends.remove('9007199254740993'));
  await pending;
  includesRoster = true;
  await friends.remove('9007199254740993');
  assert.deepEqual(calls, ['FriendDeleteRequest', 'FriendGetRequest', 'FriendDeleteRequest', 'FriendGetRequest']);
  assert.deepEqual(missionReinforcement({ user_id: '9007199254740993', friend_point: 10 }),
    { reinforce_user_id: '9007199254740993', friend_point: 10, reinforce_info: '' });
});

test('gift service shares a claim-all submission and merges the absolute balance', async () => {
  const { getApi, calls, store } = setup(async (requestClass, input) => {
    assert.equal(requestClass, 'PresentReceiptRequest');
    const parsed = codecs.PresentReceiptReq.decode(input);
    assert.deepEqual(parsed.nodes, [{ receipt_type: 2 }]);
    return codecs.PresentReceiptResp.encode({ presents: [], teamInfo: [{ free_gems: 0, zel: '50' }] });
  });
  const gifts = createGiftsService(getApi, identity);
  await assert.rejects(gifts.claimPresents([]), /at least one/);
  const pending = gifts.claimPresents('all');
  assert.equal(pending, gifts.claimPresents('all'));
  await pending;
  assert.deepEqual(calls, ['PresentReceiptRequest']);
  assert.equal(store.get('team').free_gems, 0);
  assert.equal(store.get('team').zel, '50');
  assert.equal(store.get('presents').size, 0);
});

test('squad propagates a rejected edit and detects an unpersisted active deck before retry', async () => {
  let rejectEdit = true;
  let persisted = 1;
  const { getApi, calls } = setup(async (requestClass, request) => {
    if (requestClass === 'DeckEditRequest') {
      assert.deepEqual(codecs.DeckEditReq.decode(request).teamInfo, [{ activeDeck: 0 }]);
      if (rejectEdit) throw new Error('edit rejected');
      return {};
    }
    return codecs.UserInfoResp.encode({ teamInfo: [{ active_deck: persisted }] });
  });
  const squad = createSquadService(getApi, identity);
  const input = { partyDeckInfo: [], teamInfo: [{ activeDeck: 0 }] } as const;
  await assert.rejects(squad.edit(input), /edit rejected/);
  assert.deepEqual(calls, ['DeckEditRequest']);
  rejectEdit = false;
  await assert.rejects(squad.edit(input), /confirm the active deck/);
  persisted = 0;
  assert.equal((await squad.edit(input)).teamInfo?.[0].active_deck, 0);
});

test('accepting and refusing the same request cannot race, and a rejected accept can be retried', async () => {
  const id = '9007199254740993';
  let rejectAccept = true;
  const { getApi, calls } = setup(async (requestClass, request) => {
    if (requestClass === 'FriendAgreeRequest') {
      assert.deepEqual(codecs.FriendTargetReq.decode(request).nodes, [{ user_id: id }]);
      if (rejectAccept) throw new Error('accept rejected');
      return {};
    }
    return codecs.FriendGetResp.encode({ friend_info: [], reinforce_info: [], friend_point_info: [] });
  });
  const friends = createFriendsService(getApi, identity);
  const pending = friends.accept(id);
  assert.equal(friends.accept(id), pending);
  await Promise.all([
    assert.rejects(friends.refuse(id), /already pending/),
    assert.rejects(pending, /accept rejected/),
  ]);
  rejectAccept = false;
  assert.deepEqual((await friends.accept(id)).friend_info, []);
  assert.deepEqual(calls, ['FriendAgreeRequest', 'FriendAgreeRequest', 'FriendGetRequest']);
});

test('unit mutations reconcile a missing roster but accept an empty roster snapshot', async () => {
  let includeRoster = false;
  const { getApi, calls } = setup(async requestClass => {
    const body = { ope_result: [], team_info: [{}], ...(includeRoster && { unit_refresh: [] }) };
    if (requestClass === 'UnitMixRequest') return codecs.UnitMixResp.encode({ ...body, unit_update: [] });
    if (requestClass === 'UnitEvoRequest') return codecs.UnitEvoResp.encode({ ...body, evo_result: [] });
    return codecs.UserInfoResp.encode({ unitInfo: [] });
  });
  const units = createUnitsService(getApi, identity);
  for (includeRoster of [false, true]) {
    await units.fuse({ units: [], zel_cost_list: [] });
    await units.evolve({ units: [], target: [], elem_units: [], zel_cost_list: [] });
  }
  assert.deepEqual(calls, ['UnitMixRequest', 'GetUserInfoRequest', 'UnitEvoRequest', 'GetUserInfoRequest',
    'UnitMixRequest', 'UnitEvoRequest']);
});

test('only the first campaign check of the day refreshes the present inbox', async () => {
  let first = true;
  const { getApi, calls } = setup(async requestClass => {
    if (requestClass === 'UserLoginCampaignInfoRequest') {
      return codecs.UserLoginCampaignInfoResp.encode({
        campaign_info: [{ id: 1, current_day: 1, total_days: 7, first_for_the_day: first }],
      });
    }
    if (requestClass === 'PresentListRequest') return codecs.PresentListResp.encode({ presents: [] });
    return {};
  });
  const gifts = createGiftsService(getApi, identity);
  await gifts.checkLoginCampaign();
  first = false;
  await gifts.checkLoginCampaign();
  assert.deepEqual(calls, ['UserLoginCampaignInfoRequest', 'GetUserInfoRequest', 'PresentListRequest',
    'UserLoginCampaignInfoRequest']);
});

test('helperUnit turns a lent helper into the battle\'s extra unit', async () => {
  const { helperUnit } = await import('../src/game/services/friends.ts');
  const unit = helperUnit({
    user_id: 'h', user_unit_id: 9, unit_id: 10011, target_lv: 12, base_hp: 1000, add_hp: 20, ext_hp: 5, base_atk: 500, add_atk: 0, ext_atk: 0,
    base_def: 400, add_def: 0, ext_def: 0, base_heal: 300, add_heal: 10, ext_heal: 0, skill_id: 10011, skill_lv: 3, unit_type_id: 2,
  } as never);
  assert.equal(unit.unit_id, 10011);
  assert.equal(unit.base_hp + unit.add_hp + unit.ext_hp, 1025);
  assert.equal(unit.base_rec + unit.add_rec, 310);
  assert.equal(unit.bb_id, '10011');
  assert.equal(unit.bb_lvl, 3);
});
