import type { UserWarehouseInfo } from '../api/generated.ts';
import type { Store } from './store.ts';

/**
 * Warehouse rows that are not worn. The server keeps an equipped sphere's row in the warehouse list and names it
 * from the unit's equipitem_frame_id(2); the client treats those rows as worn, not as free stock.
 */
export function freeWarehouse(store: Store): UserWarehouseInfo[] {
  const worn = new Set<number>();
  for (const u of store.get('units').values()) {
    if (u.equipitem_id > 0) worn.add(u.equipitem_frame_id);
    if (u.equipitem_id2 > 0) worn.add(u.equipitem_frame_id2);
  }
  return [...store.get('items').values()].filter(w => !worn.has(w.instance_id));
}
