import type { AreaMst, DungeonKeyMst, PermitPlace, PermitPlaceML, PermitPlaceSP, UserDungeonKeyInfo } from '../../api/generated.ts';
import type { Slices } from '../../game/store.ts';

// loadTable currently leaves ::sep(comma) fields in their string form.
type Needs = { need_mission_id?: readonly number[] | string | number };
export interface LandRow extends Needs {
  gate_id?: number;
  land_id: number;
  name: string;
  display_order: number;
}
export type AreaRow = Partial<Omit<AreaMst, 'need_mission_id'>> & Pick<AreaMst, 'area_id' | 'land_id' | 'name' | 'display_order' | 'parent_area_id'> & Needs;
export interface DungeonRow extends Needs {
  dungeon_id: number;
  dungeon_type?: number;
  area_id: number;
  land_id: number;
  name: string;
  display_order: number;
  /** "script.txt,flag": the story scene played the first time the dungeon is entered. */
  scenario_info?: string;
  /** The card picture of the Vortex gate list (content/dungeon/<room_asset>). */
  room_asset?: string;
}
export interface MissionRow extends Needs {
  energy_use?: number;
  battle_count?: number;
  description?: string;
  id: number;
  dungeon_id: number;
  name_key: string;
  disp_order: number;
}
export interface KeyInputs {
  keys: readonly Pick<DungeonKeyMst, 'id' | 'dungeon_id'>[];
  dungeonKeys: readonly Pick<UserDungeonKeyInfo, 'dungeon_key_id' | 'possession'>[];
}
export interface WorldTables {
  lands: readonly LandRow[];
  areas: readonly AreaRow[];
  dungeons: readonly DungeonRow[];
  missions: readonly MissionRow[];
  keys: KeyInputs['keys'];
}
export interface PermitSnapshot {
  permitPlace: readonly PermitPlace[];
  permitPlaceSP: readonly PermitPlaceSP[];
  permitPlaceML: readonly PermitPlaceML[];
}
export interface WorldProgress {
  clearMissions: Slices['clearMissions'];
  dungeonKeys: KeyInputs['dungeonKeys'];
  permits?: PermitSnapshot;
}
export interface MapState {
  unlocked: boolean;
  visible: boolean;
  cleared: boolean;
  isNew: boolean;
}
export function dungeonKeyState(dungeon: Pick<DungeonRow, 'dungeon_id'>, inventory: KeyInputs) {
  const key = inventory.keys.find(k => k.dungeon_id === dungeon.dungeon_id);
  const count = key ? inventory.dungeonKeys.find(row => row.dungeon_key_id === key.id)?.possession ?? 0 : 0;
  return { keyId: key?.id, needsKey: key !== undefined, owned: count > 0, count };
}
export type KeyState = ReturnType<typeof dungeonKeyState>;
export type WorldMission = MissionRow & MapState;
export type WorldDungeon = DungeonRow & MapState & { missions: WorldMission[]; key: KeyState; /** Seconds left on a running parade when the permit snapshot arrived, else 0. */ timeLimit: number };
export type WorldArea = AreaRow & MapState & { dungeons: WorldDungeon[] };
export type WorldLand = LandRow & MapState & { areas: WorldArea[] };
export interface World { lands: WorldLand[] }

function group<T>(rows: readonly T[], parent: (row: T) => number) {
  const groups = new Map<number, T[]>();
  for (const row of rows) {
    const id = parent(row);
    const children = groups.get(id);
    if (children) children.push(row);
    else groups.set(id, [row]);
  }
  return groups;
}

function permitIndex(snapshot: PermitSnapshot) {
  const lands = new Map<number, boolean>();
  const areas = new Map<number, boolean>();
  const dungeons = new Map<number, { enterable?: boolean; time_limit?: string }>();
  const missions = new Map<number, boolean>();
  for (const row of [...snapshot.permitPlace, ...snapshot.permitPlaceML, ...snapshot.permitPlaceSP.map(p =>
    ({ ...p, land_id: p.area_id, area_id: p.special_area_id }))]) {
    const open = row.enterable !== false;
    if (row.land_id !== undefined) lands.set(row.land_id, open);
    if (row.area_id !== undefined) areas.set(row.area_id, open);
    if (row.dungeon_id !== undefined && !dungeons.has(row.dungeon_id)) dungeons.set(row.dungeon_id, row);
    if (row.mission_id !== undefined) missions.set(row.mission_id, open);
  }
  return { lands, areas, dungeons, missions };
}

