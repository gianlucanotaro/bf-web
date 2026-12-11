// Trial Zone squads (Research Lab trials, dungeon_type 2): three squads of up to five units fight one battle in turn; when the
// active squad is wiped the next steps in. A unit can only belong to one squad. The server stores the squads as TrialDeckRow
// (deck_num 0-2, member_type 0 leader / 1 member, disp_order = slot) and replaces the whole group on every edit.
import { EP3_TRIAL_SLOTS, isFreeTrialReplay, SUMMONER_SLOT_ID } from '../../game/services/trial.ts';

export const SQUADS = 3;
export const SLOTS = 5;
export type Squads = (number | undefined)[][]; // [squad][slot] -> user_unit_id

export interface DeckRow { deck_num: number; user_unit_id: string; member_type: number; disp_order: number }

export const emptySquads = (): Squads => Array.from({ length: SQUADS }, () => Array.from({ length: SLOTS }, () => undefined));

export function fromRows(rows: readonly DeckRow[], owned: ReadonlySet<number>): Squads {
  const s = emptySquads();
  const used = new Set<number>();
  for (const r of [...rows].sort((a, b) => a.deck_num - b.deck_num || a.disp_order - b.disp_order)) {
    const id = Number(r.user_unit_id);
    if (r.deck_num < 0 || r.deck_num >= SQUADS || r.disp_order < 0 || r.disp_order >= SLOTS || !owned.has(id) || used.has(id)) continue;
    s[r.deck_num]![r.disp_order] = id;
    used.add(id);
  }
  return s;
}

/** Rows for TrialDeckEdit: the occupied slots; the first unit of a squad is its leader. */
export function toRows(squads: Squads): DeckRow[] {
  return squads.flatMap((squad, deck_num) => {
    const slots = squad.flatMap((id, disp_order) => (id === undefined ? [] : [{ id, disp_order }]));
    return slots.map(({ id, disp_order }, i) => ({ deck_num, user_unit_id: String(id), member_type: i === 0 ? 0 : 1, disp_order }));
  });
}

/** Put a unit in a slot (or empty it with undefined); the unit leaves any other slot it held. */
export function assign(squads: Squads, squad: number, slot: number, unit: number | undefined): Squads {
  const next = squads.map(s => s.map(u => (unit !== undefined && u === unit ? undefined : u)));
  next[squad]![slot] = unit;
  return next;
}
/** Leave no gaps inside a squad (a gap would hide the units behind it from the battle's slot order). */
export const compact = (squads: Squads): Squads => squads.map(s => { const f = s.filter((u): u is number => u !== undefined); return [...f, ...Array.from({ length: SLOTS - f.length }, () => undefined)]; });

export const squadUnits = (squads: Squads) => squads.map(s => s.filter((u): u is number => u !== undefined));
/** A trial can start when the first squad has a unit (the others are optional reserves). */
export const canStart = (squads: Squads) => squadUnits(squads)[0]!.length > 0;
export const usedUnits = (squads: Squads) => new Set(squads.flat().filter((u): u is number => u !== undefined));

export function trialEntryState(
  mission: { id: number; energy_use: number },
  dungeonType: number,
  cleared: { has(id: number): boolean },
  availableEnergy: number,
  energyRate = 1,
) {
  const freeReplay = isFreeTrialReplay(dungeonType, mission.id, cleared);
  const energyCost = freeReplay ? 0 : Math.ceil(Math.fround(mission.energy_use * Math.fround(energyRate)));
  return { freeReplay, energyCost, enoughEnergy: availableEnergy >= energyCost };
}

/** The Summoner is a virtual slot. Regular units use their normal unit-master cost. */
export function ep3TrialDeckState(ids: readonly string[], unitCosts: ReadonlyMap<string, number>, maxCost: number) {
  let cost = 0;
  let valid = ids.length > 0 && ids.length <= EP3_TRIAL_SLOTS && new Set(ids).size === ids.length;
  for (const id of ids) {
    if (id === SUMMONER_SLOT_ID) continue;
    const unitCost = unitCosts.get(id);
    if (unitCost === undefined) valid = false;
    else cost += unitCost;
  }
  return { cost, canStart: valid && cost <= maxCost };
}
