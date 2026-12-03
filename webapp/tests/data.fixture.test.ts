// Decodes real built tables (public/data, from scripts/build_webdata.py) with the generated schemas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { decodeAll } from '../src/data/schema.ts';

const load = (f: string) => JSON.parse(readFileSync(new URL(`../public/data/${f}`, import.meta.url), 'utf8')).rows;
const missingData = (...files: string[]) => {
  const missing = ['index.json', ...files].map((file) => `public/data/${file}`)
    .filter((path) => !existsSync(new URL(`../${path}`, import.meta.url)));
  return missing.length > 0 && `Missing built tables: ${missing.join(', ')} (run scripts/build_webdata.py)`;
};

test('unit table decodes with readable names', { skip: missingData('f_unit_mst.json') }, () => {
  const units = decodeAll<{ id: number; unit_name: string; rarity: number; _raw?: object }>(load('f_unit_mst.json'), 'UnitMst');
  assert.ok(units.length > 2000);
  const vargas = units.find((u) => u.id === 10011);
  assert.ok(vargas, 'unit 10011 exists');
  assert.equal(typeof vargas.unit_name, 'string');
  assert.equal(typeof vargas.rarity, 'number');
  const unmapped = units.filter((u) => u._raw).length;
  console.log(`units=${units.length} vargas=${vargas.unit_name} r${vargas.rarity} rows-with-unmapped-keys=${unmapped}`);
});

test('mission and skill tables decode', { skip: missingData('f_mission_mst.json', 'f_skill_mst.json') }, () => {
  const missions = decodeAll<{ id: number; dungeon_id: number }>(load('f_mission_mst.json'), 'MissionMst');
  assert.ok(missions.every((m) => typeof m.id === 'number'));
  const skills = decodeAll<{ id: number; skill_name: string }>(load('f_skill_mst.json'), 'SkillMst');
  assert.ok(skills.filter((s) => s.skill_name).length > 1000);
});
