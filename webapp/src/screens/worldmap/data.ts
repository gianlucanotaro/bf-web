// Loads the master tables and builds the world (worldmap/viewModel.ts) for the lands / areas / dungeons screens.
import type { DungeonKeyMst } from '../../api/generated.ts';
import { loadTable } from '../../data/tables.ts';
import { loadMissions } from '../../game/services/quest.ts';
import type { Store } from '../../game/store.ts';
import { buildWorld, type AreaRow, type DungeonRow, type LandRow, type World } from './viewModel.ts';

export interface LandPin { land_id: number; name: string; x: number; y: number }
type AreaFull = AreaRow & { img?: string };
type DungeonFull = DungeonRow & { img?: string };

export interface Tables {
  lands: LandRow[]; areas: AreaFull[]; dungeons: DungeonFull[]; missions: Awaited<ReturnType<typeof loadMissions>>;
  pins: LandPin[]; keys: Pick<DungeonKeyMst, 'id' | 'dungeon_id'>[];
}

let cache: Promise<Tables> | undefined;
export function loadTables(keys: readonly DungeonKeyMst[]): Promise<Tables> {
  cache ??= Promise.all([
    loadTable<LandRow>('F_LAND_MST', 'LandMst'),
    loadTable<AreaFull>('F_AREA_MST', 'AreaMst'),
    loadTable<DungeonFull>('F_DUNGEON_MST', 'DungeonMst'),
    loadMissions(),
    fetch('/lands.json').then(r => r.json() as Promise<LandPin[]>).catch(() => [] as LandPin[]),
  ]).then(([lands, areas, dungeons, missions, pins]) => ({ lands, areas, dungeons, missions: missions as never, pins, keys: [...keys] }));
  return cache;
}

/**
 * The world for the player's progress right now. Once the server's permit snapshot has arrived (and holds something) the map
 * follows it, which is what shows the Vortex parades and event dungeons; before that it uses the story projection.
 */
export function worldNow(tables: Tables, store: Store): World {
  const p = store.get('permits');
  const permits = p.loaded && p.permitPlace.length > 0 ? { permitPlace: p.permitPlace, permitPlaceSP: p.permitPlaceSP, permitPlaceML: p.permitPlaceML } : undefined;
  return buildWorld({ ...tables, missions: tables.missions as never }, {
    clearMissions: store.get('clearMissions'), dungeonKeys: [...store.get('dungeonKeys').values()], ...(permits ? { permits } : {}),
  });
}
