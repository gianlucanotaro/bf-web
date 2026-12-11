import { boostMaxHp, fill, heal, proc, setEffect } from './types.ts';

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
  ...([8, 92] as const).map(id => proc(id, id === 8 ? 'Increase maximum HP' : 'Increase own maximum HP',
    'flat percent displayFrames', (c, flat, pct) => {
      for (const f of c.targets('ally')) boostMaxHp(f, flat, pct);
    })),
  proc(31, 'Fill other units’ BB gauges', 'points percent', (c, points, percent) => {
    for (const f of c.targets('ally')) if (f !== c.actor) fill(f, points, percent, c.events);
  }),
  proc(66, 'Revive', 'hpPct chance', (c, pct, chance) => {
    for (const f of c.targets('ally', true)) if (f.hp === 0 && c.chance(chance)) heal(f, Math.max(1, Math.floor(f.maxHp * pct / 100)), c.events);
  }),
  proc(7, 'Guaranteed reraise', 'hpPct displayFrames', (c, pct) => {
    for (const f of c.targets('ally')) setEffect(f, 'reraise', pct, Infinity);
  }),
  proc(56, 'Chance to reraise', 'chance hpPct turns displayFrames', (c, chance, pct, turns) => {
    for (const f of c.targets('ally')) setEffect(f, 'reraiseChance', pct, turns, { chance });
  }),
];
