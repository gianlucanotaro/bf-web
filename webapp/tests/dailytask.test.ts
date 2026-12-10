import assert from 'node:assert/strict';
import test from 'node:test';
import { canClaim, claimsLeft, milestones, nextMilestone, rewardLabel, shopPrizes, taskDone, type Prize } from '../src/screens/dailytask/viewModel.ts';

const prize = (id: number, cost: number, milestone: boolean, over: Partial<Prize> = {}): Prize => ({ id, title: `p${id}`, desc: '', present_type: 3, reward_id: 0, reward_count: 1, brave_points_cost: cost, max_claim_count: '1', current_claim_count: 0, milestone_prize: milestone, ...over });
const all = [prize(3, 300, true), prize(1, 1500, false, { max_claim_count: '4294967295' }), prize(2, 100, true), prize(4, 500, true, { current_claim_count: 1 })];

test('prizes split into milestones and shop, sorted by cost', () => {
  assert.deepEqual(milestones(all).map(p => p.id), [2, 3, 4]);
  assert.deepEqual(shopPrizes(all).map(p => p.id), [1]);
});
test('milestones use the total, shop prizes the spendable points, both need claims left', () => {
  assert.equal(canClaim(all[0]!, { total: 300, current: 0 }), true);
  assert.equal(canClaim(all[0]!, { total: 299, current: 999 }), false);
  assert.equal(canClaim(all[1]!, { total: 9999, current: 1499 }), false);
  assert.equal(canClaim(all[1]!, { total: 0, current: 1500 }), true);
  assert.equal(canClaim(all[3]!, { total: 9999, current: 9999 }), false);
  assert.equal(claimsLeft(all[1]!), 4294967295);
});
test('next milestone skips claimed ones; tasks complete at their count; labels', () => {
  assert.equal(nextMilestone(all, { total: 150, current: 0 })?.id, 3);
  assert.equal(nextMilestone(all, { total: 600, current: 0 }), undefined);
  assert.equal(taskDone({ task_count: 3, times_completed: 3 }), true);
  assert.equal(rewardLabel({ present_type: 8000, title: 'SUMMON_TICKET_SINGULAR', reward_count: 1 }), 'Summon Ticket');
  assert.equal(rewardLabel({ present_type: 3, title: 'Zel', reward_count: 50000 }), 'Zel ×50000');
});
