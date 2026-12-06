// node --experimental-strip-types scripts/proc_coverage.mjs
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { decodeAll } from '../webapp/src/data/schema.ts';
import { PROC_REGISTRY } from '../webapp/src/battle/procs/index.ts';

const root = new URL('../', import.meta.url);
const file = path => fileURLToPath(new URL(path, root));
const json = path => JSON.parse(readFileSync(file(path), 'utf8'));
const names = json('work/mst-name-map.json').resolved;
function table(name, schema) {
  return decodeAll(json(`work/mst-dec/${names[name]}.json`).rows, schema);
}
const text = new Map();
function addText(csv) {
  for (const line of csv.split(/\r?\n/)) {
    const [key, en] = line.split('^', 2);
    if (key.startsWith('MST_') && en) text.set(key, en.replaceAll('\\n', ' '));
  }
}
for (const name of ['text.csv', 'text_local.csv']) {
  const path = file('webapp/public/apk/' + name);
  if (existsSync(path)) addText(readFileSync(path, 'utf8'));
}
// Same bundle format as server/scripts/gen_captured_missions.py::sgtext.
const dir = file('work/assets/content/sgtext');
if (existsSync(dir)) for (const bundle of ['SkillDescription', 'leaderSkillDescription', 'extraPassiveSkill_DESC']) {
  const archives = readdirSync(dir).filter(n => n.startsWith('sgtext_' + bundle + '_') && n.endsWith('.zip'));
  const version = n => Number(n.match(/_(\d+)\.zip$/)[1]);
  const newest = archives.sort((a, b) => version(b) - version(a))[0];
  if (newest) {
    const encoded = execFileSync('unzip', ['-p', dir + '/' + newest, '*.csv'], { maxBuffer: 100_000_000 });
    addText(Buffer.from(encoded.toString(), 'base64').toString('utf8'));
  }
}
const units = table('F_UNIT_MST', 'UnitMst');
const levels = new Map(table('F_SKILL_LEVEL_MST', 'SkillLevelMst').map(row => [row.skill_id, row.level_info]));
const active = table('F_SKILL_MST', 'SkillMst');
const leader = table('F_LEADER_SKILL_MST', 'LeaderSkillMst');
const extra = table('F_EXTRA_PASSIVE_SKILL_MST', 'ExtraPassiveSkillMst');
const kinds = [
  ['BB', 'skill_id', active], ['SBB', 'extra_skill_id', active], ['UBB', 'ultimate_skill_id', active],
  ['Leader', 'leader_skill_id', leader], ['Extra', 'extra_passive_skill_id', extra],
];
function description(skill, kind, id) {
  const prefix = { Leader: 'LEADERSKILLS', Extra: 'EXTRAPASSIVESKILL' }[kind] ?? 'SKILLS';
  const raw = skill.description?.trim() ?? '';
  const localized = text.get(raw) || text.get(`MST_${prefix}_${id}_DESCRIPTION`);
  if (localized && localized !== 'None') return localized;
  return raw && !raw.startsWith('MST_') && raw !== 'None' ? raw : undefined;
}
const activeRows = new Map(), passiveRows = new Map();
for (const [kind, ref, rows] of kinds) {
  const owners = new Map();
  for (const unit of units) {
    if (!unit[ref]) continue;
    if (!owners.has(unit[ref])) owners.set(unit[ref], []);
    owners.get(unit[ref]).push(unit.id);
  }
  for (const skill of rows) {
    const id = skill.id ?? skill.leader_skill_id;
    const unitIds = owners.get(id) ?? [];
    const groups = (levels.get(id)?.split('|')[0]?.split(':')[2] ?? '').split('@');
    const ranking = rows === active ? activeRows : passiveRows;
    const ids = String(skill.process_id).split('@');
    ids.forEach((token, i) => {
      if (!token.trim()) return;
      // Extra passives encode "passive ID,scope". They do not share the burst opcode space.
      const proc = Number(token.split(',')[0]);
      let entry = ranking.get(proc);
      if (!entry) {
        entry = { proc, allSkills: new Set(), units: new Set(), counts: {}, samples: new Map() };
        ranking.set(proc, entry);
      }
      entry.allSkills.add((rows === active ? 'active' : kind) + id);
      const counts = entry.counts[kind] ??= { skills: new Set(), units: new Set() };
      if (!unitIds.length && rows === active) return;
      counts.skills.add(id);
      for (const owner of unitIds) { counts.units.add(owner); entry.units.add(owner); }
      const desc = description(skill, kind, id);
      const params = rows === active ? groups[i] : skill.process_param.split('@')[i];
      const label = `${kind} ${id} · ${desc || 'params (' + (params ?? 'unavailable') + ')'}`;
      const score = (desc ? 0 : 10000) + (unitIds.length ? 0 : 5000) + (/^[\x20-\x7E]+$/.test(desc ?? '') ? 0 : 500) + ids.length * 10;
      if (!entry.samples.has(label)) entry.samples.set(label, score);
    });
  }
}
// Include examples for skills with no unit reference at any tier (bosses, items, test rows).
for (const skill of active) {
  String(skill.process_id).split('@').forEach((token, i) => {
    const entry = activeRows.get(Number(token));
    if (!token || !entry || entry.units.size) return;
    const params = levels.get(skill.id)?.split('|')[0]?.split(':')[2]?.split('@')[i];
    const desc = description(skill, 'BB', skill.id);
    entry.samples.set(`Skill ${skill.id} · ${desc || 'params (' + (params ?? 'unavailable') + ')'}`, desc ? 0 : 10000);
  });
}
const deferred = {
  13: 'Random attack. Per-strike retargeting and distribution across repeated frames unresolved.',
  26: 'Extra normal hits. Repeat timing, damage distribution and extra drop checks unresolved.',
  43: 'OD fill. UBB activation history modifies the fill in procCommand at 0x110bc28. The engine has no OD lifecycle.',
  44: 'End-of-turn attack. calcSlipDamage is identifiable, but the caster slot and element flag passed from buff 71 have not been verified against the skill rows.',
  56: 'KO resistance. Consumption and interaction with revival on a lethal multi-hit attack unresolved.',
  62: 'Elemental barrier. Barrier DEF, absorption and overflow ordering unresolved.',
  84: 'OD fill rate. Requires the party OD gauge and its fill sources.',
  10007: 'Triggered evasion. Evasion roll timing and attack exclusions unresolved.',
};
function ordered(rows) {
  return [...rows.values()].sort((a, b) => b.units.size - a.units.size || b.allSkills.size - a.allSkills.size || a.proc - b.proc);
}
const top = ordered(activeRows).slice(0, 40);
const missing = top.filter(e => !PROC_REGISTRY.has(e.proc));
const lines = ['# Proc coverage', '',
  `The registry contains ${PROC_REGISTRY.size} active IDs. It handles ${top.length - missing.length} of the 40 most widely equipped IDs. Deferred in that group: ${missing.map(e => e.proc).join(', ')}. ID 6 covers its BC/HC-only variant. A nonzero item bonus disables the burst until quest item rolls are modeled. IDs 23 and 88 support spark damage with zero secondary fields. Nonzero secondary fields are unverified.`, '',
  'Generated with `node --experimental-strip-types scripts/proc_coverage.mjs`. Ranked by distinct referencing unit IDs across tiers, then distinct skill definitions. Different evolutions count separately. Each category gives distinct skills / units. BB, SBB and UBB are assigned by the three UnitMst references. All skills includes unassigned definitions. Leader and extra counts include unequipped definitions. Repeated proc slots count once.', '',
  'Samples use English sgtext or APK text keys, literal descriptions, or the first level’s parameter group. Descriptions cover the entire skill. Registry support means a burst opcode handler exists in the quest engine. Leader passives use their own decoder. Extra skill conditions and UBB activation are outside the burst dispatcher.', ''];
