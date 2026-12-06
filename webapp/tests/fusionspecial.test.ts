import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describeMaterialEffects as preview, validateMaterials as validate } from '../src/screens/fusion/special.ts';

const base = { user_id: 'a', user_unit_id: 1, unit_type_id: 2, unit_lvl: 120, bb_id: '1', sbb_id: '2',
  bb_lvl: 10, sbb_lvl: 10, omni_level: 3, equipitem_frame_id2: -1, fe_bp: 0, fe_used_bp: 0,
  fe_max_usable_bp: 120, ext_hp: 0, ext_atk: 0, ext_def: 0, ext_rec: 0 };
const row = { category: 10, element: 2, rarity: 8, max_lv: 120, cost: 45, param_max: '100:50:60:70' };
function mat(id: number, props = {}, instance = id) {
  return { unit: { user_id: 'a', unit_id: id, user_unit_id: instance },
    mst: { id, category: 20, element: 2, kind: 1, rarity: 2, skill_id: 0, ...props } };
}

test('Mystery Frog validates before preview and rerolls away from the current type', () => {
  const frog = mat(99, { kind: 10010 });
  for (const [mst, mats] of [[row, [frog, mat(88)]], [{ ...row, max_lv: 1 }, [frog]], [undefined, [frog]]]) {
    assert.deepEqual(validate(base, mst, mats), ['Use one Mystery Frog on a levelable unit']);
    assert.deepEqual(preview(base, mst, mats), []);
  }
  assert.deepEqual(preview(base, row, [frog]), [{ kind: 'typeChange', resetLevel: 1, rainbowCrystals: 3,
    targets: [1, 3, 4, 5, 6].map(unitType => ({ unitType, weight: unitType === 6 ? 0.25 : 1 })) }]);
  for (let t = 1; t <= 6; t++)
    assert.deepEqual(preview(base, row, [mat(99, { kind: 10010 + t })])[0].targets, [{ unitType: t, weight: 1 }]);
  for (const mats of [[], [frog, frog], [mat(99, {}, 1)]])
    assert.deepEqual(validate(base, row, mats), ['Invalid fusion materials']);
  assert.deepEqual(validate(base, row, [{ ...frog, unit: { ...frog.unit, user_id: 'other' } }]), ['Fusion material not owned']);
});

test('sphere frogs use pre-fusion slot for SP and unlock only once', () => {
  const pair = [mat(20302), mat(20302, {}, 77)];
  assert.deepEqual(preview(base, row, pair), [{ kind: 'sphereSlot' }]);
  assert.deepEqual(preview({ ...base, equipitem_frame_id2: 4 }, row, pair), [{ kind: 'spBonus', amount: 20 }]);
});

test('guaranteed SP table, Emperor eligibility, raising the limit and spent SP', () => {
  const all = [mat(99, { burst_level_boost: 1 }), mat(98, { burst_level_boost: 2 }),
    mat(97, { burst_level_boost: 4 }), mat(96, { burst_level_boost: 20 }), mat(750004, { burst_level_boost: 20 }),
    mat(750003), mat(95, { category: 10 })];
  assert.deepEqual(preview(base, row, all), [{ kind: 'spBonus', amount: 64 }]);
  const emperors = [mat(750005), mat(750005, {}, 100), mat(750005, {}, 101)];
  assert.deepEqual(preview({ ...base, fe_used_bp: 116, fe_bp: 3 }, row, [...all, ...emperors]), [
    { kind: 'spLimit', amount: 10 }, { kind: 'spBonus', amount: 11 }]);
  for (const changes of [{ omni_level: 2 }, { unit_lvl: 119 }, { sbb_lvl: 9 }, { fe_max_usable_bp: 130 }])
    assert.deepEqual(preview({ ...base, ...changes }, row, emperors), []);
  assert.deepEqual(preview(base, { ...row, rarity: 7 }, emperors), []);
});

test('BB levels overflow into SBB after a free unlock, skill-less bases gain neither', () => {
  const b = { ...base, bb_lvl: 9, sbb_lvl: 0 };
  const mats = [mat(25, { category: 10 }), mat(750003), mat(26, { burst_level_boost: 3 })];
  assert.deepEqual(preview(b, row, mats), [{ kind: 'burstLevels', bb: 1, sbb: 5 }]);
  assert.deepEqual(preview({ ...b, bb_id: '0' }, row, mats), []);
  assert.deepEqual(preview({ ...b, sbb_id: '' }, row, mats), [{ kind: 'burstLevels', bb: 1, sbb: 0 }]);
});

test('independent chance rolls share available room and keep guaranteed gains separate', () => {
  const fodder = [mat(81, { kind: 0, skill_id: 2 }), mat(82, { kind: 0, skill_id: 7, element: 5, rarity: 4 })];
  assert.deepEqual(preview({ ...base, sbb_lvl: 9 }, row, fodder), [
    { kind: 'burstChance', percent: 20, maxGain: 1 }, { kind: 'burstChance', percent: 10, maxGain: 1 }]);
  assert.deepEqual(preview({ ...base, fe_bp: 119 }, row, fodder), [
    { kind: 'spChance', percent: 21, maxGain: 1 }, { kind: 'spChance', percent: 23, maxGain: 1 }]);
  assert.deepEqual(preview({ ...base, fe_bp: 119 }, row, [...fodder, mat(750003)]), [{ kind: 'spBonus', amount: 1 }]);
});

test('imps accumulate in ext stats, limited by recipient caps and eligible Omni+ cost bands', () => {
  const mats = [40432, 10452, 20442, 30432, 50612].map(id => mat(id));
  const b = { ...base, ext_hp: 90, ext_rec: 70 };
  const gains = (hp, atk, def, rec) => Object.entries({ hp, atk, def, rec })
    .filter(([, amount]) => amount).map(([stat, amount]) => ({ kind: 'impStat', stat, amount }));
  assert.deepEqual(preview(b, { ...row, cost: 1 }, mats), gains(10, 50, 60, 0));
  assert.deepEqual(preview(b, row, mats), gains(200, 80, 80, 80));
  assert.deepEqual(preview(b, undefined, mats), []);
});
