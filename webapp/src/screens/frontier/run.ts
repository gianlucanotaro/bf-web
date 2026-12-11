// A Frontier Gate run in progress (module state: scenes are rebuilt from factories). Floors are the missions of the gate's dungeon, in order.
import type { FrontierRun } from '../../game/services/quest.ts';

export interface Carry { key: string; hp: number; bc: number }
export interface GateRun { /** Paused on the server (the player left a floor). */ suspended?: boolean; run: FrontierRun; /** Server power-up rates in percent (100 = unchanged) and the support's stat boosts (percent). */ boost: { hp: number; atk: number; def: number; rec: number }; carry?: Carry[]; floors: readonly number[]; floor: number; title: string; background: string }
const KEY = 'bf.gateRun';
const storage = (): Storage | undefined => (typeof localStorage === 'undefined' ? undefined : localStorage);

/** The run in progress, kept in localStorage too so a paused run survives a reload. Assign through setGateRun. */
export const gateRun: { current?: GateRun } = {
  get current(): GateRun | undefined {
    if (!cached.loaded) { cached.loaded = true; try { cached.run = JSON.parse(storage()?.getItem(KEY) ?? 'null') ?? undefined; } catch { cached.run = undefined; } }
    return cached.run;
  },
  set current(run: GateRun | undefined) { cached.loaded = true; cached.run = run; persistGateRun(); },
};
const cached: { loaded: boolean; run?: GateRun } = { loaded: false };
/** Call after mutating gateRun.current in place (floor, carry). */
export function persistGateRun(): void {
  try { if (cached.run) storage()?.setItem(KEY, JSON.stringify(cached.run)); else storage()?.removeItem(KEY); } catch { /* storage full or blocked: the run just won't survive a reload */ }
}

export const floorMission = (r: GateRun): number | undefined => r.floors[r.floor];

/** The Frontier Hunter quest being entered (the battle factory reads it). */
export const hunterRun: { current?: { eventId: number; missionId: number; scoring: import('../../frontier/score.ts').FrontierMission } } = {};
