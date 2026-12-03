// BoundLayout (docs/ARCHITECTURE_PLAN.md §2): widgets placed by layout id, so a scene never
// computes stage coordinates by hand. Every lookup goes through Layout, which throws with the CSV
// name when an id (or an explicit duplicate occurrence) is missing.
import type { Layout, LayoutItem } from '../layoutCsv.ts';
import type { Align } from '../bmfont.ts';
import { artButton, type ButtonArt, type ButtonHandle } from './button.ts';
import { textLabel, bitmapLabel, type TextHandle, type TextStyle } from './label.ts';
import { scrollList, type ListHandle, type ListOptions } from './list.ts';
import { windowPanel, type WindowHandle } from './window.ts';
import type { Rect } from './geometry.ts';

/** A layout id, or [id, occurrence] for ids that appear more than once in the CSV. */
export type LayoutRef = string | readonly [id: string, occurrence: number];

export interface BoundLayout {
  readonly layout: Layout;
  readonly root: HTMLElement;
  box(ref: LayoutRef): LayoutItem;
  button(ref: LayoutRef, art: ButtonArt, onTap: () => void | Promise<unknown>): ButtonHandle;
  text(ref: LayoutRef, text: string, style?: TextStyle): TextHandle;
  number(ref: LayoutRef, font: string, value: string | number, align?: Align): TextHandle<HTMLCanvasElement>;
  list<T>(ref: LayoutRef, rows: readonly T[], renderRow: (row: T, index: number, cell: Rect) => HTMLElement, opts?: ListOptions): ListHandle<T>;
  window(ref: LayoutRef, opts?: { title?: string; padding?: number }): WindowHandle;
}

export function bindLayout(layout: Layout, root: HTMLElement): BoundLayout {
  const box = (ref: LayoutRef) => (typeof ref === 'string' ? layout.get(ref) : layout.nth(ref[0], ref[1]));
  return {
    layout,
    root,
    box,
    button: (ref, art, onTap) => artButton(root, box(ref), art, onTap),
    text: (ref, text, style) => textLabel(root, box(ref), text, style),
    number: (ref, font, value, align) => bitmapLabel(root, box(ref), font, value, align),
    list: (ref, rows, renderRow, opts) => scrollList(root, box(ref), rows, renderRow, opts),
    window: (ref, opts) => windowPanel(root, box(ref), opts),
  };
}
