// Monster AI selector (BattleUnit::setAiTargetList / checkAiActionTerm). Port of the server repo's
// scripts/ai_model.py, which was built from the disassembled client; the grammar and its evidence are in
// packet-generator/assets/archive/ai.kdl. Rows are tried in wire order: the first whose conditions all pass AND
// whose percent roll succeeds is executed; none passing means a plain attack. webapp/public/ai.json comes from
// scripts/gen_ai_table.py (compact rows: p priority, c percent, t act_target, s search term, sc self conditions,
// pc party conditions, a [type, flag_changes, counts_as_action]).
import { elementMult } from './engine.ts';
import type { AIMst } from '../api/generated.ts';

export interface AiRow {
  p: number; c: number; t: number; s: string;
  sc: [string, number | string][];
  pc: [string, number | null, string | null][];
  a: [string, number[], number];
}
export type AiTable = Record<string, AiRow[]>;

/** Decode the condition and action lists sent in a battle's AIMst envelope. */
export function decodeAiRows(rows: readonly AIMst[]): AiTable {
  const table: AiTable = {};
  for (const row of rows) {
    const [party = '', self = ''] = row.conditions.split('#');
    const pc: AiRow['pc'] = [];
    for (const entry of party.split('@').filter(Boolean)) {
      const [target, param, type] = entry.split(':');
      if (type && type !== 'non') pc.push([type, Number(target), param ?? null]);
    }
    const sc: AiRow['sc'] = [];
    for (const entry of self.split('@').filter(Boolean)) {
      const split = entry.indexOf(':');
      if (split >= 0) sc.push([entry.slice(0, split), entry.slice(split + 1)]);
    }
    const [type = '', flags = '', counts = '1'] = row.action.split('@');
    (table[row.ai_id] ??= []).push({
      p: row.priority, c: row.percent, t: row.act_target, s: row.search_term, pc, sc,
      a: [type, flags.split(',').filter(Boolean).map(Number), Number(counts)],
    });
  }
  for (const records of Object.values(table)) records.sort((a, b) => a.p - b.p);
  return table;
}

const MAX_ACTIONS_PER_TURN = 64; // a free row that never stops would hang the client
const LAST_ACTION_TERMS = ['bb_use', 'sbb_use', 'ubb_use', 'skill_use'];

export interface AiDecision {
  type: 'attack' | 'skill' | 'wait' | 'turn_end' | 'guard' | 'script';
  /** 1-based skill slot named by the row's `skill` condition (undefined: pick one). */
  skill?: number;
  /** act_target: 1 own side, 2 opposing side, 3 the unit a party condition matched, 4 opposing minus that unit. */
  pool: number;
  term: string;
}

export interface AiEnv {
  hpPct: number;
  /** Last-action terms (bb_use, ubb_use, ...) some player unit satisfies this turn. */
  opposing: ReadonlySet<string>;
  /** A skill slot is usable (MonsterUnit::isSkillFree). */
  skillFree?(slot: number): boolean;
  targetAvailable?(row: AiRow): boolean;
  random(): number;
}

export class MonsterAi {
  private readonly flags: number[] = Array(50).fill(0);
  private readonly total = new Map<number, number>();
  private thisTurn = new Map<number, number>();
  private readonly lastTurn = new Map<number, number>();
  private selectedSkill: number | undefined;
  private actions = 0;

  private readonly rows: readonly AiRow[];

  constructor(rows: readonly AiRow[]) { this.rows = rows; }

  private term(type: string, n: number, row: AiRow, turn: number, env: AiEnv): boolean {
    const key = row.p;
    switch (type) {
      case 'non': return true;
      case 'skill': this.selectedSkill = n; return env.skillFree ? env.skillFree(n) : true;
      case 'act': return turn === n;
      case 'actbetween': return n !== 0 && turn % n === 0;
      case 'hp_pr_under': return env.hpPct < n;
      case 'hp_pr_over': return env.hpPct >= n;
      case 'limited_act': return (this.total.get(key) ?? 0) < n;
      case 'turn_limited_act': return (this.thisTurn.get(key) ?? 0) < n;
      case 'flg_on': return this.flags[n - 1] !== 0;
      case 'flg_off': return this.flags[n - 1] === 0;
      // Not modelled: unknown terms never pass, so the row is skipped instead of firing wrongly.
      default: return false;
    }
  }

  private turnAct(param: string | number, row: AiRow, turn: number, env: AiEnv): boolean {
    // "a,b": at least a, at most b turns since this row last fired; 50% inside the window, certain at b.
    if (this.actions > 1) return false;
    const [a = 0, b = 0] = String(param).split(',').map(Number);
    const elapsed = turn - (this.lastTurn.get(row.p) ?? 0);
    if (elapsed < a || elapsed > b) return false;
    return elapsed === b || env.random() < 0.5;
  }

