import assert from 'node:assert/strict';
import test from 'node:test';
import { Battle, type Fighter } from '../src/battle/engine.ts';

const unit = (key: string, hp: number): Fighter => ({ key, side: 'player', unitId: 1, name: key, element: 1, maxHp: hp, hp, atk: 10, def: 10, rec: 10, hits: [{ frame: 0, pct: 100 }], dropChecks: 1, bc: 0, buffs: { atk: 0, def: 0, rec: 0, crit: 0, turns: 0 } });
const boss = (): Fighter => ({ key: 'e', side: 'enemy', unitId: 2, name: 'boss', element: 1, maxHp: 1e9, hp: 1e9, atk: 100000, def: 10, rec: 0, hits: [{ frame: 0, pct: 100 }], dropChecks: 0, bc: 0, buffs: { atk: 0, def: 0, rec: 0, crit: 0, turns: 0 }, minAct: 3, maxAct: 3 });

test('a wiped squad is replaced by the next one and the battle continues; the last wipe loses', () => {
  const b = new Battle([unit('a0', 10)], [[boss()]], 3);
  b.reserves = [[unit('b0', 10)], [unit('c0', 10)]];
  b.start();
  const first = b.endPlayerPhase();
  assert.ok(first.some(e => e.t === 'squad' && e.index === 1), 'second squad steps in');
  assert.deepEqual(b.party.map(f => f.key), ['b0']);
  assert.equal(b.over, false);
  assert.equal(b.squadsLeft, 1);
  const second = b.endPlayerPhase();
  assert.ok(second.some(e => e.t === 'squad' && e.index === 2));
  assert.deepEqual(b.party.map(f => f.key), ['c0']);
  const third = b.endPlayerPhase();
  assert.ok(third.some(e => e.t === 'end' && !e.win), 'no squad left: the battle is lost');
  assert.equal(b.over, true);
});
