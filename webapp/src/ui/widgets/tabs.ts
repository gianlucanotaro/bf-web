// Tab strip on the common tab art (common/button/tab_m_btn1/2.png: 158x43 at 2x, `1` idle,
// `2` selected) with an outlined text label. Equal-width tabs across the box.
import { el } from '../stage.ts';
import { artUrl } from '../img.ts';
import { textLabel } from './label.ts';
import { splitColumns, relativeTo, type Rect } from './geometry.ts';

export interface TabSpec { id: string; text: string }
export interface TabsHandle {
  readonly el: HTMLElement;
  readonly selected: string;
  /** Select without firing onSelect (restoring saved state). */
  select(id: string): void;
}

export function tabs(
  parent: HTMLElement, box: Rect, specs: readonly TabSpec[],
  opts: { selected?: string; art?: string; onSelect(id: string): void },
): TabsHandle {
  const art = opts.art ?? 'common/button/tab_m_btn';
  const strip = el('div', { x: box.x, y: box.y, w: box.w, h: box.h }, parent);
  strip.setAttribute('role', 'tablist');
  let selected = opts.selected ?? specs[0]?.id ?? '';
  const imgs = splitColumns(box, specs.length).map((cell, i) => {
    const spec = specs[i]!;
    const r = relativeTo(cell, box);
    const t = el('div', { ...r }, strip);
    t.className = 'btn';
    t.setAttribute('role', 'tab');
    const bg = el('img', { x: 0, y: 0, w: r.w, h: r.h }, t);
    bg.draggable = false;
    textLabel(t, { x: 0, y: 0, w: r.w, h: r.h }, spec.text, { size: 11, align: 'center' });
    t.onclick = () => {
      if (spec.id === selected) return;
      handle.select(spec.id);
      opts.onSelect(spec.id);
    };
    return { id: spec.id, t, bg };
  });
  const sync = () => {
    for (const { id, t, bg } of imgs) {
      const on = id === selected;
      bg.src = artUrl(`${art}${on ? 2 : 1}.png`);
      t.setAttribute('aria-selected', String(on));
    }
  };
  const handle: TabsHandle = {
    el: strip,
    get selected() { return selected; },
    select(id) { selected = id; sync(); },
  };
  sync();
  return handle;
}
