import type { ActionMods, BattleEvent, Fighter } from '../engine.ts';

export type Stat = 'atk' | 'def' | 'rec' | 'crit';
export const stats = ['atk', 'def', 'rec', 'crit'] as const;
export type Effect = 'mitigation' | 'pierce' | 'critDamage' | 'sparkDamage' | 'selfSpark' | 'sparkVulnerability'
  | 'bcDrop' | 'hcDrop' | 'hcEfficacy' | 'chanceMitigation' | 'itemDrop' | 'bcEfficacy' | 'bcTurn' | 'bbAtk' | 'sbbAtk' | 'ubbAtk' | 'guardMitigation' | 'guardFill'
  | 'reflectDamage' | `counterAilment${number}` | 'bcHit' | 'healHit' | 'drain' | 'healSpark' | 'bcSpark' | 'sparkCrit' | 'ailedDamage'
  | `resist${number}` | `inflict${number}` | `element${number}` | `weakBonus${number}` | `mitigate${number}`
  | 'critBaseResist' | 'critBuffResist' | 'elemBaseResist' | 'elemBuffResist' | 'sparkBaseResist' | 'sparkBuffResist'
  | 'critVulnerability' | 'elemVulnerability' | 'slipMitigation'
  | 'reraise' | 'reraiseChance' | 'bcGain' | 'bbAtkDown' | 'sbbAtkDown' | 'ubbAtkDown' | 'targetMark'
  | 'bcBaseDropResist' | 'bcBonusDropResist' | 'hcBaseDropResist' | 'hcBonusDropResist'
  | `self${Stat}` | `attackDown${Stat}` | `down${Stat}` | `convert${Stat}`;
export interface TimedEffect { value: number; turns: number; high?: number; chance?: number; sourceStat?: number; percentFill?: number; debuffTurns?: number }
export function value(f: Fighter, key: Effect) { return f.effects?.[key]?.value ?? 0; }
export function setEffect(f: Fighter, key: Effect, amount: number, turns: number, detail?: Omit<TimedEffect, 'value' | 'turns'>) {
  if (turns < 1) return; // BattleUnitBuffList::setMain 0x1145308
  (f.effects ??= {})[key] = { value: amount, turns, ...detail };
}
export interface ProcContext {
  actor: Fighter;
  params: number[];
  targets(side: 'ally' | 'enemy', dead?: boolean): Fighter[];
  attack(mods: ActionMods, elements?: number[], drain?: [number, number], overrideDamage?: (target: Fighter) => number | undefined): void;
  randomAttack(mods: ActionMods, strikes: number, delay: number, interval: number): void;
  specialAttack(damage: (target: Fighter) => number, options?: { frame?: number; delay?: number; instantKill?: boolean; barrier?: boolean }): void;
  dispel(target: Fighter): void;
  repeatCount: number;
  announce(): void;
  allies(): Fighter[];
  totalRec(f: Fighter): number;
  buffTurns(f: Fighter): Required<NonNullable<Fighter['buffTurns']>>;
  events: BattleEvent[];
  random(lo: number, hi: number): number;
  chance(pct: number): boolean;
}
export interface Parameter { name: string; default: number | 'previous' }
export interface Proc { name: string; paramSpec: Parameter[]; apply(ctx: ProcContext): void; unsupported?: (params: number[]) => string | undefined }
export type Entry = readonly [number, Proc];
// The spec length is the positional arity. Defaults also serve legacy short rows.
export function proc(id: number, name: string, fields: string, run: (ctx: ProcContext, ...p: number[]) => void, unsupported?: Proc['unsupported']): Entry {
  const paramSpec: Parameter[] = fields.split(' ').map(field => {
    const [name, fallback] = field.split('=');
    return { name: name!, default: fallback === 'previous' ? fallback : Number(fallback ?? 0) };
  });
  return [id, { name, paramSpec, unsupported, apply(ctx) {
    const values: number[] = [];
    for (const spec of paramSpec) values.push(ctx.params[values.length] ?? (spec.default === 'previous' ? values.at(-1)! : spec.default));
    run(ctx, ...values);
  } }];
}

export function heal(f: Fighter, amount: number, events: BattleEvent[]) {
  f.hp = Math.min(f.maxHp, f.hp + amount);
  events.push({ t: 'heal', target: f.key, amount });
}
/** BB and SBB charge in sequence. Each skill cost is the size of its own segment. */
export function gaugeCapacity(f: Fighter): number | undefined {
  return f.sbb ? (f.burst?.cost ?? 0) + f.sbb.cost : f.burst?.cost;
}

export function fill(f: Fighter, points: number, pct: number, events: BattleEvent[]) {
  if (f.ailments?.[5]) return;
  const capacity = gaugeCapacity(f);
  const amount = points + Math.trunc((capacity ?? 0) * pct);
  const gain = value(f, 'bcGain');
  const adjusted = amount > 0 && gain ? Math.trunc(amount * Math.max(0, 1 + gain / 100)) : amount;
  f.bc = Math.max(0, Math.min(capacity ?? Infinity, f.bc + adjusted / 100));
  events.push({ t: 'bc', target: f.key, bc: f.bc });
}

export function boostMaxHp(f: Fighter, flat: number, pct: number) {
  const old = f.maxHpBoost ?? { flat: 0, pct: 0 };
  f.baseMaxHp ??= f.maxHp;
  const next = { flat: Math.max(old.flat, flat), pct: Math.max(old.pct, pct) };
  f.maxHp += next.flat - old.flat + Math.floor(f.baseMaxHp * next.pct / 100) - Math.floor(f.baseMaxHp * old.pct / 100);
  f.maxHpBoost = next;
}
