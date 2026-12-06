import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Battle, parseLeaderSkill, type Fighter } from '../src/battle/engine.ts';
import { checkExtraCondition, decodeExtraSkill, resolveExtraPassives, type ExtraPassiveSkillRow } from '../src/battle/extra.ts';
import { buildParty } from '../src/battle/setup.ts';
import { encode } from '../src/data/schema.ts';
import { setTableSource } from '../src/data/tables.ts';

const row = (over: Partial<ExtraPassiveSkillRow> = {}): ExtraPassiveSkillRow => ({
  id: 10, skill_type: 1, process_id: '1,1', process_param: '20,20,20,0,20', term_param: '1#0,0', ...over,
});
const ctx = { sbbLevel: 10, sphereIds: [10, 20], sphereTypes: [2, 5], categories: [100, 200] };
const enabled = (term: string, overrides: Partial<typeof ctx> = {}, skill_type = 1) => {
  const [condition] = decodeExtraSkill(row({ term_param: term, skill_type })).conditions;
  assert.ok(condition);
  return checkExtraCondition(condition, { ...ctx, ...overrides });
};

test('native extra terms combine clauses and independently combine values inside each clause', () => {
  // GameUtils::isEnableExtraPassive 0x11a3c28 / 0x11a43f0 / 0x11a416c.
  for (const [all, any, a, b] of [[1, 3, 10, 20], [2, 4, 100, 200], [5, 6, 2, 5]]) {
    assert.equal(enabled(`1#${all},${a}:${b}`), true);
    assert.equal(enabled(`1#${all},${a}:999`), false);
    assert.equal(enabled(`1#${any},999:${b}`), true);
    assert.equal(enabled(`1#${any},998:999`), false);
  }
  // 0x11a4620..46c8 short-circuits outer mode 2 on success, modes 0 and 1 on failure.
  assert.equal(enabled('2#4,999%3,20%0,0'), true);
  assert.equal(enabled('1#4,999%3,20%0,0'), false);
  assert.equal(enabled('0#4,999%3,20%0,0'), false);
  assert.equal(enabled('1#0,30000%0,0%0,0'), true);
  assert.equal(enabled('2#0,30000%0,0%0,0'), false);
  assert.equal(enabled(''), true);
});

test('only skill type 1 requires the holder to have SBB level 10', () => {
  // 0x112981c reads the SBB object, 0x11a3814 rejects level <= 9 for type 1 even on an empty term.
  assert.equal(enabled('', { sbbLevel: 9 }), false);
  assert.equal(enabled('', { sbbLevel: 10 }), true);
  for (const type of [2, 3]) assert.equal(enabled('1#0,0', { sbbLevel: 0 }, type), true);
  assert.deepEqual(decodeExtraSkill(row({ skill_type: 99 })).passives, []);
});

test('real extra row 1 keeps duplicate passive IDs aligned and ignores surplus term blocks', () => {
  const skill = decodeExtraSkill(row({
    id: 1, process_id: '1,1@1,1@1,1', process_param: Array(3).fill('100,100,100,100,500').join('@'),
    term_param: '2#1,30000%0,0%0,0@1#0,30000%0,0%0,0@1#0,30000%0,0%0,0@1#0,0%0,0%0,0',
  }));
  assert.deepEqual(skill.passives.map(p => [p.id, p.target, p.effect.hp]), Array(3).fill([1, 'self', 500]));
  assert.deepEqual(skill.conditions.map(c => checkExtraCondition(c, ctx)), [false, true, true]);
  assert.deepEqual(skill.conditions.map(c => checkExtraCondition(c, { ...ctx, sphereIds: [30000] })), [true, true, true]);
});

