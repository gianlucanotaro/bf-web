import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApi, type RequestClass } from '../src/api/generated.ts';
import { Session } from '../src/game/session.ts';
import { createSummonService } from '../src/game/services/summon.ts';
import { TUTORIAL_GIFT_RECEIPT_TYPE } from '../src/game/services/tutorial.ts';
import { createStore } from '../src/game/store.ts';
import { BfClient } from '../src/net/client.ts';
import * as metadata from '../src/net/keys.generated.ts';

const SERVER = process.env.BF_SERVER ?? 'http://127.0.0.1:9960';
const TUTORIAL_GATE = 2000;

test('LIVE: a fresh guest finishes the tutorial, receives the starter gems and pays a gem gate with them', async () => {
  const client = new BfClient(() => metadata, SERVER);
  const store = createStore();
  const requests: RequestClass[] = [];
  const api = createApi({
    async call(requestClass, encoded) {
      requests.push(requestClass);
      return client.call(requestClass, encoded).catch(() => {
        throw new Error(`${requestClass} transport failed`);
      });
    },
  }, store.applyResponse);
  const session = new Session(client, store, () => api);

  // New player: the same calls the web client makes from the title and create screens.
  assert.equal(await session.start({ getItem: () => null, setItem: () => {} }), true);
  await session.createUser('SummonTest', 1);
  assert.deepEqual(requests.slice(0, 2), ['InitializeRequest', 'CreateUserRequest']);
  assert.ok(requests.includes('TutorialUpdateRequest'));
  assert.ok(requests.includes('PresentListRequest'));
  assert.ok(requests.includes('PresentReceiptRequest'));
  assert.equal(store.get('user').tutorial_end_flag, true);

  // The starter pack arrives as tutorial presents; its gems land in the store.
  const gifts = session.takeTutorialGifts();
  assert.ok(gifts.length > 0, 'the server queued no tutorial presents (is <balance_root>/server/starter.json set?)');
  assert.ok(gifts.every(gift => gift.receipt_type === TUTORIAL_GIFT_RECEIPT_TYPE));
  const starterGems = gifts.filter(gift => gift.present_type === 8).reduce((sum, gift) => sum + gift.target_cnt, 0);
  assert.ok(starterGems > 0, 'the starter pack has no gems');
  const gems = store.get('team').free_gems ?? 0;
  assert.equal(gems, starterGems, 'a new player starts with no gems before the starter pack');
  assert.deepEqual(session.takeTutorialGifts(), []);

  // Finishing again is harmless: nothing is queued or claimed twice.
  const again = await session.createUser('SummonTest', 1).then(() => session.takeTutorialGifts());
  assert.deepEqual(again, []);
  assert.equal(store.get('team').free_gems, gems);

  const login = { gumi_live_userid: session.gumiId, user_id: session.userId };
  const previousUnits = store.get('units');
  const service = createSummonService(() => api, () => login);
  const start = requests.length;
  const catalogue = await service.list();
  const listed = new Set(catalogue.gachaCategories.flatMap(row => row.gacha_id_list.split(',').map(Number)));
  const selector = new Set(catalogue.unitSelectorGacha.map(row => row.gacha_id));
  assert.equal(listed.has(TUTORIAL_GATE), false, 'the tutorial gate stays listed after the tutorial');
  const gate = catalogue.gachaInfo.find(row => listed.has(row.id) && !selector.has(row.id)
    && row.gems > 0 && row.gems <= gems);
  assert.ok(gate, `no listed gem gate costs at most ${gems} gems`);

  const pull = service.preparePull({ gacha_id: gate.id, request_count: 1, using_gacha_ticket: 0 });
  const pending = pull.confirm();
  assert.equal(pull.confirm(), pending);
  const { awards, reveal } = await pending;
  assert.equal(awards.length, 1);
  assert.equal(reveal, awards[0]);
  const award = awards[0];
  assert.ok(award?.unit);
  assert.ok(award.operation.gacha_effect_id > 0);
  assert.ok((session.init.gachaEffects ?? []).some(effect => effect.id === award.operation.gacha_effect_id),
    'the reveal effect is not in the Initialize gacha effect table');
  const id = String(award.operation.user_unit_id);
  assert.equal(previousUnits.has(id), false);
  assert.deepEqual(store.get('units').get(id), award.unit);
  assert.equal(store.get('units').size, previousUnits.size + 1);
  assert.equal(store.get('team').free_gems, gems - gate.gems);
  assert.deepEqual(requests.slice(start), ['GachaListRequest', 'GachaActionRequest']);
});
