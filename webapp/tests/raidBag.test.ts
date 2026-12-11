import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import type { FriendInfo, RaidUserBagInfo, RaidUserPartyDeckInfo } from '../src/api/generated.ts';
import { setTableSource } from '../src/data/tables.ts';
import {
  loadRaidItemMasters, raidBag, raidBagFinds, raidFieldItemTargets, raidHelpers, raidMixRecipes, raidPurchaseStates,
} from '../src/screens/raid/viewModel.ts';

setTableSource(async url => JSON.parse(await readFile(new URL(`../public${url}`, import.meta.url), 'utf8')));

const stack = (frame_id: number, item_id: string, item_num: number): RaidUserBagInfo => ({
  frame_id, item_id, item_num, user_id: 'guest', diff_type: 0, new_flg: 0, event_token_id: '',
});

test('raid bag preserves frames, shows master stack limits and ignores empty rows', async () => {
  const { items } = await loadRaidItemMasters();
  const rows = [stack(4, '20000', 2), stack(1, '', 1), stack(3, '20000', 99), stack(2, '10610', 0),
    stack(5, '0', 1), stack(6, '99999999', 3)];
  const bag = raidBag(rows, items);
  assert.deepEqual(bag.stacks.map(row => [row.frame_id, row.item?.name, row.item_num, row.maxStack, row.full]), [
    [3, 'Cure', 99, 99, true], [4, 'Cure', 2, 99, false], [6, undefined, 3, undefined, false],
  ]);
  assert.deepEqual([bag.used, bag.capacity, bag.free], [3, 50, 47]);
  assert.deepEqual(raidBag(undefined, items), { stacks: [], used: 0, capacity: 50, free: 50 });
  assert.equal(rows[0]?.frame_id, 4);
});

test('raid finds are positive item gains across stacks and frame reuse', () => {
  const before = [stack(1, '20000', 3), stack(2, '20000', 4), stack(3, '10300', 4)];
  const after = [stack(1, '20000', 0), stack(2, '20000', 5), stack(3, '11016', 1), stack(4, '20000', 4),
    stack(5, '10300', 1), stack(6, '', 9)];
  assert.deepEqual(raidBagFinds(before, after), [{ itemId: 20000, count: 2 }, { itemId: 11016, count: 1 }]);
  assert.deepEqual(raidBagFinds(after, undefined), []);
  assert.deepEqual(raidBagFinds(undefined, [stack(1, '11016', 1)]), [{ itemId: 11016, count: 1 }]);
});

test('raid mix resolves permitted synthesis masters using bag stock and stack capacity', async () => {
  const masters = await loadRaidItemMasters();
  const beacon = masters.recipes.find(row => row.id === 1037)!;
  assert.equal(beacon.item_id, 70000);
  const availableBag = [stack(1, '11016', 1), stack(2, '10610', 1)];
  const permit = new Set([1037]);
  const [card] = raidMixRecipes(masters, permit, availableBag);
  assert.equal(card?.product.name, 'Beacon');
  assert.equal(card?.count, 1);
  assert.equal(card?.available, true);
  assert.deepEqual(card?.materials.map(row => [row.itemId, row.need, row.have]), [[11016, 1, 1], [10610, 1, 1]]);
  assert.equal(raidMixRecipes(masters, permit, availableBag.slice(1))[0]?.available, false);
  assert.deepEqual(raidMixRecipes(masters, new Set(), availableBag), []);
  const full = [...availableBag, ...Array.from({ length: 48 }, (_, index) => stack(index + 3, '20000', 99))];
  assert.deepEqual(raidMixRecipes(masters, permit, full).map(row => [row.bagFull, row.available]), [[true, false]]);

  const cases = { ...masters, recipes: [
    { ...beacon, id: 1, materials: '11016:1,,11016:2', required_material_amount: 0 },
    { ...beacon, id: 2, required_material_amount: 1 },
    { ...beacon, id: 3, materials: ',,' },
    { ...beacon, id: 4, materials: '11016:1e2' },
    { ...beacon, id: 5, item_id: 9999999 },
    { ...beacon, id: 6, item_id: [...masters.items.values()].find(row => row.item_type === 3)!.id },
  ] };
  const cards = raidMixRecipes(cases, new Set([1, 2, 3, 4, 5, 6]), [stack(2, '11016', 2), stack(4, '11016', 0)]);
  assert.deepEqual(cards.map(row => [row.recipe.id, row.available]), [[1, false]]);
  assert.deepEqual(cards[0]?.materials.map(row => [row.need, row.have]), [[3, 2]]);
});

