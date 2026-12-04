// Pure view-model for the unit detail screen (work/re/UNIT_DETAIL_SPEC.md). No DOM, no fetch.
import type { UnitExpPatternMst, UserUnitInfo } from '../../api/generated.ts';

export interface UnitMstRow {
  id: number; unit_name: string; rarity: number; element?: number; max_lv?: number; cost?: number;
  leader_skill_id?: number; skill_id?: number; extra_skill_id?: number; ultimate_skill_id?: number;
  extra_passive_skill_id?: number; exp_pattern_id?: number;
}
export interface SkillRow { id: number; skill_name: string; description: string }
export interface LeaderSkillRow { leader_skill_id: number; name: string; description: string }
export interface ExtraSkillRow { id: number; skill_name: string; description: string }
export interface EvoRow { unit_id: number; evo_unit_id: number }

export interface ExpProgress { next: number; ratio: number; max: boolean }

/**
 * UnitExpPatternMst.need_exp is the cost of the step *into* `lv` (server UnitMix.cpp
 * unitMix_expForLevel). Remaining = cumulative(lv+1) - total_exp.
 */
export function expProgress(pattern: readonly UnitExpPatternMst[], patternId: number, lv: number, maxLv: number, totalExp: number): ExpProgress {
  if (lv >= maxLv) return { next: 0, ratio: 1, max: true };
  let floor = 0;
  let step = 0;
  for (const e of pattern) {
    if (e.id !== patternId || e.lv <= 1) continue;
    if (e.lv <= lv) floor += e.need_exp;
    else if (e.lv === lv + 1) step = e.need_exp;
  }
  if (step <= 0) return { next: 0, ratio: 0, max: false };
  const into = Math.min(step, Math.max(0, totalExp - floor));
  return { next: step - into, ratio: into / step, max: false };
}

/** Every unit in the evolution chain, base first (UnitEvoMst unit_id -> evo_unit_id). */
export function evolutionPath(evo: readonly EvoRow[], unitId: number): number[] {
  const up = new Map<number, number>();
  const down = new Map<number, number>();
  for (const r of evo) {
    if (!r.evo_unit_id) continue;
    up.set(r.unit_id, r.evo_unit_id);
    down.set(r.evo_unit_id, r.unit_id);
  }
  let first = unitId;
  const seen = new Set([first]);
  while (down.has(first) && !seen.has(down.get(first)!)) { first = down.get(first)!; seen.add(first); }
  const path = [first];
  while (up.has(path.at(-1)!) && !path.includes(up.get(path.at(-1)!)!)) path.push(up.get(path.at(-1)!)!);
  return path;
}

export interface StatLine { base: number; ext: number }
export interface UnitStats { hp: StatLine; atk: StatLine; def: StatLine; rec: StatLine }

/** UnitStatusInfo::getMaxHp/getAtk/... (base+add) with ext shown separately (setStatusBitmapLabelExt). */
export function unitStats(u: Pick<UserUnitInfo, `${'base' | 'add' | 'ext'}_${'hp' | 'atk' | 'def' | 'rec'}`>): UnitStats {
  const line = (k: 'hp' | 'atk' | 'def' | 'rec'): StatLine => ({ base: (u[`base_${k}`] ?? 0) + (u[`add_${k}`] ?? 0), ext: u[`ext_${k}`] ?? 0 });
  return { hp: line('hp'), atk: line('atk'), def: line('def'), rec: line('rec') };
}

/** F_UNIT_TYPE_MST names are text keys (MST_UNITTYPES_<n>_NAME) with no shipped text table. */
const TYPE_NAMES = ['', 'Lord', 'Anima', 'Breaker', 'Guardian', 'Oracle', 'Rex'];
export const unitTypeName = (id: number) => TYPE_NAMES[id] ?? '';

/** Positive numeric id from a server string/number field (bb_id, sbb_id are strings). */
export const skillId = (v: unknown, fallback = 0): number => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

/** Skill panel pages: BB always; SBB/UBB only when the unit has them (setChangeSkillBtn). */
export type BurstKind = 'bb' | 'sbb' | 'ubb';
export function burstPages(ids: Record<BurstKind, number>): BurstKind[] {
  return (['bb', 'sbb', 'ubb'] as const).filter(k => k === 'bb' || ids[k] > 0);
}
