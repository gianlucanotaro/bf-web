import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { UserUnitInfo } from '../src/api/generated.ts';
import { buildEvoRequest, evolutionOptions, planEvolution, recipeSlots } from '../src/screens/evolution/viewModel.ts';

const unit = (user_unit_id: number, unit_lvl: number, unit_id = 7) =>
  ({ user_unit_id, unit_lvl, unit_id } as UserUnitInfo);
const base = { ...unit(99, 40), equipitem_frame_id2: 900 };
const row = {
  unit_id: 7, evo_unit_id: 8, zel: 100, karma: 50,
  material_1: 7, material_2: 7, material_2_kind: 2, material_3: 0,
  material_4: 7, material_4_kind: 3, material_8: 7, material_8_kind: 2, material_9: 7, material_9_kind: 2,
};
const stock = (instance_id: number, item_num: number) =>
  ({ instance_id, item_id: 7, item_num, new_flg: 0, disp_order: 0 });
const input = {
  base, row, units: [base, unit(1, 1), unit(2, 1), unit(3, 8), unit(4, 4), unit(5, 3), unit(6, 1, 10)],
  warehouse: [stock(900, 1), stock(3, 2), stock(451, 1)],
  favorites: new Set(['1']), inSquad: new Set(['2']), team: { zel: '100', karma: '50' },
  unitMst: new Map([[7, { max_lv: 40 }], [8, { max_lv: 60 }]]),
};

test('options preserve branches and slots merge by kind and ID in first-seen order', () => {
  const branch = { ...row, evo_unit_id: 9 };
  assert.deepEqual(evolutionOptions([row, { ...row, unit_id: 8 }, branch], 7), [row, branch]);
  assert.deepEqual(recipeSlots(row), [{ kind: 'unit', id: 7, need: 2 }, { kind: 'item', id: 7, need: 3 }]);
});

test('level gate uses the source maximum', () => {
  const plan = planEvolution({ ...input, base: { ...base, unit_lvl: 39 } });
  assert.equal(plan.levelOk, false);
  assert.equal(plan.possible, false);
  assert.match(plan.reasons.join(' '), /maximum level/);
});

test('only eligible copies are counted and the two lowest levels are spent', () => {
  const plan = planEvolution(input);
  assert.equal(plan.possible, true);
  assert.equal(plan.slots[0]?.have, 3);
  assert.deepEqual(plan.materialUnitIds, [5, 4]);
  const short = planEvolution({ ...input, units: [base, unit(1, 1), unit(2, 1), unit(6, 1, 10)] });
  assert.equal(short.slots[0]?.have, 0);
  assert.equal(short.possible, false);
});

test('item shortages exclude worn and empty rows and block request construction', () => {
  const plan = planEvolution({ ...input, warehouse: [stock(900, 1), stock(3, 2), stock(451, 0)] });
  assert.equal(plan.slots[1]?.have, 2);
  assert.equal(plan.possible, false);
  assert.throws(() => buildEvoRequest(plan), /Need 3 of item #7, have 2/);
});

test('both recipe prices must be covered, with equality sufficient', () => {
  assert.equal(planEvolution(input).canAfford, true);
  for (const [team, currency] of [[{ zel: '99', karma: '50' }, /Zel/], [{ zel: '100', karma: '49' }, /Karma/]] as const) {
    const plan = planEvolution({ ...input, team });
    assert.equal(plan.canAfford, false);
    assert.equal(plan.possible, false);
    assert.match(plan.reasons.join(' '), currency);
  }
});

test('request repeats unit entries and names item copies only by warehouse index in elem_units', () => {
  const units = [{ role: '1', user_unit_id: 99 }, { role: '2', user_unit_id: 5 }, { role: '2', user_unit_id: 4 }];
  assert.deepEqual(buildEvoRequest(planEvolution(input)), {
    units, target: [{ target_mst_id: 8 }], zel_cost_list: [{ cost: 100 }],
    elem_units: [...units.map(entry => ({ ...entry, material_kind: 1 })),
      ...[3, 3, 451].map(user_unit_id => ({ role: '2', material_kind: 2, user_unit_id }))],
  });
});
