// The unit lists' Sort / Filter state and panel (the sort_btn on UnitListScene, UnitSellTopScene2 and the
// fusion/evolution pickers). One state is shared by every list, like the original's saved sort setting.
// The logic is sortFilter.ts; this file is the panel and the glue.
import type { UserUnitInfo } from '../../api/generated.ts';
import type { Store } from '../../game/store.ts';
import { elementMark, windowFrame } from '../../ui/img.ts';
import { el } from '../../ui/stage.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { favoriteIds, squadMembers } from '../unitSets.ts';
import { filterUnits, SORT_MODES, sortUnits, type SortDirection, type SortMode } from './sortFilter.ts';

interface Row { element?: number; rarity: number; cost?: number; disp_order?: number }

export const unitView: { mode: SortMode; direction: SortDirection; elements: Set<number>; hideFavourites: boolean; hideSquad: boolean } = {
  mode: 'recent', direction: 'desc', elements: new Set(), hideFavourites: false, hideSquad: false,
};

/** The roster as the lists should show it: filtered, then sorted. */
export function viewUnits(store: Store, mst: ReadonlyMap<number, Row>, units = [...store.get('units').values()]): UserUnitInfo[] {
  const filtered = filterUnits(units, mst, {
    elements: unitView.elements, hideFavourites: unitView.hideFavourites, hideNormalSquad: unitView.hideSquad,
  }, { favourites: favoriteIds(store), normalSquad: squadMembers(store) });
  return sortUnits(filtered, mst, unitView.mode, unitView.direction);
}

/** Sort / Filter panel over the current scene. `onChange` runs after every change. */
export function openSortFilter(root: HTMLElement, onChange: () => void): void {
  const dim = el('div', { x: 0, y: 0, w: 320, h: 568, zIndex: '30', background: 'rgba(0,0,0,0.6)' }, root);
  windowFrame(dim, { x: 14, y: 90, w: 292, h: 340 });
  const chip = (parent: HTMLElement, x: number, y: number, w: number, label: string, on: boolean, tap: () => void) => {
    const b = el('div', { x, y, w, h: 22 }, parent);
    Object.assign(b.style, { background: on ? 'rgba(60,110,200,0.9)' : 'rgba(20,16,8,0.85)', border: '1px solid #c9a44a', borderRadius: '3px', boxSizing: 'border-box', cursor: 'pointer' });
    b.setAttribute('role', 'button');
    b.setAttribute('aria-label', label);
    textLabel(b, { x: 0, y: 4, w, h: 14 }, label, { size: 9, align: 'center' }).el.style.pointerEvents = 'none';
    b.onclick = tap;
    return b;
  };
  const render = () => {
    dim.replaceChildren();
    windowFrame(dim, { x: 14, y: 90, w: 292, h: 340 });
    textLabel(dim, { x: 14, y: 100, w: 292, h: 16 }, 'Sort and Filter', { size: 12, align: 'center' });
    Object.entries(SORT_MODES).forEach(([mode, name], i) => {
      chip(dim, 24 + (i % 2) * 138, 124 + Math.floor(i / 2) * 26, 130, name, unitView.mode === mode, () => {
        if (unitView.mode === mode) unitView.direction = unitView.direction === 'asc' ? 'desc' : 'asc';
        else { unitView.mode = mode as SortMode; unitView.direction = 'desc'; }
        onChange(); render();
      });
    });
    chip(dim, 24, 262, 268, unitView.direction === 'asc' ? 'Order: ascending (tap to flip)' : 'Order: descending (tap to flip)', false, () => {
      unitView.direction = unitView.direction === 'asc' ? 'desc' : 'asc';
      onChange(); render();
    });
    textLabel(dim, { x: 24, y: 292, w: 100, h: 12 }, 'Element', { size: 9 });
    for (let e = 1; e <= 6; e++) {
      const on = unitView.elements.has(e);
      const cell = el('div', { x: 24 + (e - 1) * 44, y: 306, w: 36, h: 30 }, dim);
      Object.assign(cell.style, { border: `1px solid ${on ? '#ffe060' : '#5a4a2a'}`, borderRadius: '3px', boxSizing: 'border-box', background: on ? 'rgba(60,110,200,0.7)' : 'rgba(0,0,0,0.4)', cursor: 'pointer' });
      cell.setAttribute('role', 'button');
      cell.setAttribute('aria-label', `Element ${e}`);
      elementMark(cell, e, { x: 5, y: 2, w: 26, h: 26 }).style.pointerEvents = 'none';
      cell.onclick = () => { if (on) unitView.elements.delete(e); else unitView.elements.add(e); onChange(); render(); };
    }
    chip(dim, 24, 344, 130, unitView.hideFavourites ? 'Hide favorites: on' : 'Hide favorites: off', unitView.hideFavourites, () => { unitView.hideFavourites = !unitView.hideFavourites; onChange(); render(); });
    chip(dim, 162, 344, 130, unitView.hideSquad ? 'Hide squad: on' : 'Hide squad: off', unitView.hideSquad, () => { unitView.hideSquad = !unitView.hideSquad; onChange(); render(); });
    chip(dim, 24, 384, 130, 'Reset', false, () => {
      Object.assign(unitView, { mode: 'recent', direction: 'desc', hideFavourites: false, hideSquad: false });
      unitView.elements.clear();
      onChange(); render();
    });
    chip(dim, 162, 384, 130, 'Close', false, () => dim.remove());
  };
  render();
}
