// Item Box / Item Sell rules: stacks are the warehouse rows grouped by item; selling takes counts from a stack's rows in
// order (ItemSell takes instance ids + quantities) and credits ItemMst.sell_price per unit.
export interface ItemMstRow { id: number; name: string; thumbnail: string; item_type: number; sell_price: number; description: string; rarity?: number }
export interface Row { instance_id: number; item_id: number; item_num: number }
export interface Stack { item: number; total: number; rows: Row[] }

/** Spheres have their own screens; everything else owned shows in the box. */
export const inBox = (m: ItemMstRow | undefined) => m !== undefined && Number(m.item_type) !== 3 && Number(m.item_type) !== 6;

export function stacks(rows: Iterable<Row>, mst: ReadonlyMap<number, ItemMstRow>): Stack[] {
  const by = new Map<number, Stack>();
  for (const r of [...rows].sort((a, b) => a.instance_id - b.instance_id)) {
    if (r.item_num <= 0 || !inBox(mst.get(r.item_id))) continue;
    const s = by.get(r.item_id) ?? { item: r.item_id, total: 0, rows: [] };
    s.total += r.item_num;
    s.rows.push(r);
    by.set(r.item_id, s);
  }
  return [...by.values()].sort((a, b) => a.item - b.item);
}

export const clampCount = (n: number, stack: Stack) => Math.max(0, Math.min(stack.total, Math.floor(Number.isFinite(n) ? n : 0)));
export const sellTotal = (marks: ReadonlyMap<number, number>, mst: ReadonlyMap<number, ItemMstRow>) =>
  [...marks].reduce((t, [item, n]) => t + n * Number(mst.get(item)?.sell_price ?? 0), 0);

/** ItemSell entries: each marked item's count taken from its rows in id order. */
export function sellEntries(marks: ReadonlyMap<number, number>, all: readonly Stack[]) {
  const out: { instance_id: number; item_num: number }[] = [];
  for (const s of all) {
    let left = Math.min(marks.get(s.item) ?? 0, s.total);
    for (const r of s.rows) {
      if (left <= 0) break;
      const n = Math.min(left, r.item_num);
      out.push({ instance_id: r.instance_id, item_num: n });
      left -= n;
    }
  }
  return out;
}

// ---- locks (ItemFavorite): locked rows cannot be sold; the lock is set per stack (all of an item's rows) ----
export const lockedItems = (rows: Iterable<Row>, locked: ReadonlySet<number>) => new Set([...rows].filter(r => locked.has(r.instance_id)).map(r => r.item_id));
/** Stacks made only of rows that may be sold. */
export const sellable = (rows: Iterable<Row>, mst: ReadonlyMap<number, ItemMstRow>, locked: ReadonlySet<number>) =>
  stacks([...rows].filter(r => !locked.has(r.instance_id)), mst);
/** The complete lock set after locking / unlocking every row of one item. */
export function toggleLock(rows: Iterable<Row>, locked: ReadonlySet<number>, item: number): { instance_id: number; favorite: number }[] {
  const mine = [...rows].filter(r => r.item_id === item).map(r => r.instance_id);
  const next = new Set(locked);
  const lock = !mine.every(id => locked.has(id));
  for (const id of mine) { if (lock) next.add(id); else next.delete(id); }
  return [...next].sort((a, b) => a - b).map(instance_id => ({ instance_id, favorite: 1 }));
}
