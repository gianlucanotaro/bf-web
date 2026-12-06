import { fill, heal, proc } from './types.ts';

export const healing = [
  proc(2, 'Heal', 'low high=previous casterRecPct recPct', (c, lo, hi, rec, bonus) => {
    c.announce();
    for (const f of c.allies()) heal(f, c.random(lo, hi) + Math.floor(c.totalRec(c.actor) * (1 + rec / 100) * (1 + bonus / 100) / 10), c.events);
  }),
  proc(3, 'Gradual heal', 'low high=previous targetRecPct turns=1 displayFrames', (c, lo, hi, recPct, turns) => {
    for (const f of c.allies()) f.hot = { lo: Math.min(lo, hi), hi: Math.max(lo, hi), recPct, turns: Math.max(1, turns) };
  }),
  proc(4, 'Fill BB gauge', 'points percent', (c, points, percent) => {
    for (const f of c.targets('ally')) fill(f, points, percent, c.events);
  }),
  proc(8, 'Increase maximum HP', 'flat percent displayFrames', (c, flat, pct) => {
    for (const f of c.targets('ally')) {
      const old = f.maxHpBoost ?? { flat: 0, pct: 0 };
      f.baseMaxHp ??= f.maxHp;
      const next = { flat: Math.max(old.flat, flat), pct: Math.max(old.pct, pct) };
      f.maxHp += next.flat - old.flat + Math.floor(f.baseMaxHp * next.pct / 100) - Math.floor(f.baseMaxHp * old.pct / 100);
      f.maxHpBoost = next;
    }
  }),
  proc(31, 'Fill other units’ BB gauges', 'points percent', (c, points, percent) => {
    for (const f of c.targets('ally')) if (f !== c.actor) fill(f, points, percent, c.events);
  }),
  proc(66, 'Revive', 'hpPct chance', (c, pct, chance) => {
    for (const f of c.targets('ally', true)) if (f.hp === 0 && c.chance(chance)) heal(f, Math.max(1, Math.floor(f.maxHp * pct / 100)), c.events);
  }),
];
