// A Frontier Gate run in progress (module state: scenes are rebuilt from factories). Floors are the missions of the gate's dungeon, in order.
import type { FrontierRun } from '../../game/services/quest.ts';

export interface Carry { key: string; hp: number; bc: number }
export interface GateRun { run: FrontierRun; /** Server power-up rates in percent (100 = unchanged) and the support's stat boosts (percent). */ boost: { hp: number; atk: number; def: number; rec: number }; carry?: Carry[]; floors: readonly number[]; floor: number; title: string; background: string }
export const gateRun: { current?: GateRun } = {};

export const floorMission = (r: GateRun): number | undefined => r.floors[r.floor];

/** The Frontier Hunter quest being entered (the battle factory reads it). */
export const hunterRun: { current?: { eventId: number; missionId: number; scoring: import('../../frontier/score.ts').FrontierMission } } = {};
