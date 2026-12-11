import type { BattleEvent, Fighter } from '../engine.ts';
import { gaugeCapacity, proc, setEffect, stats, value } from './types.ts';

export function inflict(f: Fighter, id: number, pct: number, chance: (p: number) => boolean, ev: BattleEvent[]) {
  if (id < 1 || id > 6 || !pct || !chance(pct * (1 - value(f, `resist${id}`) / 100))) return;
  (f.ailments ??= {})[id] = 3;
  ev.push({ t: 'ailment', target: f.key, id, turns: 3 });
}
const pairs = 'ailment1 chance1 ailment2 chance2 ailment3 chance3 ailment4 chance4';
function cureAilments(f: Fighter, ids: number[]) {
  for (const id of ids) if (f.ailments) delete f.ailments[id];
}
export const status = [
  proc(32, 'Change caster element', 'element', (c, element) => {
    c.actor.baseElement ??= c.actor.element;
    if (element >= 1 && element <= 7) c.actor.element = element;
    else if (c.actor.baseElement !== undefined) c.actor.element = c.actor.baseElement;
  }),
  proc(33, 'Remove buffs', 'chance displayFrames', (c, chance) => {
    for (const f of c.targets('enemy')) if (c.chance(chance)) c.dispel(f);
  }),
  proc(34, 'Reduce BB gauge', 'pointsLow pointsHigh pctLow pctHigh chance displayFrames', (c, low, high, pctLow, pctHigh, chance) => {
    for (const f of c.targets('enemy')) {
      if (!c.chance(chance)) continue;
      const points = c.random(low, high);
      const pct = c.random(pctLow, pctHigh);
      f.bc = Math.max(0, f.bc - (points + Math.trunc((gaugeCapacity(f) ?? 0) * pct)) / 100);
      c.events.push({ t: 'bc', target: f.key, bc: f.bc });
    }
  }),
  proc(132, 'Critical and elemental damage vulnerability',
    'critPct elementPct critChance elementChance turns displayFrames', (c, crit, elem, critChance, elemChance, turns) => {
      for (const f of c.targets('enemy')) {
        if (crit && c.chance(critChance)) setEffect(f, 'critVulnerability', crit, turns);
        if (elem && c.chance(elemChance)) setEffect(f, 'elemVulnerability', elem, turns);
      }
    }),
  proc(53, 'Counter with ailments', 'poison weak sick injury curse paralysis turns displayFrames', (c, ...p) => {
    for (const f of c.targets('ally')) for (let i = 0; i < 6; i++) {
      if (p[i]) setEffect(f, `counterAilment${i + 1}`, p[i]!, p[6]!);
    }
  }),
  proc(59, 'Burst ATK reduction', 'bbAtkPct sbbAtkPct ubbAtkPct turns displayFrames', (c, bb, sbb, ubb, turns) => {
    for (const f of c.targets('enemy')) {
      setEffect(f, 'bbAtkDown', bb, turns);
      setEffect(f, 'sbbAtkDown', sbb, turns);
      setEffect(f, 'ubbAtkDown', ubb, turns);
    }
  }),
  proc(71, 'Change incoming BB fill', 'percent turns displayFrames', (c, pct, turns) => {
    for (const f of c.targets('enemy')) setEffect(f, 'bcGain', pct, turns);
  }),
  proc(127, 'Mark a target for monster AI', 'turns displayFrames', (c, turns) => {
    for (const f of c.targets('enemy')) setEffect(f, 'targetMark', 1, turns);
  }),
  proc(9, 'Element-filtered stat reduction', 'element stat1 percent1 chance1 stat2 percent2 chance2 turns displayFrames', (c, elem, ...p) => {
    for (const f of c.targets('enemy')) {
      if (elem && f.element !== elem) continue;
      for (const offset of [0, 3]) {
        const id = p[offset]!;
        for (let i = 0; i < 3; i++) {
          if ((id === 4 || id === i + 1) && c.chance(p[offset + 2]! * (1 - value(f, `resist${i + 7}`) / 100))) {
            setEffect(f, `down${stats[i]!}`, p[offset + 1]!, p[6]!);
          }
        }
      }
    }
  }),
  proc(10, 'Cure ailments', 'ailment1 ailment2 ailment3 ailment4 ailment5 ailment6 ailment7 ailment8', (c, ...ids) => {
    for (const f of c.targets('ally')) cureAilments(f, ids.includes(7) ? [1, 2, 3, 4, 5, 6] : ids);
  }),
  proc(38, 'Cure ailments and stat reductions', 'ailment1 ailment2 ailment3 ailment4 ailment5 ailment6 ailment7 ailment8 ailment9', (c, ...ids) => {
    for (const f of c.targets('ally')) {
      cureAilments(f, ids.filter(id => id < 7));
      for (let i = 0; i < 3; i++) {
        if (f.effects && (ids.includes(7 + i) || ids.includes(10))) delete f.effects[`down${stats[i]!}`];
      }
    }
  }),
  proc(11, 'Inflict ailments', pairs + ' displayFrames', (c, ...p) => {
    for (const f of c.targets('enemy')) for (let i = 0; i < 8; i += 2) inflict(f, p[i]!, p[i + 1]!, c.chance, c.events);
  }),
  proc(17, 'Ailment resistance', 'poison weak sick injury curse paralysis turns displayFrames', (c, ...p) => {
    for (const f of c.targets('ally')) for (let i = 0; i < 6; i++) if (p[i]) setEffect(f, `resist${i + 1}`, p[i]!, p[6]!);
  }),
  proc(40, 'Add ailments to attacks', pairs + ' turns displayFrames', (c, ...p) => {
    for (const f of c.targets('ally')) for (let i = 0; i < 8; i += 2) if (p[i]) setEffect(f, `inflict${p[i]!}`, p[i + 1]!, p[8]!);
  }),
  proc(51, 'Add stat reductions to attacks', 'atk def rec atkChance defChance recChance debuffTurns turns displayFrames', (c, ...p) => {
    for (const f of c.targets('ally')) for (let i = 0; i < 3; i++) {
      if (p[i]) setEffect(f, `attackDown${stats[i]!}`, p[i]!, p[7]!, { debuffTurns: p[6]!, chance: p[i + 3]! });
    }
  }),
  proc(73, 'Stat reduction resistance', 'atk def rec turns displayFrames', (c, atk, def, rec, turns) => {
    for (const f of c.targets('ally')) [atk, def, rec].forEach((pct, i) => setEffect(f, `resist${7 + i}`, pct, turns));
  }),
];
