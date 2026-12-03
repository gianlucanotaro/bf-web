// Text widgets: outlined game-font labels (ui/img.ts label) and bitmap-font numbers
// (ui/bmfont.ts bitmapText). Both can be updated in place.
import { label } from '../img.ts';
import { bitmapText, type Align } from '../bmfont.ts';
import type { Rect } from './geometry.ts';

export interface TextHandle<E extends HTMLElement = HTMLElement> {
  readonly el: E;
  set(text: string): void;
}

export interface TextStyle { size?: number; color?: string; align?: Align; wrap?: boolean }

/** Outlined text in a box. Font size defaults to the layout font (`font` column) or 11px. */
export function textLabel(parent: HTMLElement, box: Rect & { font?: number }, text: string, style: TextStyle = {}): TextHandle {
  const size = style.size ?? (box.font ? box.font : 11);
  const d = label(parent, text, { ...box, size, color: style.color, align: style.align });
  if (style.wrap) {
    d.classList.add('wrap');
    d.style.lineHeight = '1.3';
  }
  return { el: d, set: (t) => { d.textContent = t; } };
}

/** Numbers in an original bitmap font (num16_font, num32_font, num16_s_font, …). */
export function bitmapLabel(parent: HTMLElement, box: Rect, font: string, text: string | number, align: Align = 'right'): TextHandle<HTMLCanvasElement> {
  const t = bitmapText(parent, font, String(text), box, align);
  return { el: t.el, set: (v) => t.set(String(v)) };
}
