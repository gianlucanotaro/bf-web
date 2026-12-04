import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canBeMaterial, materialExp, mixPrice, previewFusion } from '../src/screens/fusion/viewModel.ts';

test('mixPrice sums (base + material level) * 100 and quarters it at max level', () => {
  assert.equal(mixPrice(10, 50, [1, 5]), (11 + 15) * 100);
  assert.equal(mixPrice(50, 50, [1, 5]), Math.round((51 + 55) * 100 * 0.25));
  assert.equal(mixPrice(1, undefined, []), 0);
});

test('materialExp follows the server formula with the same-element bonus', () => {
  const mst = { id: 1, unit_name: 'x', rarity: 2, element: 1, cost: 3, adjust_exp: 10 };
  const base = Math.trunc(250 / 2.5 + 6 + 10 + 200);
  assert.equal(materialExp({ total_exp: 250 }, mst, 2), base);
  assert.equal(materialExp({ total_exp: 250 }, mst, 1), Math.trunc((250 / 2.5 + 6 + 10 + 200) * 1.5));
});

test('previewFusion totals price and exp across materials', () => {
  const unit = (lv: number, exp: number) => ({ unit_lvl: lv, total_exp: exp } as never);
  const mst = { id: 1, unit_name: 'x', rarity: 1, element: 3, cost: 1 };
  const p = previewFusion(unit(5, 0), { ...mst, max_lv: 40 }, [{ unit: unit(1, 0), mst }, { unit: unit(2, 0), mst }]);
  assert.equal(p.price, (6 + 7) * 100);
  assert.equal(p.gainedExp, 2 * Math.trunc((0 + 2 + 0 + 100) * 1.5));
});

test('canBeMaterial excludes the base, favourites and squad members', () => {
  assert.equal(canBeMaterial('1', '1', new Set(), new Set()), false);
  assert.equal(canBeMaterial('2', '1', new Set(['2']), new Set()), false);
  assert.equal(canBeMaterial('3', '1', new Set(), new Set(['3'])), false);
  assert.equal(canBeMaterial('4', '1', new Set(), new Set()), true);
});
