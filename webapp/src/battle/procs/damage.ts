import { proc } from './types.ts';

const attackFields = 'atkPct atkAdd critPct bcPct hcPct dmgPct';
function mods(atkPct: number, atkAdd: number, critPct: number, bcPct: number, hcPct: number, dmgPct: number) {
  return { atkPct, atkAdd, critPct, bcPct, hcPct, dmgPct };
}
export const damage = [
  proc(1, 'Attack', attackFields, (c, atk, flat, crit, bc, hc, dmg) => c.attack(mods(atk, flat, crit, bc, hc, dmg))),
  proc(13, 'Random-target attack', 'atkPct atkAdd critPct bcPct hcPct strikes delay interval',
    (c, atk, flat, crit, bc, hc, strikes, delay, interval) =>
      c.randomAttack(mods(atk, flat, crit, bc, hc, 0), strikes, delay, interval)),
  proc(14, 'HP drain attack', attackFields + ' drainLow drainHigh', (c, atk, flat, crit, bc, hc, dmg, lo, hi) =>
    c.attack(mods(atk, flat, crit, bc, hc, dmg), [], [lo, hi])),
  proc(29, 'Multi-element attack', 'element1 element2 element3 ' + attackFields, (c, e1, e2, e3, atk, flat, crit, bc, hc, dmg) =>
    c.attack(mods(atk, flat, crit, bc, hc, dmg), [e1, e2, e3])),
  proc(26, 'Extra normal hits', 'count frameInterval damagePct bcPct hcPct itemPct zelPct turns displayFrames',
    (c, count, interval, damagePct, bcPct, hcPct, _item, zelPct, turns) => {
      if (turns < 1) return;
      for (const f of c.targets('ally')) f.extraHits = { count, interval, damagePct, bcPct, hcPct, zelPct, turns };
    }, p => p[5] ? 'extra-hit item drop rolls are unsupported' : undefined),
  proc(27, 'Chance of max-HP damage or regular attack', 'hpLow hpHigh chance ' + attackFields,
    (c, low, high, chance, atk, flat, crit, bc, hc, dmg) => {
      const attack = mods(atk, flat, crit, bc, hc, dmg);
      c.attack(attack, [], undefined, target => {
        const rolled = c.random(low, high);
        return c.chance(chance * (1 - (target.hpDamageResist ?? 0) / 100))
          ? Math.trunc(target.maxHp * rolled / 100)
          : undefined;
      });
    }),
  proc(28, 'Fixed damage attack', 'damage', (c, damage) => c.specialAttack(() => damage, { barrier: true })),
  proc(44, 'End-of-turn damage', 'atkPct atkAdd dmgPct chance useElement turns displayFrames',
    (c, atkPct, atkAdd, dmgPct, chance, useElement, turns) => {
      if (turns < 1) return;
      for (const f of c.targets('enemy')) if (c.chance(chance)) {
        f.slipDamage = { source: c.actor.key, atkPct, atkAdd, dmgPct, useElement: !!useElement, turns };
      }
    }),
  proc(48, 'Current and maximum HP damage', 'currentLow currentHigh maxLow maxHigh flat chance useFrames',
    (c, currentLow, currentHigh, maxLow, maxHigh, flat, chance, useFrames) => {
      c.specialAttack(f => c.chance(chance)
        ? Math.trunc(f.hp * c.random(currentLow, currentHigh) / 100 + f.maxHp * c.random(maxLow, maxHigh) / 100) + flat
        : 0, useFrames ? undefined : { frame: 0 });
    }),
  proc(49, 'Instant KO', 'chance delayFrames useDamage', (c, chance, frame, useDamage) =>
    c.specialAttack(f => c.chance(chance) ? (useDamage ? f.maxHp : f.hp) : 0,
      useDamage ? { delay: frame } : { frame, instantKill: true })),
  proc(47, 'HP-scaled attack', 'baseAtk maxAtk lostHp atkAdd critPct bcPct hcPct dmgPct', (c, base, max, lost, flat, crit, bc, hc, dmg) => {
    const hp = Math.trunc(100 * c.actor.hp / (c.actor.baseMaxHp ?? c.actor.maxHp));
    c.attack(mods(base + (max - base) * (lost ? 100 - hp : hp) / 100, flat, crit, bc, hc, dmg));
  }),
  proc(64, 'Consecutive burst attack', 'baseAtk perRepeat maxRepeats atkAdd critPct bcPct hcPct dmgPct',
    (c, base, perRepeat, cap, flat, crit, bc, hc, dmg) =>
      c.attack(mods(base + Math.min(cap, c.repeatCount) * perRepeat, flat, crit, bc, hc, dmg))),
];
