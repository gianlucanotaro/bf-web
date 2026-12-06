import type { UserUnitInfo } from '../../api/generated.ts';

export const SORT_MODES = {
  recent: 'Recently obtained', level: 'Level', rarity: 'Rarity', cost: 'Cost',
  hp: 'HP', atk: 'ATK', def: 'DEF', rec: 'REC', unitId: 'Unit ID (dictionary order)', element: 'Element',
} as const;
export type SortMode = keyof typeof SORT_MODES;
export type SortDirection = 'asc' | 'desc';
type MasterRows = ReadonlyMap<number, { element?: number; rarity: number; cost?: number; disp_order?: number }>;
export interface UnitFilter {
  /** Element 0 selects units with no element. An omitted or empty set allows all. */
  elements?: ReadonlySet<number>;
  rarities?: ReadonlySet<number>;
  unitTypes?: ReadonlySet<number>;
  favouritesOnly?: boolean;
  hideNormalSquad?: boolean;
  hideFavourites?: boolean;
}
export interface FilterContext {
  /** Owned unit IDs, as keyed in the game store. */
  favourites?: ReadonlySet<string>;
  normalSquad?: ReadonlySet<string>;
}

function sortValue(u: UserUnitInfo, mst: MasterRows, mode: SortMode): number {
  const row = mst.get(u.unit_id);
  switch (mode) {
    case 'recent': return u.user_unit_id;
    case 'unitId': return row?.disp_order ?? u.unit_id;
    case 'level': return u.unit_lvl;
    case 'rarity': case 'cost': return row?.[mode] ?? 0;
    case 'element': return row?.element ?? (Number(u.element) || 0);
    default: return u[`base_${mode}`] + u[`add_${mode}`] + u[`ext_${mode}`] + u[`limit_over_${mode}`];
  }
}

/** Ties use ascending instance ID in both directions. Input order survives exact ties. */
export function sortUnits(units: readonly UserUnitInfo[], mst: MasterRows, mode: SortMode = 'recent', direction: SortDirection = 'desc') {
  const sign = direction === 'asc' ? 1 : -1;
  return [...units].sort((a, b) => sign * (sortValue(a, mst, mode) - sortValue(b, mst, mode)) || a.user_unit_id - b.user_unit_id);
}

export function filterUnits(units: readonly UserUnitInfo[], mst: MasterRows, filter: UnitFilter, context: FilterContext) {
  const matches = (set: ReadonlySet<number> | undefined, value: number) => !set?.size || set.has(value);
  return units.filter(u => {
    const id = String(u.user_unit_id);
    const favourite = context.favourites?.has(id);
    return matches(filter.elements, sortValue(u, mst, 'element'))
      && matches(filter.rarities, sortValue(u, mst, 'rarity'))
      && matches(filter.unitTypes, u.unit_type_id)
      && (!filter.favouritesOnly || favourite)
      && !(filter.hideFavourites && favourite)
      && !(filter.hideNormalSquad && context.normalSquad?.has(id));
  });
}
