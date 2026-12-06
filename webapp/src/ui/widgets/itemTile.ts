import { img } from '../img.ts';
import { el } from '../stage.ts';
import { textLabel } from './label.ts';

/** An item tile: the thumbnail on the standard frame, with a count in the corner. */
export function tile(parent: HTMLElement, box: { x: number; y: number; w: number; h: number }, thumbnail: string, count: number): HTMLElement {
  const c = el('div', { x: box.x, y: box.y, w: box.w, h: box.h }, parent);
  img(c, 'common/item_frame_bg.png', { x: 0, y: 0, w: box.w, h: box.h });
  img(c, `item/${thumbnail}`, { x: 1, y: 1, w: box.w - 2, h: box.h - 2 });
  img(c, 'common/item_frame_1.png', { x: 0, y: 0, w: box.w, h: box.h });
  textLabel(c, { x: 0, y: box.h - 12, w: box.w - 2, h: 12 }, `×${count}`, { size: 10, align: 'right' });
  return c;
}
