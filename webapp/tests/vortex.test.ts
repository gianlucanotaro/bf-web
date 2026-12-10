import assert from 'node:assert/strict';
import test from 'node:test';
import { canReceive, canUse, nextReceiptText, parseUsagePattern, windowText } from '../src/screens/vortex/viewModel.ts';

const metal = '1:1:Metal Parade!:100600,100602:6/3:1:Super Metal Parade:100601:6/5:3:Mega Metal Parade:100614:6';
test('usage pattern parses into tiers; the Imp key has one', () => {
  const t = parseUsagePattern(metal);
  assert.deepEqual(t.map(x => [x.count, x.cost, x.name]), [[1, 1, 'Metal Parade!'], [3, 1, 'Super Metal Parade'], [5, 3, 'Mega Metal Parade']]);
  assert.deepEqual(t[0]!.dungeons, [100600, 100602]);
  assert.equal(parseUsagePattern('1:0:Garden of Imps:102920:').length, 1);
  assert.deepEqual(parseUsagePattern('junk'), []);
});
const mst = { id: 1, name: 'Metal Key', dungeon_id: 1, thumbnail_img: '', limit_sec: 1800, possession_limit: 50, distribute_flag: 1, distribute_days: [1], usage_pattern: metal };
const info = (possession: number, flg = 1) => ({ dungeon_key_id: 1, possession, receipt_possible_flg: flg, next_receipt_possible_date: '', active_type: 0 });
test('receive and use rules', () => {
  assert.equal(canReceive(mst, info(0)), true);
  assert.equal(canReceive(mst, info(0, 0)), false);
  assert.equal(canReceive(mst, info(50)), false);
  assert.equal(canReceive(mst, undefined), false);
  const [one, three] = parseUsagePattern(metal);
  assert.equal(canUse(one!, info(1)), true);
  assert.equal(canUse(three!, info(2)), false);
});
test('texts', () => {
  assert.equal(windowText(1800), '30 min');
  assert.equal(windowText(5400), '1h 30m');
  assert.equal(nextReceiptText({ ...info(0), next_receipt_possible_date: '2026-12-07 08:00:00' }), 'Next key: 2026-12-07 08:00:00');
  assert.equal(nextReceiptText(info(0)), '');
});
