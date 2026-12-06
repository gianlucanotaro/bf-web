// Leader-skill passives other than 1 and 2 (the plain stat boosts): each id decodes its params into permanent battle
// effects, using the same effect keys as the proc registry (procs/types.ts) so the engine handles them identically.
// Param layouts follow BFMT's passive-effect-mapping (BluuArc/bfmt-utilities, src/buffs/parsers) cross-checked
// with the English leader-skill descriptions in the client's sgtext (work/re/LEADER_SKILLS.md).
// Not implemented (no engine support or no verified rule): HP- or damage-conditional passives (11, 46, 78, 80),
// "damage to one" (43), HC efficacy (10), chance mitigation (14), resist bundles (53, 73), item / Zel / Karma drops,
// the first-turns buffs (21, 96, 112), BB-gauge-conditional stats (30) and the other ids in the coverage list.
import type { LeaderPassive } from './engine.ts';

type Decoder = (p: number[]) => Omit<LeaderPassive, 'elements' | 'atk' | 'def' | 'rec' | 'crit' | 'hp'> | undefined;
const eff = (key: string, value: number, detail?: { high?: number; chance?: number }) => ({ key: key as never, value, ...detail });
const elementsOf = (p: number[]) => p.slice(0, 6).filter(e => e >= 1 && e <= 6);

export const LEADER_PASSIVES = new Map<number, Decoder>([
  [4, p => ({ effects: [1, 2, 3, 4, 5, 6].map(i => eff(`resist${i}`, p[i - 1] ?? 0)).filter(e => e.value) })],
  [5, p => (p[0]! >= 1 && p[0]! <= 6 ? { effects: [eff(`mitigate${p[0]}`, p[1] ?? 0)] } : undefined)],
  [9, p => ({ effects: [eff('bcTurn', p[0] ?? 0)] })],
  [19, p => ({ effects: [eff('bcDrop', p[0] ?? 0), eff('hcDrop', p[1] ?? 0)] })],
  [20, p => ({ effects: Array.from({ length: Math.floor(p.length / 2) }, (_, i) => eff(`inflict${p[2 * i]}`, p[2 * i + 1] ?? 0)).filter(e => e.value) })],
  [24, p => ({ effects: [eff('healHit', p[0] ?? 0, { high: p[1] ?? 0, chance: p[2] ?? 0 })] })],
  [25, p => ({ effects: [eff('bcHit', p[0] ?? 0, { high: p[1] ?? 0, chance: p[2] ?? 0 })] })],
  [29, p => ({ effects: [eff('pierce', p[0] ?? 0)] })],
  [31, p => ({ effects: [eff('sparkDamage', p[0] ?? 0)] })],
  [32, p => ({ effects: [eff('bcEfficacy', p[0] ?? 0)] })],
  [33, p => ({ hot: { lo: p[0] ?? 0, hi: p[1] ?? 0, recPct: p[2] ?? 0, turns: Infinity } })],
  [34, p => ({ effects: [eff('critDamage', (p[0] ?? 0) * 100)] })],
  [41, p => ({ minElements: p[0] ?? 0, stats: { atk: p[1] ?? 0, def: p[2] ?? 0, rec: p[3] ?? 0, crit: p[4] ?? 0, hp: p[5] ?? 0 } })],
  [47, p => ({ effects: [eff('bcSpark', p[0] ?? 0, { high: p[1] ?? 0, chance: p[2] ?? 0 })] })],
  [48, p => ({ bcCostPct: p[0] ?? 0 })],
  [50, p => ({ effects: elementsOf(p).map(e => eff(`weakBonus${e}`, (p[6] ?? 0) * 100)) })],
  [62, p => ({ effects: elementsOf(p).map(e => eff(`mitigate${e}`, p[6] ?? 0)) })],
  [64, p => ({ effects: [eff('bbAtk', p[0] ?? 0), eff('sbbAtk', p[1] ?? 0), eff('ubbAtk', p[2] ?? 0)].filter(e => e.value) })],
]);
