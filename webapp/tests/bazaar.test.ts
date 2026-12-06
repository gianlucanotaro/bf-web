import assert from 'node:assert/strict';
import test from 'node:test';
import { activeTokens, maxBuy, parseReward, timeLeftText } from '../src/screens/bazaar/viewModel.ts';

test('only featured tokens show, in id order; -1 is permanent', () => {
  const t = (token_id: number, timeleft: string) => ({ token_id, name: `t${token_id}`, amount: 0, timeleft });
  assert.deepEqual(activeTokens([t(9, '0'), t(5, '3600'), t(2, '-1')]).map(x => x.token_id), [2, 5]);
});
test('time left text', () => {
  assert.equal(timeLeftText('-1'), '');
  assert.equal(timeLeftText('90061'), '1d 1h left');
  assert.equal(timeLeftText('3700'), '1h 1m left');
  assert.equal(timeLeftText('120'), '2m left');
});
test('rewards parse and maxBuy is bounded by stock and tokens', () => {
  assert.deepEqual(parseReward('6:730312:1:0:0'), { type: 6, target: 730312, quantity: 1 });
  assert.equal(parseReward('x'), undefined);
  assert.equal(maxBuy({ price: 40, remaining: 10 }, 1000), 10);
  assert.equal(maxBuy({ price: 40, remaining: 10 }, 130), 3);
  assert.equal(maxBuy({ price: 40, remaining: 0 }, 1000), 0);
});
