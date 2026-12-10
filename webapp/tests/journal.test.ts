import assert from 'node:assert/strict';
import test from 'node:test';
import { ladder, receivable, rows } from '../src/screens/journal/viewModel.ts';

const task = (id: string, value = 5) => ({ task_id: id, name: `t${id}`, instructions: '', value, target_screen: 0 });
test('rows: claimed tasks are absent, receive sorts first, progress is capped', () => {
  const list = rows([task('1'), task('2'), task('3')], [
    { task_id: '1', progress: 2, claim_status: 1, is_available: 1 },
    { task_id: '3', progress: 9, claim_status: 0, is_available: 1 },
  ], [{ task_id: '3', message: '1000x Zel', present_type: 3, target_cnt: 1000 }]);
  assert.deepEqual(list.map(r => [r.task.task_id, r.state, r.progress]), [['3', 'receive', 5], ['1', 'go', 2]]);
  assert.deepEqual(receivable(list), ['3']);
  assert.equal(list[0]!.reward?.message, '1000x Zel');
  assert.equal(rows([task('1')], [{ task_id: '1', progress: 0, claim_status: 1, is_available: 0 }], [])[0]!.state, 'locked');
});
test('ladder finds reached rungs and the next one', () => {
  const m = [300, 100, 200].map((points, i) => ({ milestone_id: String(i), message: '', points, present_type: 8, target_cnt: 1 }));
  const l = ladder(m, 150);
  assert.deepEqual(l.sorted.map(x => x.points), [100, 200, 300]);
  assert.deepEqual(l.reached.map(x => x.points), [100]);
  assert.equal(l.next?.points, 200);
  assert.equal(ladder(m, 999).next, undefined);
});
