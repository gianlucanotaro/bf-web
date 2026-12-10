// LIVE item flows against the local server: equip / unequip a sphere, set the battle-item bar, sell items, craft.
// Needs a running bf-server and docker + sqlite3: scripts/seed_items.sh stops the server briefly to add test items.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { createApi } from '../src/api/generated.ts';
import { readFileSync } from 'node:fs';
import { decodeAll } from '../src/data/schema.ts';
import { Session } from '../src/game/session.ts';
import { createItemsService } from '../src/game/services/items.ts';
import { freeWarehouse } from '../src/game/warehouse.ts';
import { createAchievementsService, MODE } from '../src/game/services/achievements.ts';
import { maxBuy as maxBuyTrade, onSale as onSaleTrade, remaining as remainingTrade, type Trade, type UserTrade } from '../src/screens/achievements/viewModel.ts';
import { createTrialService } from '../src/game/services/trial.ts';
import { createQuestService } from '../src/game/services/quest.ts';
import { assign as assignTrial, emptySquads, fromRows as fromTrialRows, squadUnits, toRows as toTrialRows } from '../src/screens/trial/viewModel.ts';
import { createBazaarService } from '../src/game/services/bazaar.ts';
import { activeTokens, maxBuy } from '../src/screens/bazaar/viewModel.ts';
import { createTownService } from '../src/game/services/town.ts';
import { inject, karmaToNext, maxLevel, minLevel, unlocked } from '../src/screens/town/viewModel.ts';
import { canBuy, soundEntries, type SoundMst } from '../src/screens/town/sound.ts';
import { nextDrop, tappable } from '../src/screens/town/harvest.ts';
import { createStore } from '../src/game/store.ts';
import { BfClient } from '../src/net/client.ts';
import * as metadata from '../src/net/keys.generated.ts';
import { stacks, sellEntries, sellTotal, type ItemMstRow } from '../src/screens/itemlist/viewModel.ts';
import { canMix, mixCards, mixCsv, stockOf, type RecipeMst } from '../src/screens/itemmix/viewModel.ts';
import { equipSphere, unequipSphere, type SphereMst } from '../src/screens/spheres/viewModel.ts';

const table = <T>(file: string, schema: string) =>
  decodeAll<T>(JSON.parse(readFileSync(new URL(`../public/data/${file}.json`, import.meta.url), 'utf8')).rows, schema);
const server = process.env.BF_SERVER ?? 'http://127.0.0.1:9960';
const memory = new Map<string, string>();
const storage = { getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => void memory.set(k, v) };

function open() {
  const client = new BfClient(() => metadata, server);
  const store = createStore();
  const api = createApi({ call: (requestClass, encoded) => client.call(requestClass, encoded) }, reply => store.applyResponse(reply));
  const session = new Session(client, store, () => api);
  const identity = () => ({ gumi_live_userid: session.gumiId, user_id: session.userId });
  return { api, identity, store, session, items: createItemsService(() => api, identity), town: createTownService(() => api, identity, store), bazaar: createBazaarService(() => api, identity), ach: createAchievementsService(() => api, identity) };
}

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try { await fetch(server); return; } catch { await new Promise(r => setTimeout(r, 500)); }
  }
  throw new Error('server did not come back');
}

