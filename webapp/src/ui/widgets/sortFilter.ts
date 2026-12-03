// Sort/filter panel primitives bound to the original filter layouts (layout_unit_filter.csv and
// siblings: sort_btn / filter_btn header tabs, *_btn toggles). The header uses the sort/ art
// (sort_header_tab_base.png; sort_header_tab1_* = Sort, tab2_* = Filter; `_1` idle, `_2` chosen).
// Toggle art differs per filter and is not mapped yet, so toggles draw a documented fallback
// rectangle (our own design) that shows the selected state.
import { el } from '../stage.ts';
import { img, artUrl } from '../img.ts';
import { textLabel } from './label.ts';
import type { Rect } from './geometry.ts';
import { toggleFilter, type SortFilterState } from './sortFilterModel.ts';
import type { Layout } from '../layoutCsv.ts';

export * from './sortFilterModel.ts';

export type SortFilterMode = 'sort' | 'filter';

/** The Sort / Filter header tabs over sort_header_tab_base.png. */
export function sortFilterHeader(
  parent: HTMLElement, layout: Layout, mode: SortFilterMode, onMode: (mode: SortFilterMode) => void,
): { el: HTMLElement; set(mode: SortFilterMode): void } {
  const base = layout.get('sub_header');
  const wrap = el('div', { x: 0, y: 0, w: 320, h: 568, pointerEvents: 'none' }, parent);
  img(wrap, 'sort/sort_header_tab_base.png', base);
  const tabs = ([['sort', 'sort_btn', 1], ['filter', 'filter_btn', 2]] as const).map(([m, id, n]) => {
    const b = layout.get(id);
    const i = img(wrap, `sort/sort_header_tab${n}_1.png`, b);
    i.className = 'btn';
    i.style.pointerEvents = 'auto';
    i.onclick = () => { if (mode !== m) { set(m); onMode(m); } };
    return { m, i, n };
  });
  function set(m: SortFilterMode) {
    mode = m;
    for (const t of tabs) t.i.src = artUrl(`sort/sort_header_tab${t.n}_${t.m === mode ? 2 : 1}.png`);
  }
  set(mode);
  return { el: wrap, set };
}

export interface ToggleHandle { readonly el: HTMLElement; set(on: boolean): void }

/** An on/off toggle in a layout box (fallback rectangle with text). */
export function toggleButton(parent: HTMLElement, box: Rect, text: string, on: boolean, onChange: (on: boolean) => void): ToggleHandle {
  const t = el('div', {
    x: box.x + 2, y: box.y + 2, w: box.w - 4, h: box.h - 4, borderRadius: '4px', boxSizing: 'border-box',
  }, parent);
  t.className = 'btn';
  t.setAttribute('role', 'switch');
  textLabel(t, { x: 0, y: 0, w: box.w - 4, h: box.h - 4 }, text, { size: 10, align: 'center' });
  const set = (v: boolean) => {
    on = v;
    t.style.background = on ? 'rgba(230, 190, 80, 0.85)' : 'rgba(30, 25, 15, 0.8)';
    t.style.border = `1px solid ${on ? '#fff3c0' : '#7a6530'}`;
    t.setAttribute('aria-checked', String(on));
  };
  t.onclick = () => { set(!on); onChange(on); };
  set(on);
  return { el: t, set };
}

/**
 * Toggles for one filter group, each bound to a layout id (e.g. element_1_btn … element_6_btn).
 * Returns a sync function to re-render from a new state.
 */
export function filterGroupToggles(
  parent: HTMLElement, layout: Layout, group: string, options: readonly { id: string; layoutId: string; text: string }[],
  getState: () => SortFilterState, setState: (s: SortFilterState) => void,
): () => void {
  const handles = options.map((o) => ({
    o,
    h: toggleButton(parent, layout.get(o.layoutId), o.text, (getState().filters[group] ?? []).includes(o.id), () => {
      setState(toggleFilter(getState(), group, o.id));
      sync();
    }),
  }));
  function sync() {
    const chosen = getState().filters[group] ?? [];
    for (const { o, h } of handles) h.set(chosen.includes(o.id));
  }
  return sync;
}