const unit = (disp_order: number, now_hp: string, bb_gauge = 100, sb_gauge = 0): RaidUserPartyDeckInfo => ({
  user_id: 'guest', user_unit_id: String(disp_order + 100), unit_id: '10011', unit_lv: 1, member_type: 1,
  disp_order, now_hp, max_hp: '1000', bb_gauge, sb_gauge, hel: 0, friend_id: '', unit_type_id: '1', img_type: 1,
});

test('field item targets follow heal, revive, BB and SBB eligibility', () => {
  const party = [unit(3, '1000', 0), unit(2, '0', 0), unit(1, '800'), unit(0, '900')];
  const cure = { skill_type: '2', target_area: 2, passive_skill_info: '0,100' };
  const healed = raidFieldItemTargets(party, cure);
  assert.equal(healed.scope, 'party');
  assert.deepEqual(healed.targets.map(row => row.disp_order), [0, 1]);
  assert.equal(healed.available, true);
  const revive = { skill_type: '12', target_area: 1, passive_skill_info: '20' };
  assert.deepEqual(raidFieldItemTargets(party, revive), { scope: 'unit', targets: [party[1]], available: true });

  const charge = { skill_type: '4', target_area: 1, passive_skill_info: '0,100' };
  const tiers = new Map<number, 1 | 2>([[0, 1], [1, 2], [2, 2], [3, 1]]);
  assert.deepEqual(raidFieldItemTargets(party, charge, tiers).targets.map(row => row.disp_order), [1, 3]);
  assert.equal(raidFieldItemTargets(party, charge).available, false);
  assert.equal(raidFieldItemTargets(party, { ...cure, skill_type: '903' }).available, false);
  assert.equal(raidFieldItemTargets(party, { ...cure, passive_skill_info: 'bad' }).available, false);
  assert.equal(party[2]?.now_hp, '800');
});

const helper = (user_id: string, favorite: number, last_login_date: number, extra: Partial<FriendInfo> = {}) => ({
  user_id, unit_id: 10011, friend_type: 1, favorite, last_login_date, ...extra,
} as FriendInfo);

test('helper picker filters unavailable friends and prioritizes favorites then recent logins', () => {
  const friends = [
    helper('first', 0, 60), helper('tied', 0, 60), helper('older', 0, 20), helper('favorite', 1, 10),
    helper('empty', 1, 100, { unit_id: 0 }), helper('stranger', 1, 100, { friend_type: 0 }),
    helper('guest', 1, 100), helper('blocked', 1, 100), helper('', 1, 100),
  ];
  assert.deepEqual(raidHelpers({ friends }, 'guest', new Set(['blocked'])).map(row => row.user_id),
    ['favorite', 'first', 'tied', 'older']);
  assert.deepEqual(raidHelpers({ friends: [] }, 'guest'), []);
  assert.equal(friends[0]?.user_id, 'first');
});

test('raid shop distinguishes full, unavailable and unaffordable purchases', () => {
  const user = { aube: 1, aube_max: 3, rest_timer: 83 };
  const active = { result: 1, self: { player_rest: 0 } };
  assert.deepEqual(raidPurchaseStates(user, 1, active), {
    orbs: { type: 100, current: 1, max: 3, restores: 2, cost: 1, state: 'available', restTimer: 83 },
    hearts: { type: 101, current: 0, max: 3, restores: 1, cost: 1, state: 'available' },
  });
  const poor = raidPurchaseStates(user, 0, active);
  assert.equal(poor.orbs.state, 'insufficient-gems');
  assert.equal(poor.hearts.state, 'insufficient-gems');
  const full = raidPurchaseStates({ ...user, aube: 3 }, 0, { ...active, self: { player_rest: 3 } });
  assert.deepEqual([full.orbs.state, full.orbs.cost, full.hearts.state, full.hearts.cost], ['full', 0, 'full', 0]);
  assert.equal(raidPurchaseStates(user, 5).hearts.state, 'unavailable');
  assert.equal(raidPurchaseStates(user, 5, { result: 1 }).hearts.state, 'unavailable');
  assert.equal(raidPurchaseStates(user, 5, { ...active, result: 2 }).hearts.state, 'unavailable');
});
