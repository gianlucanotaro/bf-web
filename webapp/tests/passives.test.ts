import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Battle, applyLeaderSkill, parseLeaderSkill, type Fighter } from '../src/battle/engine.ts';
// test:unit enumerates its entry points; keep both passive suites under this one.
import './extra.test.ts';

const f = (over: Partial<Fighter>): Fighter => ({
  key: 'x', side: 'player', unitId: 1, name: 'x', element: 1, maxHp: 1000, hp: 1000, atk: 500, def: 300, rec: 100,
  hits: [{ frame: 0, pct: 100 }], dropChecks: 2, bc: 0, buffs: { atk: 0, def: 0, rec: 0, turns: 0 }, ...over,
});
const apply = (processId: string, params: string, party: Fighter[]) => {
  const ls = parseLeaderSkill(processId, params);
  assert.ok(ls, `leader skill ${processId} parsed`);
  applyLeaderSkill(party, ls!);
};

test('spark damage, crit damage and BC efficacy passives become permanent effects', () => {
  const p = f({ key: 'p0' });
  apply('31@34@32', '15,0,0,0,0,0@0.5@40', [p]);
  assert.equal(p.effects?.sparkDamage?.value, 15);
  assert.equal(p.effects?.critDamage?.value, 50); // 34: crit multiplier 0.5 -> 50%
  assert.equal(p.effects?.bcEfficacy?.value, 40);
  assert.equal(p.effects?.sparkDamage?.turns, Infinity);
});

test('element passives: weakness damage (50) and mitigation (62, 5) name their elements', () => {
  const p = f({ key: 'p0' });
  apply('50@62@5', '1,0,0,0,0,0,0.5@1,3,0,0,0,0,15@4,10', [p]);
  assert.equal(p.effects?.weakBonus1?.value, 50);
  assert.equal(p.effects?.mitigate1?.value, 15);
  assert.equal(p.effects?.mitigate3?.value, 15);
  assert.equal(p.effects?.mitigate4?.value, 10);
});

test('BC fill when attacked (25) and on spark (47) keep their low / high / chance', () => {
  const p = f({ key: 'p0' });
  apply('25@47', '200,400,100@100,200,50', [p]);
  assert.deepEqual([p.effects?.bcHit?.value, p.effects?.bcHit?.high, p.effects?.bcHit?.chance], [200, 400, 100]);
  assert.deepEqual([p.effects?.bcSpark?.value, p.effects?.bcSpark?.high, p.effects?.bcSpark?.chance], [100, 200, 50]);
});

test('BB cost reduction (48), burst atk (64), gradual BB fill (9) and heal over time (33)', () => {
  const burst = { id: 1, name: 'b', cost: 10, procs: [{ id: 1, params: [100] }], hits: [{ frame: 0, pct: 100 }], targetAll: false, element: 1 };
  const p = f({ key: 'p0', burst });
  apply('48@64@9@33', '15@120,120,120@5@500,1000,0', [p]);
  assert.equal(p.burst!.cost, 8.5);
  assert.equal(p.effects?.bbAtk?.value, 120);
  assert.equal(p.effects?.bcTurn?.value, 5);
  assert.deepEqual(p.hot && [p.hot.lo, p.hot.hi], [500, 1000]);
});

test('unique element count passive (41) applies only with enough elements', () => {
  const five = [1, 2, 3, 4, 5].map(e => f({ key: `p${e}`, element: e }));
  apply('41', '5,25,0,0,0,0', five);
  assert.equal(five[0]!.ls?.atk, 25);
  const three = [1, 2, 3].map(e => f({ key: `q${e}`, element: e }));
  apply('41', '5,25,0,0,0,0', three);
  assert.ok(!three[0]!.ls || three[0]!.ls.atk === 0);
});

test('a passive effect changes real damage: spark damage and element weakness bonus', () => {
  const plain = f({ key: 'p0', atk: 1000 });
  const boosted = f({ key: 'p1', atk: 1000 });
  apply('50', '1,0,0,0,0,0,0.5', [boosted]); // fire units: +50% weakness damage
  const foe = () => f({ key: 'w0e0', side: 'enemy', element: 3, maxHp: 1e9, hp: 1e9, def: 0 });
  const a = new Battle([plain], [[foe()]], 1), b = new Battle([boosted], [[foe()]], 1);
  const dmg = (battle: Battle, key: string) => battle.act(key, 'attack').filter(e => e.t === 'hit').reduce((n, e) => n + (e.t === 'hit' ? e.dmg : 0), 0);
  assert.ok(dmg(b, 'p1') > dmg(a, 'p0') * 1.2);
});

test('unsupported passive ids are left out, not guessed', () => {
  assert.equal(parseLeaderSkill('43', '10'), undefined);
});

test('mitigation (8), HC efficacy (10), chance mitigation (14) and the resist bundle (53) decode to effects', () => {
  const p = f({ key: 'p0' });
  apply('8@10@14@53', '20@30@40,100@10,20,15,25,0,0', [p]);
  assert.equal(p.effects?.mitigation?.value, 20);
  assert.equal(p.effects?.hcEfficacy?.value, 30);
  assert.deepEqual([p.effects?.chanceMitigation?.value, p.effects?.chanceMitigation?.chance], [40, 100]);
  assert.deepEqual([p.effects?.critBaseResist?.value, p.effects?.critBuffResist?.value, p.effects?.elemBaseResist?.value, p.effects?.elemBuffResist?.value], [10, 20, 15, 25]);
});

test('a 100% chance mitigation lowers damage taken', () => {
  const mk = (extra?: string) => {
    const d = f({ key: 'd', side: 'enemy' }), a = f({ key: 'a' });
    const b = new Battle([f({ key: 'p0' })], [[d]], 7);
    if (extra) apply('14', extra, [d]);
    return b.calcAttack(a, d, 1, false);
  };
  const plain = mk(), mitigated = mk('50,100');
  assert.ok(mitigated < plain * 0.7, `${mitigated} vs ${plain}`);
});
