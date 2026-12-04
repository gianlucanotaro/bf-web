import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createApi, type ApiReply } from '../src/api/generated.ts';
import { Session } from '../src/game/session.ts';
import { createStore } from '../src/game/store.ts';
import { createSquadService } from '../src/game/services/squad.ts';
import { createUnitsService } from '../src/game/services/units.ts';
import { createFriendsService } from '../src/game/services/friends.ts';
import { createGiftsService } from '../src/game/services/gifts.ts';
import { createQuestService } from '../src/game/services/quest.ts';
import { createSummonService } from '../src/game/services/summon.ts';
import { decodeAll } from '../src/data/schema.ts';
import { BfClient } from '../src/net/client.ts';
import * as metadata from '../src/net/keys.generated.ts';

async function guest(name: string) {
  const client = new BfClient(() => metadata, process.env.BF_SERVER ?? 'http://127.0.0.1:9960');
  const store = createStore();
  const replies: ApiReply[] = [];
  const api = createApi({
    async call(requestClass, encoded) {
      try { return await client.call(requestClass, encoded); }
      catch (error) { throw new Error(`${requestClass} failed (${(error as Error).name})`); }
    },
  }, reply => {
    replies.push(reply);
    store.applyResponse(reply);
  });
  const session = new Session(client, store, () => api);
  assert.equal(await session.start({ getItem: () => null, setItem() {} }), true);
  await session.createUser(name, 1);
  const getApi = () => api;
  const identity = () => ({ gumi_live_userid: session.gumiId, user_id: session.userId });
  return { store, session, replies, squad: createSquadService(getApi, identity),
    units: createUnitsService(getApi, identity), friends: createFriendsService(getApi, identity),
    summon: createSummonService(getApi, identity), gifts: createGiftsService(getApi, identity), quests: createQuestService(getApi, identity, store) };
}

test('LIVE: squad edit replaces the named deck and reconciles the active deck', async () => {
  const { squad, store, replies } = await guest('SquadTest');
  const deck = [...store.get('decks').values()].filter(row => row.deck_type === 1 && row.deck_num === 0);
  const kept = deck.filter(row => row.member_type !== 1);
  assert.ok(kept.length && kept.length < deck.length);
  await squad.edit({ partyDeckInfo: kept, teamInfo: [{ activeDeck: 1 }] });
  assert.equal(store.get('team').active_deck, 1);
  assert.deepEqual([...store.get('decks').values()].filter(row => row.deck_type === 1 && row.deck_num === 0), kept);
  assert.deepEqual(replies.slice(-2).map(reply => reply.requestClass), ['DeckEditRequest', 'GetUserInfoRequest']);
});

test('LIVE: fuse Burny into Vargas, toggle a favorite, and sell Sparky', async () => {
  const { squad, units, store } = await guest('UnitsTest');
  const roster = [...store.get('units').values()];
  const starter = roster.find(unit => unit.unit_id === 10011)!;
  const burny = roster.find(unit => unit.unit_id === 10030)!;
  const sparky = roster.find(unit => unit.unit_id === 40030)!;
  assert.ok(starter && burny && sparky);
  const fodderIds = new Set([String(burny.user_unit_id), String(sparky.user_unit_id)]);
  await squad.edit({
    teamInfo: [{ activeDeck: 0 }],
    partyDeckInfo: [...store.get('decks').values()].filter(row => !fodderIds.has(row.user_unit_id)),
  });
  const fused = await units.fuse({
    units: [{ user_unit_id: starter.user_unit_id, role: '1' }, { user_unit_id: burny.user_unit_id, role: '2' }],
    zel_cost_list: [],
  });
  assert.ok(fused.unit_refresh);
  assert.ok(store.get('units').get(String(starter.user_unit_id))!.total_exp > starter.total_exp);
  assert.equal(store.get('units').has(String(burny.user_unit_id)), false);

  await units.setFavorites([{ user_unit_id: sparky.user_unit_id, favorite: 1, unit_img_type: 0 }]);
  assert.equal(store.get('favorites').get(String(sparky.user_unit_id))?.favorite, 1);
  await units.setFavorites([]);
  assert.equal(store.get('favorites').has(String(sparky.user_unit_id)), false);

  const zel = BigInt(store.get('team').zel ?? '0');
  await units.sell([{ user_unit_id: sparky.user_unit_id }]);
  assert.ok(BigInt(store.get('team').zel ?? '0') > zel);
  assert.equal(store.get('units').has(String(sparky.user_unit_id)), false);
});