for (const [title, rows, categories] of [['Burst procs', activeRows, ['BB', 'SBB', 'UBB']], ['Passive IDs', passiveRows, ['Leader', 'Extra']]]) {
  lines.push('## ' + title, '', '| ID | Units | All skills | ' + categories.join(' | ') + ' | Support / reason | Sample |',
    '|' + Array(5 + categories.length).fill('---').join('|') + '|');
  for (const e of ordered(rows)) {
    const counts = categories.map(k => `${e.counts[k]?.skills.size ?? 0} / ${e.counts[k]?.units.size ?? 0}`);
    const why = rows === activeRows ? (e.proc === 6 ? 'BC/HC drop boost (item bonus unsupported)' : PROC_REGISTRY.get(e.proc)?.name) ?? deferred[e.proc] ?? 'Outside selected usage range. No verified handler.' :
      ([1, 2].includes(e.proc) ? 'Leader supported. Extra conditions unevaluated.' : 'Passive opcode. No leader/extra handler.');
    const sample = [...e.samples].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0], 'en'))[0]?.[0] ?? '';
    lines.push('| ' + [e.proc, e.units.size, e.allSkills.size, ...counts, why, sample.replaceAll('|', '\\|')].join(' | ') + ' |');
  }
  lines.push('');
}
const report = lines.join('\n');
writeFileSync(file('work/re/PROC_COVERAGE.md'), report);
process.stdout.write(report);
