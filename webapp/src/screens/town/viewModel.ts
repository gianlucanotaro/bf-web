// My Town facilities (TownFacilityUpdate): each facility has a level and a karma progress bar; injecting karma fills the bar
// and, when it reaches TownFacilityLvMst.karma for the current level, raises the level and keeps the remainder. Higher levels
// release synthesis recipes (release_receipe). The request carries the complete post-injection state.
export interface FacilityMst { id: number; name: string; need_mission_id: number }
export interface LevelMst { id: number; lv: number; karma: number; release_receipe: readonly number[] }
export interface FacilityState { facility_id: number; lv: number; karma: number }
/** What inject() needs of a level row (facility and location rows both fit). */
export interface LevelLike { id: number; lv: number; karma: number }

/** Highest level that has a row for this facility. */
export const maxLevel = (levels: readonly LevelLike[], facility: number) => levels.reduce((m, l) => (l.id === facility ? Math.max(m, l.lv) : m), 0);

/** Lowest level row (where a facility with no saved state starts). */
export const minLevel = (levels: readonly LevelLike[], facility: number) => levels.reduce((m, l) => (l.id === facility ? Math.min(m, l.lv) : m), Infinity);

/**
 * A level row's `karma` is the cost of REACHING that level (level 1 costs 0, level 2 costs row(2).karma, ...): the bar of the
 * current level fills toward the next row's karma, then resets to the remainder. (The server stores whatever the client says.)
 */
export const costToNext = (levels: readonly LevelLike[], f: FacilityState): number =>
  f.lv < maxLevel(levels, f.facility_id) ? (levels.find(l => l.id === f.facility_id && l.lv === f.lv + 1)?.karma ?? 0) : 0;

/** Karma still needed to finish the current level, or 0 at the top level. */
export const karmaToNext = (levels: readonly LevelLike[], f: FacilityState): number => Math.max(0, costToNext(levels, f) - f.karma);

/** Inject `amount` karma: fills the bar, levels up and carries the remainder; stops at the top level. */
export function inject(levels: readonly LevelLike[], f: FacilityState, amount: number): { state: FacilityState; spent: number } {
  let { lv, karma } = f;
  let left = Math.max(0, Math.floor(amount));
  let spent = 0;
  const top = maxLevel(levels, f.facility_id);
  while (left > 0 && lv < top) {
    const cost = costToNext(levels, { facility_id: f.facility_id, lv, karma });
    const put = Math.min(left, Math.max(0, cost - karma));
    karma += put; left -= put; spent += put;
    if (karma >= cost) { karma -= cost; lv++; }
    else break;
  }
  return { state: { facility_id: f.facility_id, lv, karma }, spent };
}

/** Recipes released by reaching `lv` (the level row's own release list). */
export const recipesAt = (levels: readonly LevelMst[], facility: number, lv: number) => levels.find(l => l.id === facility && l.lv === lv)?.release_receipe ?? [];

export function unlocked(f: FacilityMst, cleared: ReadonlySet<number>) { return f.need_mission_id <= 0 || cleared.has(f.need_mission_id); }