test('LIVE: UnitEvo rejects a fresh Vargas and decodes a successful evolution replay', async () => {
  const { units, store, summon } = await guest('EvolveTest');
  const selection = (userUnitId: number, targetId: number) => ({
    units: [{ user_unit_id: userUnitId, role: '1' }],
    target: [{ target_mst_id: targetId }],
    zel_cost_list: [],
    elem_units: [{ user_unit_id: userUnitId, role: '1', material_kind: 1 }],
  });
  const starter = [...store.get('units').values()].find(unit => unit.unit_id === 10011)!;
  const before = store.get('units');
  await assert.rejects(units.evolve(selection(starter.user_unit_id, 10012)), /UnitEvoRequest failed/);
  assert.equal(store.get('units'), before);

  // A successful replay returns the same result and cache sections as evolution.
  // Use a normal summon gate to obtain a form with a predecessor in the MST.
  const file = JSON.parse(readFileSync(new URL('../public/data/f_unit_evo_mst.json', import.meta.url), 'utf8'));
  const recipes = decodeAll<{ unit_id: number; evo_unit_id: number }>(file.rows, 'UnitEvoMst');
  const evolved = new Set(recipes.map(row => row.evo_unit_id));
  for (let batch = 0; batch < 3; batch++) {
    const result = await summon.preparePull({ gacha_id: 11960, request_count: 10, using_gacha_ticket: 0 }).confirm();
    const candidate = result.awards.find(award => award.unit && evolved.has(award.unit.unit_id))?.unit;
    if (!candidate) continue;
    const wallet = store.get('team').zel;
    const count = store.get('units').size;
    const replay = await units.evolve(selection(candidate.user_unit_id, candidate.unit_id));
    assert.ok(replay.evo_result.some(row => row.evolved_unit_id === candidate.unit_id));
    assert.equal(replay.unit_refresh?.length, count);
    assert.ok(replay.warehouse_info);
    assert.equal(store.get('team').zel, wallet);
    return;
  }
  assert.fail('no form with an evolution predecessor in 30 pulls');
});

test('LIVE: friend search, refusal, acceptance, helper selection, and deletion', async () => {
  const a = await guest('SocialOne');
  const b = await guest('SocialTwo');
  const aid = a.session.userId;
  const bid = b.session.userId;
  const publicId = b.store.get('user').friend_id;
  assert.ok(publicId);
  assert.ok((await a.friends.search(publicId)).friend_info?.some(row => row.user_id === bid && row.friend_type === 4));
  await a.friends.apply(bid);
  assert.ok((await b.friends.requests()).friend_info?.some(row => row.user_id === aid && row.friend_type === 3));
  await b.friends.refuse(aid);
  assert.equal(b.store.get('friends').has(aid), false);
  await b.friends.apply(aid);
  await a.friends.accept(bid);
  assert.equal(a.store.get('friends').get(bid)?.friend_type, 1);
  await a.friends.list();
  const helper = a.store.get('helpers').find(row => row.user_id === bid);
  assert.ok(helper);
  const attempt = await a.quests.start(1, helper);
  const start = a.replies.findLast(reply => reply.requestClass === 'MissionStartRequest');
  assert.equal(start?.body.start_info[0].reinforce_user_id, bid);
  await attempt.abandon();
  await a.friends.remove(bid);
  assert.equal(a.store.get('friends').get(bid)?.friend_type === 1, false);
});

test('LIVE: campaign presents, friend gift inbox and daily spin', async () => {
  const { gifts, store } = await guest('GiftTest');
  const campaign = await gifts.checkLoginCampaign();
  assert.ok(campaign.campaign_info[0].current_day > 0);
  assert.equal(campaign.campaign_info[0].first_for_the_day, false);
  const list = await gifts.listPresents();
  const gift = list.presents.find(row => !row.is_receipt);
  assert.ok(gift, 'the login campaign queued no unclaimed present');
  const claim = gifts.claimPresents([gift.present_id]);
  assert.equal(gifts.claimPresents([gift.present_id]), claim);
  assert.equal((await claim).presents.find(row => row.present_id === gift.present_id)?.is_receipt, true);
  assert.equal(store.get('presents').get(gift.present_id)?.is_receipt, true);
  await gifts.claimPresents('all');
  assert.ok((await gifts.listPresents()).presents.every(row => row.is_receipt));
  const inbox = await gifts.listGifts();
  const receivable = inbox.giftInfo.find(row => row.recieve_flg === 0);
  assert.ok(receivable);
  const updated = await gifts.updateGifts({ want_gift: '', receive_ids: String(receivable.gift_identify_id), send_pairs: '' });
  assert.equal(updated.giftInfo.some(row => row.gift_identify_id === receivable.gift_identify_id && row.recieve_flg === 0), false);
  const spin = await gifts.spinDailyLogin();
  assert.ok(spin.dailyLoginRewards.id > 0);
  assert.ok(spin.dailyLoginRewards.user_current_count > 0);
  assert.deepEqual(store.get('dailyLogin'), spin.dailyLoginRewards);
});

test('LIVE: switching the active deck without editing members persists on a separate read', async () => {
  const { squad, store } = await guest('DeckSwitch');
  const decks = store.get('decks');
  for (const activeDeck of [1, 0]) {
    await squad.edit({ partyDeckInfo: [], teamInfo: [{ activeDeck }] });
    assert.equal(store.get('team').active_deck, activeDeck);
    assert.deepEqual([...store.get('decks').values()], [...decks.values()]);
  }
});
