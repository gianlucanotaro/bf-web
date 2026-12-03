// Window panel: the 9-slice wide_use frame (ui/img.ts windowFrame) with an inset content area and
// an optional title line.
import { el } from '../stage.ts';
import { windowFrame } from '../img.ts';
import { textLabel } from './label.ts';
import type { Rect } from './geometry.ts';

export interface WindowHandle {
  readonly el: HTMLElement;
  /** Children are positioned relative to the inner area (box minus padding, minus title). */
  readonly content: HTMLElement;
  readonly inner: Rect;
}

export function windowPanel(parent: HTMLElement, box: Rect, opts: { title?: string; padding?: number } = {}): WindowHandle {
  const frame = windowFrame(parent, box);
  const pad = opts.padding ?? 10;
  let top = pad;
  if (opts.title) {
    textLabel(frame, { x: pad, y: pad, w: box.w - 2 * pad, h: 18 }, opts.title, { size: 13, align: 'center' });
    top += 22;
  }
  const inner = { x: pad, y: top, w: box.w - 2 * pad, h: Math.max(0, box.h - top - pad) };
  const content = el('div', { x: inner.x, y: inner.y, w: inner.w, h: inner.h }, frame);
  return { el: frame, content, inner };
}
