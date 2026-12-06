// Item Edit rules (ItemEdit handler + client MissionCheck/GameUtils::eqpItemFull): the bar has 5 slots, each holds one item
// kind up to ItemMst.max_equipped; items move between the warehouse and the bar, and the server takes growth from storage.
export const SLOTS = 5;
export interface Slot { item: number; count: number }
export interface Edit { slots: Slot[]; stock: Map<number, number> }
export type MaxOf = (item: number) => number;

const empty = (): Slot => ({ item: 0, count: 0 });

export function startEdit(bar: readonly { item_id: number; disp_order: number; item_num: number }[], warehouse: ReadonlyMap<number, number>): Edit {
  const slots = Array.from({ length: SLOTS }, empty);
  for (const b of bar) if (b.disp_order >= 0 && b.disp_order < SLOTS && b.item_id > 0 && b.item_num > 0) slots[b.disp_order] = { item: b.item_id, count: b.item_num };
  return { slots, stock: new Map(warehouse) };
}

const clone = (e: Edit): Edit => ({ slots: e.slots.map(s => ({ ...s })), stock: new Map(e.stock) });
const take = (e: Edit, item: number, n: number) => e.stock.set(item, (e.stock.get(item) ?? 0) - n);

/** Move an item from storage into its own slot (topping it up) or the first empty slot. */
/** How many of `item` an add would move (0 when it cannot be added). */
export function addable(edit: Edit, item: number, max: MaxOf): number {
  const have = edit.stock.get(item) ?? 0;
  const cap = max(item);
  if (have <= 0 || cap <= 0) return 0;
  const slot = edit.slots.find(s => s.item === item && s.count < cap) ?? edit.slots.find(s => s.item === 0);
  return slot ? Math.min(have, cap - (slot.item === item ? slot.count : 0)) : 0;
}

export function addItem(edit: Edit, item: number, max: MaxOf, want = Infinity): Edit {
  const e = clone(edit);
  const have = e.stock.get(item) ?? 0;
  const cap = max(item);
  if (have <= 0 || cap <= 0) return edit;
  const slot = e.slots.find(s => s.item === item && s.count < cap) ?? e.slots.find(s => s.item === 0);
  if (!slot) return edit;
  const n = Math.min(have, cap - (slot.item === item ? slot.count : 0), Math.max(1, Math.floor(want)));
  slot.item = item;
  slot.count += n;
  take(e, item, n);
  return e;
}

/** Return a whole slot to storage. */
export function removeSlot(edit: Edit, index: number): Edit {
  const s = edit.slots[index];
  if (!s || !s.item) return edit;
  const e = clone(edit);
  e.stock.set(s.item, (e.stock.get(s.item) ?? 0) + s.count);
  e.slots[index] = empty();
  return e;
}

export const resetEdit = (edit: Edit): Edit => edit.slots.reduce((e, _s, i) => removeSlot(e, i), edit);

/** Top every occupied slot up to its maximum from storage (the Full button). */
export function fillAll(edit: Edit, max: MaxOf): Edit {
  let e = edit;
  edit.slots.forEach(s => { if (s.item) e = addItem(e, s.item, max); });
  return e;
}

export const toRequest = (edit: Edit) =>
  edit.slots.flatMap((s, i) => (s.item && s.count > 0 ? [{ item_id: s.item, disp_order: i, item_num: s.count }] : []));

export const changed = (edit: Edit, bar: readonly { item_id: number; disp_order: number; item_num: number }[]) =>
  JSON.stringify(toRequest(edit)) !== JSON.stringify(bar.filter(b => b.item_num > 0).map(b => ({ item_id: b.item_id, disp_order: b.disp_order, item_num: b.item_num })).sort((a, b) => a.disp_order - b.disp_order));
