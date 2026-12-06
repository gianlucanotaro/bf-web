// Sort / filter for the item lists (Item Box, Item Sell, Item Edit's stored list): one shared state, kept across scenes.
import { applySortFilter, type FilterGroup, type SortFilterState, type SortKey } from '../../ui/widgets/sortFilterModel.ts';
import { img, windowFrame } from '../../ui/img.ts';
import { el } from '../../ui/stage.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import type { ItemMstRow, Stack } from './viewModel.ts';

type Mst = ReadonlyMap<number, ItemMstRow>;
const m = (mst: Mst, s: Stack) => mst.get(s.item);

export const itemSortKeys = (mst: Mst): SortKey<Stack>[] => [
  { id: 'id', compare: (a, b) => a.item - b.item },
  { id: 'name', compare: (a, b) => (m(mst, a)?.name ?? '').localeCompare(m(mst, b)?.name ?? '') },
  { id: 'rarity', compare: (a, b) => Number(m(mst, a)?.rarity ?? 0) - Number(m(mst, b)?.rarity ?? 0) },
  { id: 'count', compare: (a, b) => a.total - b.total },
  { id: 'price', compare: (a, b) => Number(m(mst, a)?.sell_price ?? 0) - Number(m(mst, b)?.sell_price ?? 0) },
];
export const SORT_NAMES: Record<string, string> = { id: 'Default', name: 'Name', rarity: 'Rarity', count: 'Quantity', price: 'Sell price' };

/** item_type: 1 = battle / consumable items, 2 = materials, anything else is "other". */
export const itemFilterGroups = (mst: Mst): FilterGroup<Stack>[] => [{
  id: 'kind',
  options: [
    { id: 'battle', test: s => Number(m(mst, s)?.item_type) === 1 },
    { id: 'material', test: s => Number(m(mst, s)?.item_type) === 2 },
    { id: 'other', test: s => ![1, 2].includes(Number(m(mst, s)?.item_type)) },
  ],
}];
export const KIND_NAMES: Record<string, string> = { battle: 'Battle items', material: 'Materials', other: 'Other' };

export const itemView: { state: SortFilterState } = { state: { sort: 'id', descending: false, filters: {} } };

export const viewStacks = (stacks: readonly Stack[], mst: Mst): Stack[] => applySortFilter(stacks, itemSortKeys(mst), itemFilterGroups(mst), itemView.state);

/** The Sort and Filter panel (our own layout: the original uses per-list filter scenes with per-filter art). */
export function openItemSortFilter(root: HTMLElement, onChange: () => void): void {
  const dim = el('div', { x: 0, y: 0, w: 320, h: 568, zIndex: '30', background: 'rgba(0,0,0,0.6)' }, root);
  dim.addEventListener('click', e => { if (e.target === dim) dim.remove(); });
  const chip = (parent: HTMLElement, x: number, y: number, w: number, label: string, on: boolean, tap: () => void) => {
    const b = el('div', { x, y, w, h: 22 }, parent);
    Object.assign(b.style, { background: on ? 'rgba(60,110,200,0.9)' : 'rgba(20,16,8,0.85)', border: '1px solid #c9a44a', borderRadius: '3px', boxSizing: 'border-box', cursor: 'pointer' });
    b.setAttribute('role', 'button');
    b.setAttribute('aria-label', label);
    textLabel(b, { x: 0, y: 4, w, h: 14 }, label, { size: 9, align: 'center' }).el.style.pointerEvents = 'none';
    b.onclick = tap;
  };
  const render = () => {
    dim.replaceChildren();
    windowFrame(dim, { x: 14, y: 130, w: 292, h: 260 });
    textLabel(dim, { x: 14, y: 140, w: 292, h: 16 }, 'Sort and Filter', { size: 12, align: 'center' });
    const s = itemView.state;
    Object.entries(SORT_NAMES).forEach(([id, name], i) => chip(dim, 24 + (i % 2) * 138, 164 + Math.floor(i / 2) * 26, 130, name, s.sort === id, () => {
      itemView.state = s.sort === id ? { ...s, descending: !s.descending } : { ...s, sort: id, descending: id !== 'name' && id !== 'id' };
      onChange(); render();
    }));
    chip(dim, 24, 244, 268, s.descending ? 'Order: descending (tap to flip)' : 'Order: ascending (tap to flip)', false, () => { itemView.state = { ...s, descending: !s.descending }; onChange(); render(); });
    textLabel(dim, { x: 24, y: 276, w: 100, h: 12 }, 'Show', { size: 9 });
    Object.entries(KIND_NAMES).forEach(([id, name], i) => {
      const on = (s.filters.kind ?? []).includes(id);
      chip(dim, 24 + i * 92, 292, 86, name, on, () => {
        const cur = s.filters.kind ?? [];
        itemView.state = { ...s, filters: { ...s.filters, kind: on ? cur.filter(k => k !== id) : [...cur, id] } };
        onChange(); render();
      });
    });
    chip(dim, 24, 326, 130, 'Reset', false, () => { itemView.state = { sort: 'id', descending: false, filters: {} }; onChange(); render(); });
    chip(dim, 162, 326, 130, 'Close', false, () => dim.remove());
  };
  render();
  void img;
}
