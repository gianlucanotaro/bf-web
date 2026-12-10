// LIVE: Randall achievements against the local server: the lists, dedicating Zel for Merit, buying from the Merit shop.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApi } from '../src/api/generated.ts';
import { Session } from '../src/game/session.ts';
import { createAchievementsService, MODE } from '../src/game/services/achievements.ts';
import { createStore } from '../src/game/store.ts';
import { BfClient } from '../src/net/client.ts';
import * as metadata from '../src/net/keys.generated.ts';
import { claimable, claimRequests, dedicateSubject, entries, maxBuy, maxDedicate, onSale, remaining, type Subject, type Trade, type UserSubject, type UserTrade } from '../src/screens/achievements/viewModel.ts';

test('LIVE: achievements list, dedicate Zel for Merit and buy from the shop', async () => {
  const client = new BfClient(() => metadata, process.env.BF_SERVER ?? 'http://127.0.0.1:9960');
  const store = createStore();
  const api = createApi({ call: (c, e) => client.call(c, e) }, r => store.applyResponse(r));
  const session = new Session(client, store, () => api);
  const mem = new Map<string, string>();
  assert.equal(await session.start({ getItem: k => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v) }), true);
  await session.createUser(`Ach${Date.now() % 100000}`, 1);
  const ach = createAchievementsService(() => api, () => ({ gumi_live_userid: session.gumiId, user_id: session.userId }));

  const list = await ach.load(MODE.subjects);
  const subjects = (list.subjectMst ?? []) as readonly Subject[];
  assert.ok(subjects.length > 800, 'the subject master is delivered');
  const records = entries(subjects, (list.subjects ?? []) as readonly UserSubject[], 1);
  assert.ok(records.length > 100, 'category 1 lists records');
  // Claim anything already finished (a fresh account usually has the 'first login' style records).
  const ready = claimable(records);
  if (ready.length) {
    const before = list.achievementInfo.id;
    await ach.receive(claimRequests(ready.slice(0, 1)));
    const after = await ach.load(MODE.subjects);
    assert.ok(after.achievementInfo.id >= before, 'merit never drops after a claim');
  }

  // Dedicate Zel for Merit.
  const d = session.init.defines!;
  const zel = Number(store.get('team').zel ?? 0);
  const amount = maxDedicate(zel, d.zel_per_achieve_point, d.max_achieve_point_zel_per_day, 0);
  assert.ok(amount > 0, `enough Zel (${zel}) for at least one Merit point`);
  const subject = dedicateSubject(subjects, 4)!;
  const before = (await ach.load(MODE.shop)).achievementInfo.id;
  await ach.deliver({ condType: 4, subjectId: String(subject.id), amount, points: amount / d.zel_per_achieve_point });
  assert.ok(Number(store.get('team').zel ?? 0) < zel, 'the Zel was spent');
  const shop = await ach.load(MODE.shop);
  const gained = shop.achievementInfo.id - before;
  assert.ok(gained > 0, `Merit rose (+${gained})`);

  // Buy the cheapest affordable offer.
  const trades = ((shop.tradeMst ?? []) as readonly Trade[]).filter(t => onSale(t, Date.now()));
  const owned = (shop.trades ?? []) as readonly UserTrade[];
  const offer = trades.filter(t => maxBuy(t, owned, shop.achievementInfo.id) > 0).sort((a, b) => a.price - b.price)[0];
  if (!offer) { console.warn(`no offer affordable with ${shop.achievementInfo.id} Merit (cheapest ${Math.min(...trades.map(t => t.price))})`); return; }
  const stock = remaining(offer, owned);
  await ach.trade({ tradeId: String(offer.id), count: 1 });
  const after = await ach.load(MODE.shop);
  assert.equal(after.achievementInfo.id, shop.achievementInfo.id - offer.price, 'the price was charged');
  assert.equal(remaining(offer, (after.trades ?? []) as readonly UserTrade[]), stock - 1, 'stock went down by one');
});
