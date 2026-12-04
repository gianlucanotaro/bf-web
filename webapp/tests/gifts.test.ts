import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  calendarCells, campaignBanner, campaignTimeLeft, claimableRow, pendingPresents, presentDate, presentKind, presentName,
} from '../src/screens/gifts/viewModel.ts';

const present = (id: string, date: number, extra: Record<string, unknown> = {}) => ({
  user_id: 'u', present_id: id, present_type: 3, target_id: '', target_cnt: 100, target_param: '', receipt_type: 0,
  present_date: date, present_date_str: '', receipt_date: 0, receipt_date_str: '', description: '', list_op: 0, is_receipt: false, ...extra,
});

test('pending presents drop claimed and deleted rows, newest first', () => {
  const rows = pendingPresents([present('1', 10), present('2', 30), present('3', 20, { is_receipt: true }), present('4', 40, { list_op: 3 }), present('5', 30)]);
  assert.deepEqual(rows.map(r => r.present_id), ['5', '2', '1']);
});

test('present names and kinds follow present_type', () => {
  assert.equal(presentKind(6), 'unit');
  assert.equal(presentKind(8), 'gem');
  assert.equal(presentName({ present_type: 3, target_id: '', target_cnt: 5000 }), '5,000 Zel');
  assert.equal(presentName({ present_type: 8, target_id: '', target_cnt: 1 }), '1 Gem');
  assert.equal(presentName({ present_type: 6, target_id: '10011', target_cnt: 1 }, { unit: id => (id === 10011 ? 'Vargas' : undefined) }), 'Vargas');
  assert.equal(presentName({ present_type: 4, target_id: '20000', target_cnt: 3 }), 'Item 20000 ×3');
  assert.equal(presentDate({ present_date: 0, present_date_str: '2026/12/04' }), '2026/12/04');
  assert.equal(presentDate({ present_date: 1733270400, present_date_str: '' }), '2024/12/04');
});

test('calendar cells: one per day of the campaign, stamped up to today', () => {
  const rewards = [3, 1, 2].map(d => ({ id: 1, reward_day: d, reward_img: `/logincampaign/day${d}.png` }))
    .concat([{ id: 2, reward_day: 1, reward_img: 'x.png' }]);
  const cells = calendarCells(rewards, 1, 2);
  assert.deepEqual(cells.map(c => [c.day, c.art, c.claimed, c.today]), [
    [1, 'logincampaign/day1.png', true, false], [2, 'logincampaign/day2.png', true, true], [3, 'logincampaign/day3.png', false, false],
  ]);
  assert.equal(claimableRow(1), 0);
  assert.equal(claimableRow(6), 1);
  assert.equal(claimableRow(0), 0);
});

test('countdown and banner', () => {
  assert.deepEqual(campaignTimeLeft({ start_date: '0', total_days: 2 }, 86400 + 3600 + 120), { d: 0, h: 22, m: 58 });
  assert.deepEqual(campaignTimeLeft({ start_date: '0', total_days: 1 }, 999999), { d: 0, h: 0, m: 0 });
  assert.equal(campaignBanner('/logincampaign/a.png,b.png'), 'logincampaign/a.png');
});
