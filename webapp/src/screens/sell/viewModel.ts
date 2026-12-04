// Pure sell rules (work/re/SELL_SPEC.md): the server pays UnitMst.sell_price per unit.
export interface SellMst { id: number; unit_name: string; rarity: number; element?: number; sell_price?: number }

export function sellTotal(unitIds: readonly number[], mst: ReadonlyMap<number, SellMst>): number {
  return unitIds.reduce((sum, id) => sum + Number(mst.get(id)?.sell_price ?? 0), 0);
}

/** A unit can be sold unless it is a favourite or in the normal squad. */
export function canSell(userUnitId: string, favorites: ReadonlySet<string>, inSquad: ReadonlySet<string>): boolean {
  return !favorites.has(userUnitId) && !inSquad.has(userUnitId);
}

export function toggle(selected: readonly string[], id: string): string[] {
  return selected.includes(id) ? selected.filter(s => s !== id) : [...selected, id];
}