test('LIVE: sphere equip, item edit, item sell and item mix', { timeout: 180_000 }, async () => {
  const name = `ItemWire${Date.now() % 100000}`;
  const first = open();
  assert.equal(await first.session.start(storage), true);
  await first.session.createUser(name, 1);
  // Seed the materials of the cheapest permitted non-sphere recipe so the craft below has something to do.
  const mst0 = new Map(table<ItemMstRow>('f_item_mst', 'ItemMst').map(r => [Number(r.id), r]));
  const permitted = mixCards(table<RecipeMst>('f_recipe_mst', 'ReceipeMst'), new Set(first.store.get('recipes').keys()), id => ![3, 6].includes(Number(mst0.get(id)?.item_type)));
  const cheap = permitted.filter(c => c.recipe.karma <= 50_000).sort((a, b) => a.materials.length - b.materials.length)[0];
  const materials = cheap?.materials.map(m => `${m.item}:${m.need}`).join(',');
  execFileSync('bash', [new URL('../../scripts/seed_items.sh', import.meta.url).pathname, name, ...(materials ? [materials] : [])], { stdio: 'inherit' });
  await waitForServer();

  const { api, identity, store, session, items, town, bazaar, ach } = open();
  assert.equal(await session.start(storage), false, 'the same guest logs in again');
  const mst = new Map(table<ItemMstRow & SphereMst & { max_equipped: number }>('f_item_mst', 'ItemMst').map(r => [Number(r.id), r]));
  const free = (id: number) => freeWarehouse(store).filter(w => w.item_id === id).reduce((t, w) => t + w.item_num, 0);
  assert.ok(free(30000) >= 2, 'seeded spheres are in the warehouse');

  // Equip, then unequip, a sphere.
  const unit = [...store.get('units').values()][0]!;
  const eq = equipSphere(unit, 30000, mst as never);
  assert.ok(eq.ok);
  await items.equipSpheres(eq.packed);
  const worn = store.get('units').get(String(unit.user_unit_id))!;
  assert.equal(worn.equipitem_id, 30000);
  assert.equal(free(30000), 1);
  await items.equipSpheres(unequipSphere(worn, 1));
  assert.equal(store.get('units').get(String(unit.user_unit_id))!.equipitem_id, 0);
  assert.equal(free(30000), 2);

  // Item edit: ten Cures onto the bar come out of storage.
  const barred = [...store.get('equip').values()].filter(e => e.item_id === 20000).reduce((t, e) => t + e.item_num, 0); // the starter bar
  const before = free(20000);
  await items.setLoadout([{ item_id: 20000, disp_order: 0, item_num: 10 }]);
  assert.deepEqual([...store.get('equip').values()].map(e => [e.item_id, e.disp_order, e.item_num]), [[20000, 0, 10]]);
  assert.equal(free(20000), before + barred - 10);
  await items.setLoadout([]);
  assert.equal(free(20000), before + barred);

  // Item sell: five of the sell item.
  const zel = Number(store.get('team').zel ?? 0);
  const marks = new Map([[10000, 5]]);
  const have = free(10000);
  await items.sell(sellEntries(marks, stacks(freeWarehouse(store), mst as never)));
  assert.equal(free(10000), have - 5);
  assert.equal(Number(store.get('team').zel ?? 0), zel + sellTotal(marks, mst as never));

  // Item mix: craft any permitted recipe the seeded materials allow.
  const recipes = table<RecipeMst>('f_recipe_mst', 'ReceipeMst');
  const stock = stockOf(freeWarehouse(store));
  const cards = mixCards(recipes, new Set(store.get('recipes').keys()), id => ![3, 6].includes(Number(mst.get(id)?.item_type)));
  const card = cards.find(c => canMix(c, stock, Number(store.get('team').karma ?? 0)));
  if (card) {
    const had = free(card.recipe.item_id);
    await items.mix(mixCsv(card.recipe.id, 1));
    assert.equal(free(card.recipe.item_id), had + card.recipe.item_count);
  } else console.warn(`no craftable recipe among ${cards.length} permitted`);

  // Town: fill one level of the first unlocked facility and see its level move; then harvest a tile and report a sound-free update.
  const levels = session.init.townFacilityLv ?? [];
  const cleared = new Set([...store.get('clearMissions').keys()]);
  const facility = (session.init.townFacility ?? []).find(f => maxLevel(levels, f.id) > 1 && unlocked(f, cleared));
  assert.ok(facility, 'an unlocked facility exists');
  const own = store.get('townFacilities').get(facility.id) ?? { facility_id: facility.id, lv: minLevel(levels, facility.id), karma: 0 };
  const need = karmaToNext(levels, { facility_id: facility.id, lv: own.lv, karma: own.karma });
  assert.ok(need > 0, 'the next level costs karma');
  const r = inject(levels, { facility_id: facility.id, lv: own.lv, karma: own.karma }, need);
  assert.equal(r.state.lv, own.lv + 1);
  const karmaBefore = Number(store.get('team').karma ?? 0);
  const recipesBefore = store.get('recipes').size;
  await town.upgrade({ changes: [r.state], spent: r.spent });
  const after = store.get('townFacilities').get(facility.id)!;
  assert.deepEqual([after.lv, after.karma], [r.state.lv, r.state.karma]);
  assert.equal(Number(store.get('team').karma ?? 0), karmaBefore - r.spent);
  assert.ok(store.get('recipes').size >= recipesBefore, 'recipes are never lost by a level-up');

  // Harvest: tap a sparkling tile once; its remaining taps drop by one and the loot lands in the account.
  const tile = [...store.get('townDetails').values()].find(tappable);
  assert.ok(tile, 'a tile has taps remaining');
  const zelBefore = Number(store.get('team').zel ?? 0);
  const drop = nextDrop(tile)!;
  await town.report({ taps: { [tile.location_id]: 1 } });
  assert.equal(store.get('townDetails').get(tile.location_id)!.tap_cnt, tile.tap_cnt - 1);
  assert.ok(Number(store.get('team').zel ?? 0) >= zelBefore + drop.zel);

  // Item lock: lock one stack's rows, see the lock come back, then clear it.
  const lockRow = freeWarehouse(store).find(w => w.item_id === 10000)!;
  await items.setFavorites([{ instance_id: lockRow.instance_id, favorite: 1 }]);
  assert.equal(store.get('itemFavorites').get(lockRow.instance_id)?.favorite, 1);
  await items.setFavorites([]);
  assert.equal(store.get('itemFavorites').size, 0);

  // Music House: buy the cheapest track with Zel. A fresh account has cleared none of the quests that gate tracks in the
  // UI, so the lock is ignored here: the server only checks that the track exists and the Zel is there.
  const sounds = (session.init.sound ?? []) as readonly SoundMst[];
  const track = soundEntries(sounds, new Set(store.get('sounds').keys()), new Set(sounds.map(x => x.need_mission_id))).filter(e => !e.owned).sort((a, b) => a.sound.amount - b.sound.amount)[0];
  assert.ok(track && canBuy(track, Number(store.get('team').zel ?? 0)), 'an affordable track exists');
  const zelNow = Number(store.get('team').zel ?? 0);
  await town.report({ soundIds: [track.sound.id] });
  assert.ok(store.get('sounds').has(track.sound.id));
  assert.equal(Number(store.get('team').zel ?? 0), zelNow - track.sound.amount);

  // Event Bazaar: the featured event's token is listed with a countdown and one of its offers can be bought.
  await bazaar.tokens();
  const token = activeTokens(store.get('eventTokens').values())[0];
  assert.ok(token, 'a featured event token exists');
  assert.ok(token.amount > 0, 'the seeded token balance is visible');
  const offer = (await bazaar.offers(token.token_id)).find(o => o.remaining > 0 && maxBuy(o, token.amount) > 0);
  assert.ok(offer, 'an affordable offer exists');
  const result = await bazaar.buy({ tokenId: token.token_id, offerId: offer.id, count: 1 });
  assert.equal(Number(result?.success), 1, result?.message);
  assert.equal(store.get('eventTokens').get(token.token_id)!.amount, token.amount - offer.price);
  const left = (await bazaar.offers(token.token_id)).find(o => o.id === offer.id)!;
  assert.equal(left.remaining, offer.remaining - 1);

  // Merit shop: the seeded Merit Points buy the cheapest offer on sale.
  const meritShop = await ach.load(MODE.shop);
  const meritTrades = ((meritShop.tradeMst ?? []) as readonly Trade[]).filter(t => onSaleTrade(t, Date.now()));
  const meritOwned = (meritShop.trades ?? []) as readonly UserTrade[];
  const meritOffer = meritTrades.filter(t => maxBuyTrade(t, meritOwned, meritShop.achievementInfo.id) > 0).sort((a, b) => a.price - b.price)[0];
  assert.ok(meritOffer, `an affordable Merit offer exists (${meritShop.achievementInfo.id} Merit)`);
  const meritStock = remainingTrade(meritOffer, meritOwned);
  await ach.trade({ tradeId: String(meritOffer.id), count: 1 });
  const afterShop = await ach.load(MODE.shop);
  assert.equal(afterShop.achievementInfo.id, meritShop.achievementInfo.id - meritOffer.price, 'the Merit price was charged');
  assert.equal(remainingTrade(meritOffer, (afterShop.trades ?? []) as readonly UserTrade[]), meritStock - 1);

  // Trial Zone: the squads round-trip and Trial No. 001 (50 energy, so it needs the seeded level) starts and can be abandoned.
  const trialOps = createTrialService(() => api, identity);
  await trialOps.load();
  const myUnits = new Set([...store.get('units').values()].map(u => u.user_unit_id));
  let trialSquads = emptySquads();
  [...myUnits].slice(0, 3).forEach((id, i) => { trialSquads = assignTrial(trialSquads, i, 0, id); });
  await trialOps.save(toTrialRows(trialSquads));
  assert.deepEqual(squadUnits(fromTrialRows(store.get('trialDecks'), myUnits)).map(s => s.length), [1, 1, 1]);
  const trialQuests = createQuestService(() => api, identity, store);
  const trialAttempt = await trialQuests.start(2000000);
  assert.ok(trialAttempt.waves.monsters.length > 0, 'Trial No. 001 has monsters');
  await trialAttempt.abandon();
});
