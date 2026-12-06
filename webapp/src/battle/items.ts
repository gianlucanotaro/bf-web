// Battle items (#30): ItemMst rows with item_type 1 run a proc (skill_type) with params from passive_skill_info.
import { disableUnsupportedBurst, num, parseHits, type BurstDef } from './engine.ts';

export interface ItemRow { id: number; name: string; thumbnail: string; item_type: number; target_area: number; skill_type: string; passive_skill_info: string }

/** The item's effect as a burst (cost is unused for items); undefined when its proc is not implemented. */
export function itemDef(row: ItemRow): BurstDef | undefined {
  if (Number(row.item_type) !== 1) return undefined;
  const id = num(row.skill_type);
  if (!Number.isInteger(id) || id <= 0) return undefined;
  const params = String(row.passive_skill_info ?? '').split(',').map(t => (t.trim() === '' ? 0 : num(t)));
  if (params.some(p => !Number.isFinite(p))) return undefined;
  const def: BurstDef = {
    id: row.id, name: row.name, cost: 1, hits: parseHits(''), targetAll: Number(row.target_area) === 2, element: 0,
    procs: [{ id, params, targetAll: Number(row.target_area) === 2, targetType: 1 }],
  };
  return disableUnsupportedBurst(def, `item ${row.id}`) ? undefined : def;
}
