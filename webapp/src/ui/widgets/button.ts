// Buttons on original art (ui/img.ts button / labeledButton), sized to their art and centred in a
// layout box that stays the hit area. Without art they draw a documented fallback rectangle.
import { el } from '../stage.ts';
import { button as artImageButton, labeledButton } from '../img.ts';
import { centerIn, relativeTo, type Rect } from './geometry.ts';

export interface ButtonArt {
  /** Plate image base path ('…1.png' normal, '…2.png' pressed unless `suffix` says otherwise). */
  base?: string;
  /** Label overlay base path with the same 1/2 states (composite buttons). */
  label?: string;
  /** Art size in stage px (2x art at half size); defaults to the full box. */
  size?: { w: number; h: number };
  suffix?: [string, string];
  /** Fallback text when there is no art (a plain rectangle, our own design). */
  text?: string;
}

export interface ButtonHandle {
  readonly el: HTMLElement;
  setDisabled(disabled: boolean): void;
}

// Shared sizes of the common plates at stage scale (204x84 art -> 102x42).
export const PLATE = {
  subM: { w: 102, h: 42 },
  subS: { w: 94, h: 32 },
  square2: { w: 52.5, h: 41.5 },
} as const;

/**
 * A tappable box. If `onTap` returns a promise the button stays disabled until it settles, so a
 * request is submitted once per tap.
 */
export function artButton(parent: HTMLElement, box: Rect, art: ButtonArt, onTap: () => void | Promise<unknown>): ButtonHandle {
  const wrap = el('div', { x: box.x, y: box.y, w: box.w, h: box.h }, parent);
  wrap.className = 'btn';
  wrap.setAttribute('role', 'button');
  const a = relativeTo(centerIn(box, art.size?.w ?? box.w, art.size?.h ?? box.h), box);
  const noop = () => {};
  if (art.base && art.label) {
    labeledButton(wrap, art.base, art.label, a, noop);
  } else if (art.base) {
    artImageButton(wrap, art.base, a, noop, art.suffix);
  } else {
    const r = el('div', {
      x: a.x, y: a.y, w: a.w, h: a.h, lineHeight: `${a.h}px`, textAlign: 'center', fontSize: '11px',
      background: 'linear-gradient(#5a4a2a, #2a2010)', border: '1px solid #c9a44a', borderRadius: '4px', boxSizing: 'border-box',
    }, wrap);
    r.className = 'label';
    r.textContent = art.text ?? '';
  }
  if (art.text) wrap.setAttribute('aria-label', art.text);
  let disabled = false;
  let busy = false;
  const sync = () => {
    const off = disabled || busy;
    wrap.style.pointerEvents = off ? 'none' : '';
    wrap.style.filter = disabled ? 'grayscale(1) brightness(0.6)' : '';
    wrap.setAttribute('aria-disabled', String(off));
  };
  wrap.onclick = () => {
    if (disabled || busy) return;
    const r = onTap();
    if (r && typeof (r as Promise<unknown>).finally === 'function') {
      busy = true;
      sync();
      void (r as Promise<unknown>).catch(() => {}).finally(() => { busy = false; sync(); });
    }
  };
  return {
    el: wrap,
    setDisabled(d) { disabled = d; sync(); },
  };
}
