// ExtraPassiveSkillMst and GameUtils::isEnableExtraPassive (0x11a37c8).
// The condition belongs to the source unit, even when its effect targets the whole party.
import type { LeaderPassive } from './engine.ts';
import { decodePassive } from './passives.ts';

export interface ExtraPassiveSkillRow {
  id: number;
  skill_type: number;
  term_param: string;
  process_id: string;
  process_param: string;
}

type Match = 'all' | 'any';
type Field = 'sphereIds' | 'categories' | 'sphereTypes';
interface Clause { field: Field; match: Match; ids: number[] }
const clauseKinds: Record<string, Pick<Clause, 'field' | 'match'>> = {
  '1': { field: 'sphereIds', match: 'all' }, '3': { field: 'sphereIds', match: 'any' },
  '2': { field: 'categories', match: 'all' }, '4': { field: 'categories', match: 'any' },
  '5': { field: 'sphereTypes', match: 'all' }, '6': { field: 'sphereTypes', match: 'any' },
};
export interface ExtraCondition { requiresSbb10: boolean; match: Match; clauses: Clause[] }
interface ExtraPassive { id: number; target: 'self' | 'party'; effect: LeaderPassive }
export interface ExtraSkill { passives: ExtraPassive[]; conditions: ExtraCondition[] }

function decodeCondition(block: string, skillType: number): ExtraCondition | undefined {
  const condition: ExtraCondition = { requiresSbb10: skillType === 1, match: 'all', clauses: [] };
  if (block === '') return condition; // Explicit empty term succeeds at 0x11a38bc.
  const parts = /^([012])#([^#]+)$/.exec(block);
  if (!parts) return undefined;
  condition.match = parts[1] === '2' ? 'any' : 'all';
  for (const token of parts[2]!.split('%')) {
    const pair = /^([0-6]),(\d+(?::\d+)*)$/.exec(token);
    if (!pair) return undefined;
    if (pair[1] === '0') continue; // Padding sometimes carries the previous item ID.
    const values = pair[2]!.split(':');
    const ids = values.map(Number);
    if (ids.some((id, i) => !Number.isSafeInteger(id) || id <= 0 || String(id) !== values[i])) return undefined;
    condition.clauses.push({ ...clauseKinds[pair[1]!]!, ids });
  }
  return condition;
}

/** Number of parameters understood by the shared decoders. Surplus zero padding occurs in the MST. */
const widths = new Map<number, number>([
  [1, 5], [2, 7], [4, 6], [5, 2], [8, 1], [9, 1], [10, 1], [14, 2], [19, 2], [20, 8], [24, 3], [25, 3],
  [29, 1], [31, 1], [32, 1], [33, 3], [34, 1], [41, 6], [47, 3], [48, 1], [50, 7], [53, 4], [62, 7], [64, 3],
]);

/** Parallel result arrays contain only supported processes. Each condition selects the passive at the same index. */
export function decodeExtraSkill(row: ExtraPassiveSkillRow): ExtraSkill {
  const result: ExtraSkill = { passives: [], conditions: [] };
  if (![1, 2, 3].includes(row.skill_type)) return result;
  const terms = row.term_param?.split('@') ?? [];
  const params = row.process_param?.split('@') ?? [];
  for (const [i, token] of (row.process_id?.split('@') ?? []).entries()) {
    const pair = /^(\d+),([12])$/.exec(token);
    const group = params[i], term = terms[i];
    if (!pair || !group || term === undefined) continue;
    const id = Number(pair[1]);
    const width = widths.get(id);
    if (width === undefined) continue;
    const fields = group.split(',');
    if (!fields.every(f => /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(f))) continue;
    const values = fields.map(Number);
    if (!values.every(Number.isFinite) || values.slice(width).some(v => v !== 0)) continue;
    const effect = decodePassive(id, values);
    const condition = decodeCondition(term, row.skill_type);
    if (condition && effect) {
      result.passives.push({ id, target: pair[2] === '1' ? 'self' : 'party', effect });
      result.conditions.push(condition);
    }
  }
  return result;
}

interface ExtraContext {
  sbbLevel: number;
  sphereIds: readonly number[];
  sphereTypes: readonly number[];
  categories: readonly number[];
}

/** Roster, equipment and SBB level are fixed during a quest. This predicate has no battle-state side effects. */
export function checkExtraCondition(condition: ExtraCondition, ctx: ExtraContext): boolean {
  if (condition.requiresSbb10 && !(ctx.sbbLevel >= 10)) return false;
  const matches = (clause: Clause) => {
    const has = (id: number) => ctx[clause.field].includes(id);
    return clause.match === 'all' ? clause.ids.every(has) : clause.ids.some(has);
  };
  return condition.match === 'all' ? condition.clauses.every(matches) : condition.clauses.some(matches);
}

export interface ExtraPassiveSource extends Omit<ExtraContext, 'categories'> {
  category?: number;
  unitType: number;
  skills: readonly ExtraPassiveSkillRow[];
}

/** Resolve the native self and party lists once in deck order, including the helper. */
export function resolveExtraPassives(members: readonly ExtraPassiveSource[], activeCount = members.length): LeaderPassive[][] {
  const categories = members.slice(0, activeCount).flatMap(m => m.category === undefined ? [] : [m.category]);
  const grants = members.map((): LeaderPassive[] => []);
  const grantedTypes = new Set<number>();
  for (const [index, member] of members.entries()) {
    // BattleParty::setPartyPassiveList takes this snapshot before it visits the owner's skills.
    const priorType = grantedTypes.has(member.unitType);
    const ctx = { ...member, categories };
    for (const row of member.skills) {
      // The client records the type before testing the term or dispatching the passive ID.
      if (row.skill_type === 3 && row.process_id?.split('@').some(token => /^\d+,2$/.test(token))) {
        grantedTypes.add(member.unitType);
      }
      const { passives, conditions } = decodeExtraSkill(row);
      for (const [i, p] of passives.entries()) {
        if (p.target === 'party' && (index >= activeCount || (row.skill_type === 3 && priorType))) continue;
        if (!checkExtraCondition(conditions[i]!, ctx)) continue;
        if (p.target === 'self') grants[index]!.push(p.effect);
        else for (const list of grants) list.push(p.effect);
      }
    }
  }
  return grants;
}
