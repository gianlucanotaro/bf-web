import { proc } from './types.ts';

const attackFields = 'atkPct atkAdd critPct bcPct hcPct dmgPct';
function mods(atkPct: number, atkAdd: number, critPct: number, bcPct: number, hcPct: number, dmgPct: number) {
  return { atkPct, atkAdd, critPct, bcPct, hcPct, dmgPct };
}
export const damage = [
  proc(1, 'Attack', attackFields, (c, atk, flat, crit, bc, hc, dmg) => c.attack(mods(atk, flat, crit, bc, hc, dmg))),
  proc(14, 'HP drain attack', attackFields + ' drainLow drainHigh', (c, atk, flat, crit, bc, hc, dmg, lo, hi) =>
    c.attack(mods(atk, flat, crit, bc, hc, dmg), [], [lo, hi])),
  proc(29, 'Multi-element attack', 'element1 element2 element3 ' + attackFields, (c, e1, e2, e3, atk, flat, crit, bc, hc, dmg) =>
    c.attack(mods(atk, flat, crit, bc, hc, dmg), [e1, e2, e3])),
  proc(47, 'HP-scaled attack', 'baseAtk maxAtk lostHp atkAdd critPct bcPct hcPct dmgPct', (c, base, max, lost, flat, crit, bc, hc, dmg) => {
    const hp = Math.trunc(100 * c.actor.hp / (c.actor.baseMaxHp ?? c.actor.maxHp));
    c.attack(mods(base + (max - base) * (lost ? 100 - hp : hp) / 100, flat, crit, bc, hc, dmg));
  }),
];
