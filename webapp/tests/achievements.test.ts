import assert from 'node:assert/strict';
import test from 'node:test';
import { categories, claimRequests, claimable, dedicateSubject, entries, maxBuy, maxDedicate, merit, onSale, remaining, rewardOf, statusOf } from '../src/screens/achievements/viewModel.ts';

const subj = (id: number, category: number, cond_type = 0, disp_order = id) => ({ id, name: `s${id}`, description: '', category, cond_type, disp_order, point: 10, cond_param: '1' });
const user = (id: number, state: number, reward_received: number) => ({ subject_id: String(id), progress: '3', need_count: 5, state, reward_received, new_flag: 0 });

test('status follows reward_received', () => {
  assert.deepEqual([statusOf(user(1, 1, 0)), statusOf(user(1, 2, 1)), statusOf(user(1, 2, 2)), statusOf(undefined)], ['in-progress', 'claimable', 'claimed', 'hidden']);
});
test('a tab lists claimable first, claimed last, skips dedicate buckets and unknown subjects', () => {
  const s = [subj(1, 1), subj(2, 1), subj(3, 1), subj(9, 3, 4), subj(8, 3, 9), subj(7, 1)];
  const u = [user(1, 1, 0), user(2, 2, 2), user(3, 2, 1), user(9, 1, 0), user(8, 1, 0)];
  assert.deepEqual(entries(s, u, 1).map(e => e.subject.id), [3, 1, 2]);
  assert.deepEqual(entries(s, u, 3).map(e => e.subject.id), [8]);
  assert.deepEqual(categories(s), [1]);
  const c = claimable(entries(s, u, 1));
  assert.deepEqual(claimRequests(c), [{ category: 1, cond_type: 0, subject_id: '3' }]);
});
test('dedicating: merit per point, owned amount and the day cap bound the maximum', () => {
  assert.equal(merit(1050, 100), 10);
  assert.equal(maxDedicate(5050, 100, 1000, 0), 5000);
  assert.equal(maxDedicate(999999, 100, 1000, 990), 1000);
  assert.equal(maxDedicate(999999, 100, 1000, 1000), 0);
  assert.equal(maxDedicate(5000, 0, 1000, 0), 0);
  assert.equal(dedicateSubject([subj(9000010, 3, 4), subj(9000000, 3, 4), subj(5, 1)], 4)?.id, 9000000);
});
test('shop: stock, affordability, window and reward', () => {
  const t = { id: 819, name: 'x', description: '', price: 50, reward_info: '6:18830:1:1:0', limit_count: 3, start_date: '2020-01-01 00:00:00', end_date: '2037-12-31 23:59:59' };
  assert.equal(remaining(t, [{ trade_id: '819', count: 1 }]), 2);
  assert.equal(maxBuy(t, [{ trade_id: '819', count: 1 }], 1000), 2);
  assert.equal(maxBuy(t, [], 120), 2);
  assert.equal(onSale(t, Date.UTC(2026, 11, 9)), true);
  assert.equal(onSale(t, Date.UTC(2019, 0, 1)), false);
  assert.deepEqual(rewardOf(t), { type: 6, target: 18830, quantity: 1 });
});
