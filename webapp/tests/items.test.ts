import assert from 'node:assert/strict';
import test from 'node:test';
import { Battle } from '../src/battle/engine.ts';
import { itemDef } from '../src/battle/items.ts';

const mk = (key: string, hp: number, max: number) => ({ key, side: 'player' as const, unitId: 1, name: key, element: 1, maxHp: max, hp, atk: 100, def: 100, rec: 100, hits: [], dropChecks: 1, bc: 0, buffs: { atk: 0, def: 0, rec: 0, crit: 0, turns: 0 } });
const foe = { key: 'e', side: 'enemy' as const, unitId: 2, name: 'e', element: 1, maxHp: 99999, hp: 99999, atk: 1, def: 1, rec: 0, hits: [], dropChecks: 0, bc: 0, buffs: { atk: 0, def: 0, rec: 0, crit: 0, turns: 0 } };

test('Cure item heals one ally and is logged', () => {
  const def = itemDef({ id: 20000, name: 'Cure', thumbnail: '', item_type: 1, target_area: 1, skill_type: '2', passive_skill_info: '100,120,0,0' })!;
  assert.ok(def);
  const b = new Battle([mk('p0', 10, 1000), mk('p1', 10, 1000)] as never, [[{ ...foe }]] as never, 1);
  b.start();
  const ev = b.useItem(20000, def, 'p1');
  assert.ok(ev.some(e => e.t === 'heal'));
  assert.ok(b.party[1]!.hp > 10 && b.party[0]!.hp === 10);
  assert.deepEqual(b.result.itemsUsed, { 20000: 1 });
  assert.ok(!ev.some(e => e.t === 'attack'));
});

test('non-battle items and unknown procs give no definition', () => {
  assert.equal(itemDef({ id: 1, name: 'x', thumbnail: '', item_type: 2, target_area: 1, skill_type: '2', passive_skill_info: '1' }), undefined);
  assert.equal(itemDef({ id: 1, name: 'x', thumbnail: '', item_type: 1, target_area: 1, skill_type: '0', passive_skill_info: '' }), undefined);
});
