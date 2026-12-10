import assert from 'node:assert/strict';
import test from 'node:test';
import { createTally } from '../src/frontier/tally.ts';

const f = (key: string, hp: number) => ({ key, hp }) as never;
test('counts sparks, weak hits, damage, overkills, burst kills, multi-kills and the clear-in-N-turns flags', () => {
  const t = createTally(() => new Set(['p1']));
  t.feed({ t: 'wave', wave: 1, enemies: [f('e1', 100), f('e2', 100)] });
  t.feed({ t: 'turn', turn: 1 });
  t.feed({ t: 'attack', actor: 'p1', target: 'e1', burst: true });
  t.feed({ t: 'hit', actor: 'p1', target: 'e1', dmg: 150, crit: false, weak: true, spark: true, hitIndex: 0 });
  t.feed({ t: 'death', target: 'e1' });
  t.feed({ t: 'attack', actor: 'p1', target: 'e2' });
  t.feed({ t: 'hit', actor: 'p1', target: 'e2', dmg: 100, crit: false, weak: false, hitIndex: 0 });
  t.feed({ t: 'death', target: 'e2' });
  t.feed({ t: 'enemyPhase' });
  const [b] = t.battles(true, 1);
  assert.deepEqual([b.sparkCnt, b.weakAtkCnt, b.totalDmg, b.overKillCnt, b.bbKillCnt, b.multiKillCnt], [1, 1, 250, 1, 1, 1]);
  assert.equal(b.oneTurnWin, true); assert.equal(b.winCnt, 1); assert.equal(b.itemUseCnt, 1); assert.equal(b.totalEnemyHp, 200);
});
test('player deaths count as dead units and a lost last wave is not a win', () => {
  const t = createTally(() => new Set(['p1']));
  t.feed({ t: 'wave', wave: 1, enemies: [f('e1', 10)] });
  t.feed({ t: 'death', target: 'p1' });
  assert.equal(t.battles(false)[0].deadCnt, 0 + 1);
  assert.equal(t.battles(false)[0].winCnt, 0);
});
