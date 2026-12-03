// Unit and item icons as in the unit list: thumbnail + rarity frame (common/item_frame_<0..7>.png),
// element mark overhanging the top-left corner, level in num16_s_font. `unitFigure` wraps the
// animated unitView canvas and ties it to a scene signal.
import { el } from '../stage.ts';
import { img, elementMark } from '../img.ts';
import { unitView, type UnitViewOptions } from '../unitView.ts';
import { bitmapLabel, textLabel } from './label.ts';
import type { Rect } from './geometry.ts';

const frameFor = (rarity: number) => `common/item_frame_${Math.min(7, Math.max(0, rarity - 1))}.png`;

export interface UnitIconData { unitId: number; rarity?: number; element?: number; level?: number }

export function unitIcon(parent: HTMLElement | undefined, box: Rect, u: UnitIconData): HTMLElement {
  const c = el('div', { x: box.x, y: box.y, w: box.w, h: box.h }, parent);
  img(c, `unit/img/unit_ills_thum_${u.unitId}.png`, { x: 0, y: 0, w: box.w, h: box.h });
  img(c, frameFor(u.rarity ?? 1), { x: 0, y: 0, w: box.w, h: box.h });
  if (u.element) elementMark(c, u.element, { x: -2, y: -2, w: 14, h: 14 });
  if (u.level !== undefined) bitmapLabel(c, { x: 0, y: box.h - 2, w: box.w, h: 10 }, 'num16_s_font', u.level, 'center');
  return c;
}

export interface ItemIconData { itemId: number; rarity?: number; count?: number }

export function itemIcon(parent: HTMLElement, box: Rect, it: ItemIconData): HTMLElement {
  const c = el('div', { x: box.x, y: box.y, w: box.w, h: box.h }, parent);
  img(c, 'common/item_frame_bg.png', { x: 0, y: 0, w: box.w, h: box.h });
  // item_thum art is 98px inside the 102px frame.
  const k = box.w / 51;
  img(c, `item/item_thum_${it.itemId}.png`, { x: 2 * k, y: 2 * k, w: 49 * k, h: 49 * k });
  if (it.rarity) img(c, frameFor(it.rarity), { x: 0, y: 0, w: box.w, h: box.h });
  if (it.count !== undefined) textLabel(c, { x: 0, y: box.h - 12, w: box.w - 2, h: 12 }, `×${it.count}`, { size: 10, align: 'right' });
  return c;
}

/** An animated unit, stopped when `signal` aborts (pass the scene's ctx.signal). */
export function unitFigure(parent: HTMLElement, box: Rect, unitId: number, opts: Omit<UnitViewOptions, 'w' | 'h'> = {}): HTMLCanvasElement {
  const c = unitView(unitId, { ...opts, w: box.w, h: box.h });
  Object.assign(c.style, { position: 'absolute', left: `${box.x}px`, top: `${box.y}px` });
  parent.appendChild(c);
  return c;
}
