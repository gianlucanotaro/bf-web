import type { ActionMods, BattleEvent, Fighter } from '../engine.ts';

export type Stat = 'atk' | 'def' | 'rec' | 'crit';
export const stats = ['atk', 'def', 'rec', 'crit'] as const;
export type Effect = 'mitigation' | 'pierce' | 'critDamage' | 'sparkDamage' | 'selfSpark' | 'sparkVulnerability'
  | 'bcDrop' | 'hcDrop' | 'hcEfficacy' | 'chanceMitigation' | 'itemDrop' | 'bcEfficacy' | 'bcTurn' | 'bbAtk' | 'sbbAtk' | 'ubbAtk' | 'guardMitigation' | 'guardFill'
  | 'bcHit' | 'healHit' | 'drain' | 'healSpark' | 'bcSpark' | 'sparkCrit' | 'ailedDamage'
  | `resist${number}` | `inflict${number}` | `element${number}` | `weakBonus${number}` | `mitigate${number}`
  | 'critBaseResist' | 'critBuffResist' | 'elemBaseResist' | 'elemBuffResist' | 'sparkBaseResist' | 'sparkBuffResist'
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
  attack(mods: ActionMods, elements?: number[], drain?: [number, number]): void;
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
export function fill(f: Fighter, points: number, pct: number, events: BattleEvent[]) {
  if (f.ailments?.[5]) return;
  const cost = f.burst?.cost ?? 0;
  f.bc = Math.max(0, Math.min(f.burst ? cost : Infinity, f.bc + (points + Math.trunc(cost * pct)) / 100));
  events.push({ t: 'bc', target: f.key, bc: f.bc });
}
