// The raid run in progress (module state: scenes are rebuilt from factories). Persisted so a reload can resume the field.
import type { RaidRunRef } from '../../game/services/raid.ts';

export interface RaidRunState { ref: RaidRunRef; missionId: string; masterId: string; quick: boolean; title: string }
const KEY = 'bf.raidRun';
let current: RaidRunState | undefined;
let loaded = false;

export const raidRun = {
  get(): RaidRunState | undefined {
    if (!loaded) { loaded = true; try { current = JSON.parse(localStorage.getItem(KEY) ?? 'null') ?? undefined; } catch { current = undefined; } }
    return current;
  },
  set(run: RaidRunState | undefined): void {
    loaded = true; current = run;
    try { if (run) localStorage.setItem(KEY, JSON.stringify(run)); else localStorage.removeItem(KEY); } catch { /* storage blocked */ }
  },
};

/** The raid room the lobby scene shows (module state: the scene is rebuilt from a factory). */
export const raidRoom: { ref?: import('../../game/services/raid.ts').RaidRoomRef } = {};
