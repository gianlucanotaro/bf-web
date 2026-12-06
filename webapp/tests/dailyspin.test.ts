import assert from 'node:assert/strict';
import { test } from 'node:test';
import { anchorOfGroup, groupOfRewardId, landingRotation, prizeLabel, spaceAngle, spaceOfRewardId } from '../src/screens/dailyspin/viewModel.ts';

test('reward ids are 1-based, six per group', () => {
  assert.equal(groupOfRewardId(1), 1);
  assert.equal(groupOfRewardId(6), 1);
  assert.equal(groupOfRewardId(7), 2);
  assert.equal(anchorOfGroup(2), 7);
  assert.equal(spaceOfRewardId(7), 0);
  assert.equal(spaceOfRewardId(12), 5);
  for (let id = 1; id <= 192; id++) assert.equal(anchorOfGroup(groupOfRewardId(id)) + spaceOfRewardId(id), id);
});

test('landing rotation puts the won space under the top pointer', () => {
  for (let space = 0; space < 6; space++) {
    const rotation = landingRotation(space, 5);
    assert.equal(((rotation + spaceAngle(space)) % 360 + 360) % 360, 0);
    assert.ok(rotation <= -1800);
  }
});

test('prizeLabel groups digits', () => {
  assert.equal(prizeLabel({ name: 'Karma', count: 2000000 }), 'Karma x2,000,000');
});