  private passes(row: AiRow, turn: number, env: AiEnv): boolean {
    this.selectedSkill = undefined;
    let ok = row.pc.every(([type, target]) => target === 5 && LAST_ACTION_TERMS.includes(type) && env.opposing.has(type));
    // Every self term is evaluated (AND); a failed term does not stop the `skill` selection side effect.
    for (const [type, param] of row.sc) {
      ok = (type === 'turn_act' ? this.turnAct(param, row, turn, env) : this.term(type, Number(param), row, turn, env)) && ok;
    }
    return ok;
  }

  private applyFlags(pairs: readonly number[], deferred: [number, number][]) {
    for (let i = 0; i < pairs.length - 1; i += 2) {
      const flag = pairs[i]!, op = pairs[i + 1]!;
      if (flag < 0) continue;
      const value = op === 1 ? 1 : 0;
      if (flag === 0) this.flags.fill(value); else this.flags[flag - 1] = value;
      if (op === 2 || op === 3) deferred.push([flag, op === 3 ? 1 : 0]);
    }
  }

  /** One enemy turn: the decisions to carry out, in order. `budget` is the planned number of actions. */
  turn(turn: number, budget: number, env: AiEnv): AiDecision[] {
    return Array.from(this.decisions(turn, budget, env));
  }

  /** Arena can resolve an action before choosing again when a row leaves the budget intact. */
  *decisions(turn: number, budget: number, env: AiEnv): Generator<AiDecision> {
    this.thisTurn = new Map();
    this.actions = 0;
    let guard = 0;
    while (this.actions < budget && guard++ < MAX_ACTIONS_PER_TURN) {
      const chosen = this.rows.find(row => this.passes(row, turn, env)
        && (env.targetAvailable?.(row) ?? true) && env.random() * 100 < row.c);
      if (!chosen) {
        this.actions++;
        yield { type: 'attack', pool: 2, term: 'random' };
        continue;
      }
      const [type, flagChanges, counts] = chosen.a;
      const deferred: [number, number][] = [];
      this.applyFlags(flagChanges, deferred);
      this.total.set(chosen.p, (this.total.get(chosen.p) ?? 0) + 1);
      this.thisTurn.set(chosen.p, (this.thisTurn.get(chosen.p) ?? 0) + 1);
      this.lastTurn.set(chosen.p, turn);
      for (const [flag, value] of deferred) this.flags[flag - 1] = value;
      if (counts) this.actions++;
      if (type === 'turn_end') this.actions = budget;
      yield { type: type as AiDecision['type'], skill: type === 'skill' ? this.selectedSkill : undefined, pool: chosen.t, term: chosen.s };
    }
  }
}

interface Candidate { hp: number; maxHp: number; atk: number; def: number; element: number; bc: number; cost: number; ailed: boolean; marked?: boolean }

/** search_term: choose one target from the pool (BattleUnit::searchAiTarget). Returns an index or -1. */
export function searchTarget(term: string, pool: readonly Candidate[], actorElement: number, random: () => number,
  fallback = true): number {
  if (!pool.length) return -1;
  const all = pool.map((_, i) => i);
  const pick = (ids: number[]) => ids[Math.floor(random() * ids.length)]!;
  const best = (key: (c: Candidate) => number, max: boolean) => {
    const v = pool.map(key);
    const extreme = max ? Math.max(...v) : Math.min(...v);
    return pick(all.filter(i => v[i] === extreme));
  };
  const pct = (c: Candidate) => (c.maxHp ? (c.hp / c.maxHp) * 100 : 0);
  const filtered = (ok: (c: Candidate) => boolean) => {
    const ids = all.filter(i => ok(pool[i]!));
    return ids.length ? pick(ids) : fallback ? pick(all) : -1;
  };
  switch (term) {
    case 'hp_min': return best(c => c.hp, false);
    case 'hp_max': return best(c => c.hp, true);
    case 'atk_max': return best(c => c.atk, true);
    case 'atk_min': return best(c => c.atk, false);
    case 'def_max': return best(c => c.def, true);
    case 'def_min': return best(c => c.def, false);
    case 'weakness': return filtered(c => elementMult(actorElement, c.element) > 1);
    case 'bb_50pr_over': return filtered(c => c.cost > 0 && c.bc / c.cost >= 0.5);
    case 'bb_100pr': return filtered(c => c.cost > 0 && c.bc >= c.cost);
    case 'bad_status': return filtered(c => c.ailed);
    case 'target_mark': return filtered(c => !!c.marked);
    case 'target_mark_off': return filtered(c => !c.marked);
    case 'hp_25pr_under': return filtered(c => pct(c) < 25);
    case 'hp_50pr_under': return filtered(c => pct(c) < 50);
    case 'hp_75pr_under': return filtered(c => pct(c) < 75);
    case 'hp_50pr_over': return filtered(c => pct(c) >= 50);
    case 'hp_75pr_over': return filtered(c => pct(c) >= 75);
    default: return pick(all); // random, non
  }
}