const story = (id: number) => id > 0 && id < 100000;
const complete = (children: MapState[]) => children.length > 0 && children.every(c => c.cleared);
function state(visible: boolean, unlocked: boolean, cleared: boolean, fresh: boolean): MapState {
  return { visible, unlocked, cleared, isNew: unlocked && fresh };
}

export function buildWorld(tables: WorldTables, progress: WorldProgress): World {
  const areas = group(tables.areas, a => a.land_id);
  const dungeons = group(tables.dungeons, d => d.area_id);
  const missions = group(tables.missions, m => m.dungeon_id);
  const permits = progress.permits && permitIndex(progress.permits);
  const done = progress.clearMissions;
  const met = ({ need_mission_id: need }: Needs) => {
    const ids = typeof need === 'string' ? need.split(',').map(Number) : typeof need === 'number' ? [need] : need ?? [];
    return ids.every(id => id === 0 || done.has(id));
  };
  const inventory = { keys: tables.keys, dungeonKeys: progress.dungeonKeys };
  const lands = [...tables.lands].sort((a, b) => a.display_order - b.display_order || a.land_id - b.land_id);
  return { lands: lands.map(land => {
    const areaRows = (areas.get(land.land_id) ?? []).filter(a => a.area_id > 0)
      .sort((a, b) => a.display_order - b.display_order || a.area_id - b.area_id);
    const landGate = land.land_id !== 4 || (done.has(666) && done.has(20067));
    const landVisible = permits ? permits.lands.has(land.land_id) : landGate && areaRows.some(a => story(a.area_id) && met(a));
    const landOpen = landVisible && (permits?.lands.get(land.land_id) ?? true);
    const areaNodes = areaRows.map(area => {
      const visible = landOpen && (permits ? permits.areas.has(area.area_id) : story(area.area_id) && met(area));
      const unlocked = visible && (permits?.areas.get(area.area_id) ?? true);
      const dungeonRows = (dungeons.get(area.area_id) ?? []).filter(d => d.land_id === land.land_id)
        .sort((a, b) => a.display_order - b.display_order || a.dungeon_id - b.dungeon_id);
      let prefixClear = true;
      const dungeonNodes = dungeonRows.map(dungeon => {
        const rows = missions.get(dungeon.dungeon_id) ?? [];
        const key = dungeonKeyState(dungeon, inventory);
        const permit = permits?.dungeons.get(dungeon.dungeon_id);
        const show = unlocked && prefixClear && (permits ? !!permit : story(dungeon.dungeon_id) && met(dungeon))
          && (area.area_id !== 100 || rows.length > 0);
        const open = show && permit?.enterable !== false && (!key.needsKey || Number(permit?.time_limit) > 0);
        const entry = rows.reduce((min, m) => Math.min(min, m.id), Infinity);
        const missionNodes = rows.sort((a, b) => a.disp_order - b.disp_order || a.id - b.id).map(m => {
          const available = open && (permits ? permits.missions.has(m.id) : story(m.id) && (m.id === entry || met(m)));
          return { ...m, ...state(available, available && (permits?.missions.get(m.id) ?? true), done.has(m.id), !done.has(m.id)) };
        });
        const cleared = complete(missionNodes);
        if (land.land_id === 1 && area.area_id === 100 && rows.length && !cleared) prefixClear = false;
        return { ...dungeon, ...state(show, open, cleared, missionNodes.some(m => m.isNew)), missions: missionNodes, key, timeLimit: Number(permit?.time_limit) > 0 ? Number(permit?.time_limit) : 0 };
      });
      return { ...area, ...state(visible, unlocked, complete(dungeonNodes), dungeonNodes.some(d => d.isNew)), dungeons: dungeonNodes };
    });
    return { ...land, ...state(landVisible, landOpen, complete(areaNodes), areaNodes.some(a => a.isNew)), areas: areaNodes };
  }) };
}

export interface WorldLocation { land: WorldLand; area: WorldArea; dungeon: WorldDungeon }
export function nextLocation(world: World): WorldLocation | undefined {
  for (const land of world.lands) {
    for (const area of land.areas) {
      const dungeon = area.dungeons.find(d => d.missions.some(m => m.unlocked && !m.cleared));
      if (dungeon) return { land, area, dungeon };
    }
  }
}
