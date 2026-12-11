import assert from 'node:assert/strict';
import test from 'node:test';
import { gradeLabel, isNewRecord, rewardLine } from '../src/screens/frontier/resultModel.ts';

test('grades, new record and reward lines', () => {
  assert.equal(gradeLabel('5'), 'S'); assert.equal(gradeLabel(7), 'SSS'); assert.equal(gradeLabel(undefined), '');
  assert.equal(isNewRecord({ win: true, score: '120000', previousBest: '0' }), true);
  assert.equal(isNewRecord({ win: true, score: '10', previousBest: '120000' }), false);
  assert.equal(isNewRecord({ win: false, score: '10', previousBest: '0' }), false);
  assert.equal(rewardLine(3, 5, 2, id => (id === 5 ? 'Elixir' : undefined)), 'Elixir x2');
  assert.equal(rewardLine(10, 1, 1), 'Reward #1');
});
