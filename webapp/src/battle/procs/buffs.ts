import type { Fighter } from '../engine.ts';
import { proc, setEffect, stats, type Effect, type ProcContext } from './types.ts';

function statBuff(c: ProcContext, targets: Fighter[], amounts: number[], turns: number) {
  c.announce();
  for (const f of targets) {
    const bt = c.buffTurns(f);
    stats.forEach((stat, i) => {
      const pct = amounts[i]!;
      if (!pct) return;
      const cur = f.buffs[stat] ?? 0;
      if (pct > cur) { f.buffs[stat] = pct; bt[stat] = turns + 1; }
      else if (pct === cur) bt[stat] = Math.max(bt[stat], turns + 1);
      c.events.push({ t: 'buff', target: f.key, stat, pct, turns });
    });
    f.buffs.turns = Math.max(bt.atk, bt.def, bt.rec, bt.crit);
  }
}

function simple(id: number, name: string, field: string, key: Effect) {
  return proc(id, name, field + ' turns displayFrames', (c, v, turns) => {
    for (const f of c.targets('ally')) setEffect(f, key, v, turns);
  });
}
function reactive(id: number, name: string, key: Effect, unit: string) {
  return proc(id, name, unit + 'Low ' + unit + 'High chance turns displayFrames', (c, lo, hi, chance, turns) => {
    for (const f of c.targets('ally')) setEffect(f, key, lo, turns, { high: hi, chance });
  });
}
function spark(id: number, name: string, key: Effect) {
  return proc(id, name, 'damagePct reserved1 reserved2 reserved3 reserved4 reserved5 turns displayFrames', (c, pct, ...rest) => {
    for (const f of c.targets('ally')) setEffect(f, key, pct, rest[5]!);
  }, params => params.slice(1, 6).some(n => n !== 0) ? 'unverified secondary spark parameters' : undefined);
}
export const buffs = [
  proc(5, 'Element-filtered stat boost', 'element atk def rec crit turns=1 displayFrames', (c, elem, atk, def, rec, crit, turns) =>
    statBuff(c, c.allies().filter(f => !elem || f.element === elem), [atk, def, rec, crit], turns)),
  proc(78, 'Self stat boost', 'atk def rec crit turns displayFrames', (c, atk, def, rec, crit, turns) => {
    for (const f of c.targets('ally')) [atk, def, rec, crit].forEach((pct, i) => {
      if (pct) setEffect(f, `self${stats[i]!}`, pct, turns);
    });
  }),
  proc(6, 'Drop rate boost', 'bcPct hcPct itemPct turns displayFrames', (c, bc, hc, _item, turns) => {
    for (const f of c.targets('ally')) {
      setEffect(f, 'bcDrop', bc, turns);
      setEffect(f, 'hcDrop', hc, turns);
    }
  }, params => params[2] ? 'item drop rolls are unsupported' : undefined),
  simple(18, 'Damage reduction', 'damagePct', 'mitigation'),
  proc(24, 'Convert a stat into bonus stats', 'source atkPct defPct recPct turns displayFrames', (c, source, atk, def, rec, turns) => {
    if (source < 1 || source > 4) return;
    for (const f of c.targets('ally')) [atk, def, rec].forEach((pct, i) => {
      if (pct) setEffect(f, `convert${stats[i]!}`, pct, turns, { sourceStat: source });
    });
  }),
  proc(93, 'Critical, elemental and spark damage resistance', 'critBase critBuff elemBase elemBuff sparkBase sparkBuff turns displayFrames', (c, ...p) => {
    const keys = ['critBaseResist', 'critBuffResist', 'elemBaseResist', 'elemBuffResist', 'sparkBaseResist', 'sparkBuffResist'] as const;
    for (const f of c.targets('ally')) keys.forEach((key, i) => {
      if (p[i]) setEffect(f, key, p[i]!, p[6]!);
    });
  }),
  simple(19, 'Gradual BB fill', 'points', 'bcTurn'),
  proc(57, 'BC and HC drop resistance', 'bcBase bcBonus hcBase hcBonus turns displayFrames',
    (c, bcBase, bcBonus, hcBase, hcBonus, turns) => {
      for (const f of c.targets('ally')) {
        setEffect(f, 'bcBaseDropResist', bcBase, turns);
        setEffect(f, 'bcBonusDropResist', bcBonus, turns);
        setEffect(f, 'hcBaseDropResist', hcBase, turns);
        setEffect(f, 'hcBonusDropResist', hcBonus, turns);
      }
    }),
  reactive(20, 'BB fill when attacked', 'bcHit', 'points'),
  simple(22, 'Ignore defense', 'chance', 'pierce'),
  spark(23, 'Spark damage boost', 'sparkDamage'),
  spark(88, 'Self spark damage boost', 'selfSpark'),
  proc(16, 'Single element mitigation', 'element percent turns displayFrames', (c, elem, pct, turns) => {
    for (const f of c.targets('ally')) setEffect(f, `mitigate${elem}`, pct, turns);
  }),
  proc(39, 'Elemental mitigation', 'element1 element2 element3 element4 element5 element6 percent turns displayFrames', (c, ...p) => {
    for (const f of c.targets('ally')) for (const e of p.slice(0, 6)) if (e) setEffect(f, `mitigate${e}`, p[6]!, p[7]!);
  }),
  proc(30, 'Add attack elements', 'element1 element2 element3 element4 element5 element6 turns displayFrames', (c, ...p) => {
    for (const f of c.targets('ally')) for (const e of p.slice(0, 6)) if (e) setEffect(f, `element${e}`, 1, p[6]!);
  }),
  proc(45, 'Burst ATK boost', 'bbAtkPct sbbAtkPct ubbAtkPct turns displayFrames', (c, bb, sbb, ubb, turns) => {
    for (const f of c.targets('ally')) {
      setEffect(f, 'bbAtk', bb, turns);
      setEffect(f, 'sbbAtk', sbb, turns);
      setEffect(f, 'ubbAtk', ubb, turns);
    }
  }),
  simple(52, 'BC efficacy', 'percent', 'bcEfficacy'),
  simple(54, 'Critical damage boost', 'multiplier', 'critDamage'),
  reactive(50, 'Reflect damage', 'reflectDamage', 'damagePct'),
  proc(62, 'Elemental barrier', 'element hp defense absorbPct displayFrames',
    (c, element, hp, def, absorb) => {
      for (const f of c.targets('ally')) {
        if (element >= 1 && element <= 6 && hp > 0) f.barrier = { element, hp, def, absorb };
        else delete f.barrier;
      }
    }),
  simple(126, 'End-of-turn damage resistance', 'percent', 'slipMitigation'),
  proc(55, 'Elemental weakness damage boost', 'element1 element2 element3 element4 element5 element6 multiplier turns displayFrames', (c, ...p) => {
    for (const f of c.targets('ally')) for (const e of p.slice(0, 6)) if (e) setEffect(f, `weakBonus${e}`, p[6]!, p[7]!);
  }),
  proc(58, 'Spark vulnerability', 'damagePct chance turns displayFrames', (c, pct, chance, turns) => {
    for (const f of c.targets('enemy')) if (c.chance(chance)) setEffect(f, 'sparkVulnerability', pct, turns);
  }),
  simple(65, 'Boost damage to ailed enemies', 'percent', 'ailedDamage'),
  reactive(67, 'BB fill on spark', 'bcSpark', 'points'),
  simple(68, 'Guard mitigation', 'percent', 'guardMitigation'),
  proc(69, 'BB fill on guard', 'points percent turns displayFrames', (c, points, percent, turns) => {
    for (const f of c.targets('ally')) setEffect(f, 'guardFill', points, turns, { percentFill: percent });
  }),
  proc(83, 'Spark critical', 'chance damagePct turns displayFrames', (c, chance, pct, turns) => {
    for (const f of c.targets('ally')) setEffect(f, 'sparkCrit', pct, turns, { chance });
  }),
  reactive(85, 'Recover a fraction of incoming damage', 'healHit', 'percent'),
  reactive(86, 'Absorb HP on attack', 'drain', 'percent'),
  reactive(87, 'Recover HP on spark', 'healSpark', 'hp'),
];