test('unknown or malformed slots fail closed even in OR terms, and keep their siblings aligned', () => {
  for (const term of ['9#0,0', '2#3,20%7,42', '2#4,[]%3,701019', '1#3,20:', '1#', '1#1,']) {
    assert.deepEqual(decodeExtraSkill(row({ term_param: term })), { passives: [], conditions: [] });
  }
  const skill = decodeExtraSkill(row({
    process_id: '66,1@1,3@1,1@1,2@31,1@9,1@1,1',
    process_param: '22,garbage@1@bad@20,0,0,0,10@0,10,10,0,0,0@300@50',
    term_param: '1#0,0@1#0,0@1#0,0@1#3,20@1#0,0@1#0,0',
  }));
  assert.deepEqual(skill.passives.map(p => [p.id, p.target]), [[1, 'party'], [9, 'self']]);
  assert.deepEqual(skill.conditions.map(c => checkExtraCondition(c, { ...ctx, sphereIds: [] })), [false, true]);
  assert.deepEqual(decodeExtraSkill(row({ process_id: '2,1', process_param: '7,0,25' })).passives, []);
});

test('supported extra passive IDs use the shared leader decoders', () => {
  const samples = new Map([
    [1, '20,20,20,0,20'], [2, '2,0,10,10,10,0,10'], [4, '100,0,0,0,0,0'], [5, '1,100'],
    [8, '10'], [9, '300'], [10, '20'], [14, '20,20'],
    [19, '15,15,0,0,0'], [20, '1,8,5,8,6,8,0,0'], [24, '20,25,25'], [25, '200,300,100'], [29, '20'],
    [31, '15,0,0,0,0,0'], [32, '20'], [33, '800,1000,10'], [34, '0.5'], [41, '3,100,100,100,100,100'],
    [47, '100,200,50'], [48, '10'], [50, '1,2,3,4,5,6,0.75,0'], [53, '0,0,100,100,0,0,0,0,0,0'],
    [62, '5,6,0,0,0,0,5'], [64, '100,200,300'],
  ]);
  for (const [id, params] of samples) {
    const [passive] = decodeExtraSkill(row({ process_id: `${id},1`, process_param: params })).passives;
    assert.ok(passive);
    assert.deepEqual(passive.effect, parseLeaderSkill(String(id), params)!.passives![0]);
  }
});

test('type-3 party bonuses use the first holder of that unit type, while self bonuses stay personal', () => {
  const skill = row({ skill_type: 3, process_id: '1,1@1,2', process_param: '10@25', term_param: '1#0,0@1#0,0' });
  const member = { ...ctx, unitType: 2, skills: [skill] };
  const grants = resolveExtraPassives([member, member, { ...member, unitType: 3 }]);
  for (const list of grants) assert.deepEqual(list.map(p => p.atk).sort((a, b) => a - b), [10, 25, 25]);
  const unmet = { ...skill, term_param: '1#0,0@1#1,999' };
  assert.deepEqual(resolveExtraPassives([{ ...member, skills: [unmet] }, member])[1]!.map(p => p.atk), [10]);
});

test('turn-start extra effects resume after an overlapping one-turn battle item', () => {
  const skill = row({ skill_type: 2, process_id: '9,1@33,1', term_param: '1#0,0@1#0,0', process_param: '300@100,100,0' });
  const [grants] = resolveExtraPassives([{ ...ctx, unitType: 1, skills: [skill] }]);
  const hero: Fighter = {
    key: 'p0', side: 'player', unitId: 1, name: 'hero', element: 1, maxHp: 1000, hp: 100, atk: 100, def: 100, rec: 0,
    hits: [{ frame: 0, pct: 100 }], dropChecks: 0, bc: 0, buffs: { atk: 0, def: 0, rec: 0, turns: 0 }, extraPassives: grants,
  };
  const foe: Fighter = { ...hero, side: 'enemy', key: 'e0', minAct: 0, maxAct: 0, extraPassives: undefined };
  const battle = new Battle([hero], [[foe]], 5);
  battle.endPlayerPhase();
  assert.deepEqual([hero.hp, hero.bc], [200, 3]);
  battle.useItem(1, { id: 1, name: 'regen', cost: 1, procs: [{ id: 3, params: [20, 20, 0, 1] },
    { id: 19, params: [100, 1] }], hits: hero.hits, targetAll: false, element: 0 }, hero.key);
  battle.endPlayerPhase();
  assert.deepEqual([hero.hp, hero.bc], [220, 4]);
  battle.endPlayerPhase();
  assert.deepEqual([hero.hp, hero.bc], [320, 7]);
});

