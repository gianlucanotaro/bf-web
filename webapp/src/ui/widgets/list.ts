// Scrollable list/grid in a layout box (scroll_area / clip_area ids). Row spacing comes from one
// GridSpec; the router saves and restores the scroll offset of this element across push/pop.
import { el } from '../stage.ts';
import { gridCell, gridHeight, type GridSpec, type Rect } from './geometry.ts';

export interface ListOptions extends Partial<GridSpec> {
  /** Cell size; defaults to the full width for a vertical list and `pitchY` high. */
  cellW?: number;
  cellH?: number;
  /** Scroll axis (horizontal lists page sideways, as Home's windows do). */
  axis?: 'y' | 'x';
}

export interface ListHandle<T> {
  readonly el: HTMLElement;
  /** Re-render rows in place, keeping the scroll offset. */
  update(rows: readonly T[]): void;
}

export function scrollList<T>(
  parent: HTMLElement, box: Rect, rows: readonly T[],
  renderRow: (row: T, index: number, cell: Rect) => HTMLElement, opts: ListOptions = {},
): ListHandle<T> {
  const axis = opts.axis ?? 'y';
  const g: GridSpec = {
    cols: opts.cols ?? 1,
    pitchX: opts.pitchX ?? box.w,
    pitchY: opts.pitchY ?? 40,
    x0: opts.x0, y0: opts.y0,
  };
  const cellW = opts.cellW ?? (g.cols === 1 ? box.w : g.pitchX);
  const cellH = opts.cellH ?? g.pitchY;
  const scroller = el('div', {
    x: box.x, y: box.y, w: box.w, h: box.h,
    overflowX: axis === 'x' ? 'auto' : 'hidden', overflowY: axis === 'y' ? 'auto' : 'hidden',
    scrollbarWidth: 'none', overscrollBehavior: 'contain',
  }, parent);
  const content = el('div', { x: 0, y: 0 }, scroller);
  const render = (list: readonly T[]) => {
    content.replaceChildren();
    list.forEach((row, i) => {
      // Horizontal lists lay cells out along x: swap the grid axes.
      const p = gridCell(i, g);
      const at = axis === 'x' ? { x: p.y, y: p.x } : p;
      const cell = { x: at.x, y: at.y, w: cellW, h: cellH };
      const wrap = el('div', { ...cell }, content);
      wrap.appendChild(renderRow(row, i, { x: 0, y: 0, w: cellW, h: cellH }));
    });
    const extent = gridHeight(list.length, g, axis === 'x' ? cellW : cellH);
    if (axis === 'x') {
      content.style.width = `${extent}px`;
      content.style.height = `${box.h}px`;
    } else {
      content.style.width = `${box.w}px`;
      content.style.height = `${extent}px`;
    }
  };
  render(rows);
  return {
    el: scroller,
    update(list) {
      const { scrollLeft, scrollTop } = scroller;
      render(list);
      scroller.scrollTo(scrollLeft, scrollTop);
    },
  };
}
