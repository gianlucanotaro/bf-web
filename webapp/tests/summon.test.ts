import assert from 'node:assert/strict';
import { test } from 'node:test';
import { codecs, createApi, type RequestClass, type UserUnitInfo } from '../src/api/generated.ts';
import { createSummonService } from '../src/game/services/summon.ts';
import { createStore } from '../src/game/store.ts';

const identity = { user_id: '42', gumi_live_userid: '73' };
const selection = { gacha_id: 10, request_count: 2, using_gacha_ticket: 0 };
const operation = (id: number) => ({ user_unit_id: id, change_rate_info: '', gacha_effect_id: id });
const unit = (id: number): UserUnitInfo => ({
  user_unit_id: id, user_id: identity.user_id, unit_id: 10011, unit_type_id: 1, unit_lvl: 1, exp: 0,
  total_exp: 0, base_hp: 1, add_hp: 0, ext_hp: 0, limit_over_hp: 0,
  base_atk: 1, add_atk: 0, ext_atk: 0, limit_over_atk: 0,
  base_def: 1, add_def: 0, ext_def: 0, limit_over_def: 0,
  base_rec: 1, add_rec: 0, ext_rec: 0, limit_over_rec: 0,
  unk: 0, element: '1', leader_skill_id: 0, bb_id: '0', bb_lvl: 0, sbb_id: '0', sbb_lvl: 0,
  equipitem_frame_id: 0, equipitem_id: 0, equipitem_frame_id2: 0, equipitem_id2: 0,
  received_order: id, unk2: 0, is_new: true, extra_passive_skill_id: 0, extra_passive_skill_id2: 0,
  add_extra_passive_skill_id: 0, unit_img_type: 0, omni_level: 0, ext_count: 0,
  fe_bp: 0, fe_used_bp: 0, fe_max_usable_bp: 0, fe_skill_info: '',
});
const catalogue = {
  signalKey: [{ key: '' }],
  gachaInfo: [],
  gachaCategories: [{ id: 1, img: 'banner.png', disp_order: 1, gacha_id_list: '10', start_date: '0', end_date: '0' }],
  unitSelectorGacha: [],
} as const;

test('a confirmed multi-pull sends once and applies all awards and currency through the API callback', async () => {
  const store = createStore();
  store.applyResponse({
    requestClass: 'GetUserInfoRequest',
    body: { unitInfo: [unit(1)], teamInfo: [{ free_gems: 12 }] },
  });
  const requests: RequestClass[] = [];
  const api = createApi({
    async call(requestClass, encoded) {
      requests.push(requestClass);
      if (requestClass === 'GachaListRequest') {
        assert.deepEqual(codecs.GachaListReq.decode(encoded), { loginInfo: [identity] });
        return codecs.GachaListResp.encode(catalogue);
      }
      assert.equal(requestClass, 'GachaActionRequest');
      assert.deepEqual(codecs.GachaActionReq.decode(encoded), { loginInfo: [identity], gachaActionInfo: [selection] });
      return codecs.GachaActionResp.encode({
        ope_user_unit: [operation(2), operation(3)],
        unit_info: [unit(3), unit(2)],
        team_info: [{ free_gems: 2 }],
      });
    },
  }, store.applyResponse);
  const service = createSummonService(() => api, () => identity);
  assert.deepEqual(await service.list(), catalogue);
  const pull = service.preparePull(selection);
  assert.deepEqual(requests, ['GachaListRequest']);
  assert.equal(store.get('team').free_gems, 12);

  const pending = pull.confirm();
  assert.equal(pull.confirm(), pending);
  const result = await pending;
  assert.deepEqual(result.awards, [
    { operation: operation(2), unit: unit(2) },
    { operation: operation(3), unit: unit(3) },
  ]);
  assert.equal(result.reveal, result.awards[1]);
  assert.equal(pull.confirm(), pending);
  assert.deepEqual(requests, ['GachaListRequest', 'GachaActionRequest']);
  assert.deepEqual([...store.get('units').keys()].sort(), ['1', '2', '3']);
  assert.equal(store.get('team').free_gems, 2);
});

test('a rejected pull leaves store state intact and allows a new confirmation', async () => {
  const store = createStore();
  const units = store.get('units');
  const team = store.get('team');
  let attempts = 0;
  const rejection = new Error('Gate closed');
  const api = createApi({
    async call(requestClass) {
      if (requestClass === 'GachaListRequest') return codecs.GachaListResp.encode(catalogue);
      assert.equal(requestClass, 'GachaActionRequest');
      if (++attempts === 1) throw rejection;
      return codecs.GachaActionResp.encode({ ope_user_unit: [operation(2)] });
    },
  }, store.applyResponse);
  const service = createSummonService(() => api, () => identity);
  const pull = service.preparePull(selection);
  await assert.rejects(pull.confirm(), rejection);
  await assert.rejects(pull.confirm(), rejection);
  assert.equal(attempts, 1);
  assert.equal(store.get('units'), units);
  assert.equal(store.get('team'), team);
  assert.deepEqual(await service.list(), catalogue);

  const fresh = await service.preparePull({ ...selection, request_count: 1 }).confirm();
  assert.equal(attempts, 2);
  assert.deepEqual(fresh.awards, [{ operation: operation(2), unit: undefined }]);
});