test('buildParty applies innate and learned skills with owner equipment, helper category and recipient element', async () => {
  const tables = new Map([
    ['F_UNIT_MST', [
      encode({ id: 101, element: 1, extra_skill_id: 9000, extra_passive_skill_id: 10, category: 100 }, 'UnitMst'),
      encode({ id: 102, element: 2, category: 200 }, 'UnitMst'),
    ]],
    ['F_EXTRA_PASSIVE_SKILL_MST', [
      row({ process_id: '1,1@2,2', process_param: '20,0,0,0,20@2,0,0,25,0,0,0', term_param: '1#1,20%5,5@1#2,100:200%5,5' }),
      row({ id: 11, skill_type: 2, process_id: '9,1', process_param: '300' }),
      row({ id: 12, skill_type: 2, process_param: '999' }),
    ].map(r => encode({ ...r }, 'ExtraPassiveSkillMst'))],
    ['F_ITEM_MST', [encode({ id: 20, sphere_type: 5 }, 'ItemMst')]],
    ['F_SKILL_MST', []], ['F_SKILL_LEVEL_MST', []], ['F_LEADER_SKILL_MST', []],
  ]);
  setTableSource(async url => {
    if (url.endsWith('index.json')) return Object.fromEntries([...tables.keys()].map(k => [k, { file: k }]));
    const rows = tables.get(url.split('/').pop()!);
    assert.ok(rows);
    return { rows };
  });
  const holder = {
    user_unit_id: 1, unit_id: 101, unit_lvl: 120, exp: 0, unit_type_id: 1, is_new: '0',
    base_hp: 1000, add_hp: 0, ext_hp: 0, base_atk: 100, add_atk: 0, ext_atk: 0,
    base_def: 100, add_def: 0, ext_def: 0, base_rec: 100, add_rec: 0, ext_rec: 0,
    bb_id: '', bb_lvl: 1, sbb_id: '', sbb_lvl: 10, leader_skill_id: 0,
    extra_passive_skill_id2: 11, add_extra_passive_skill_id: 12, equipitem_id2: 20,
  };
  const friend = { ...holder, user_unit_id: 2, unit_id: 102, equipitem_id2: 0, extra_passive_skill_id2: 0 };
  const party = await buildParty([holder], friend);
  const battle = new Battle(party, [], 1, parseLeaderSkill('1', '10,0,0,0,10'));
  const [source, helper] = battle.party;
  assert.equal(battle.totalAtk(source!), 130);
  assert.equal(source!.maxHp, 1300);
  assert.equal(battle.totalDef(source!), 100);
  assert.equal(source!.effects?.bcTurn?.value, 300);
  assert.equal(helper!.key, 'p5');
  assert.equal(battle.totalAtk(helper!), 110);
  assert.equal(battle.totalDef(helper!), 125);
  assert.equal(helper!.effects?.bcTurn, undefined);
  new Battle(party, [], 2);
  assert.equal(source!.maxHp, 1300);

  const locked = new Battle(await buildParty([{ ...holder, sbb_lvl: 9 }], friend), []);
  assert.equal(locked.totalAtk(locked.party[0]!), 100);
  assert.equal(locked.totalDef(locked.party[1]!), 100);
  assert.equal(locked.party[0]!.effects?.bcTurn?.value, 300);
  const replacement = new Battle(await buildParty([{ ...holder, extra_passive_skill_id: 12 }]), []);
  assert.equal(replacement.totalAtk(replacement.party[0]!), 1099);
  const noGear = new Battle(await buildParty([{ ...holder, equipitem_id2: 0 }], { ...friend, equipitem_id2: 20 }), []);
  assert.equal(noGear.totalAtk(noGear.party[0]!), 100);
  assert.equal(noGear.totalDef(noGear.party[1]!), 100);
});
