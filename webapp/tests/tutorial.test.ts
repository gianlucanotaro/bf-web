import assert from 'node:assert/strict';
import { test } from 'node:test';
import { codecs, createApi, type RequestClass, type UserPresentInfo } from '../src/api/generated.ts';
import { finishTutorial, giftReward, tutorialGifts, TUTORIAL_END_CHAPTER } from '../src/game/services/tutorial.ts';
import { createStore } from '../src/game/store.ts';

const login = { gumi_live_userid: '73', user_id: '42' };
const present = (id: string, type: number, count: number, receipt = 1, claimed = false): UserPresentInfo => ({
  user_id: '42', present_id: id, present_type: type, target_id: type === 4 ? '20000' : '', target_cnt: count,
  target_param: '', receipt_type: receipt, present_date: 1, present_date_str: '', receipt_date: claimed ? 2 : 0,
  receipt_date_str: '', description: 'Tutorial Complete Bonus', list_op: claimed ? 3 : 1, is_receipt: claimed,
});

function fakeServer(box: UserPresentInfo[]) {
  const store = createStore();
  const requests: RequestClass[] = [];
  const api = createApi({
    async call(requestClass, encoded) {
      requests.push(requestClass);
      if (requestClass === 'TutorialUpdateRequest') {
        const body = codecs.TutorialUpdateReq.decode(encoded);
        assert.deepEqual(body.loginInfo, [{ ...login, tutorial_status: TUTORIAL_END_CHAPTER, tutorial_end_flag: true }]);
        return codecs.EmptyAck.encode({});
      }
      if (requestClass === 'PresentListRequest') {
        assert.deepEqual(codecs.PresentListReq.decode(encoded), { loginInfo: [login] });
        return codecs.PresentListResp.encode({ presents: box });
      }
      if (requestClass === 'PresentReceiptRequest') {
        const body = codecs.PresentReceiptReq.decode(encoded);
        const ids = new Set(body.nodes.map(node => node.present_id));
        assert.ok(body.nodes.every(node => node.receipt_type === 1));
        const gems = box.filter(p => ids.has(p.present_id) && p.present_type === 8).reduce((s, p) => s + p.target_cnt, 0);
        const after = box.map(p => (ids.has(p.present_id) ? { ...p, is_receipt: true, list_op: 3 } : p));
        return codecs.PresentReceiptResp.encode({ presents: after, teamInfo: [{ free_gems: gems }] });
      }
      throw new Error(`unexpected ${requestClass}`);
    },
  }, store.applyResponse);
  return { api, store, requests };
}

test('finishing the tutorial claims only the unclaimed tutorial presents and applies the HUD currency', async () => {
  const box = [
    present('3', 8, 100), present('2', 3, 10000), present('1', 4, 3),
    present('9', 8, 1, 0), present('8', 3, 50, 1, true),
  ];
  const { api, store, requests } = fakeServer(box);
  const claimed = await finishTutorial(api, login);
  assert.deepEqual(claimed.map(p => p.present_id), ['3', '2', '1']);
  assert.deepEqual(requests, ['TutorialUpdateRequest', 'PresentListRequest', 'PresentReceiptRequest']);
  assert.equal(store.get('team').free_gems, 100);
});

test('finishing again with nothing left to claim sends no receipt', async () => {
  const { api, requests } = fakeServer([present('3', 8, 100, 1, true), present('9', 8, 1, 0)]);
  assert.deepEqual(await finishTutorial(api, login), []);
  assert.deepEqual(requests, ['TutorialUpdateRequest', 'PresentListRequest']);
});

test('tutorial gift selection and reward kinds', () => {
  assert.deepEqual(tutorialGifts([present('1', 8, 5), present('2', 8, 5, 0), present('3', 8, 5, 1, true)]).map(p => p.present_id), ['1']);
  assert.deepEqual(giftReward(present('1', 8, 100)), { kind: 'gem', amount: 100 });
  assert.deepEqual(giftReward(present('1', 3, 10)), { kind: 'zel', amount: 10 });
  assert.deepEqual(giftReward(present('1', 11, 7)), { kind: 'karma', amount: 7 });
  assert.deepEqual(giftReward(present('1', 4, 3)), { kind: 'item', itemId: 20000, amount: 3 });
  assert.equal(giftReward(present('1', 8000, 1)), undefined);
});
