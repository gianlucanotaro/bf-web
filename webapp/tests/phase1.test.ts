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
  assert.deepEqual(calls, ['FriendDeleteRequest', 'FriendGetRequest', 'FriendDeleteRequest']);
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
