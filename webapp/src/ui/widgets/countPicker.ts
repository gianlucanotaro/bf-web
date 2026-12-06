// Count picker (layout_item_sell_select_cnt.csv / layout_item_edit_select_cnt.csv): the item on top, a draggable slider on the
// original slider art (common/slider/*), min / max labels, the chosen count and a decision button. Resolves with the count,
// or undefined when dismissed.
import { imageAsset } from '../chromeAssets.ts';
import { img } from '../img.ts';
import { el } from '../stage.ts';
import { artButton } from './button.ts';
import { tile } from './itemTile.ts';
import { textLabel } from './label.ts';

export const countPickerAssets = ['base', 'frame', 'gauge', 'handle'].map(n => imageAsset(`common/slider/slider_${n}.png`));

export interface CountPickerOptions {
  name: string; description?: string; thumbnail: string; owned: number;
  min?: number; max: number; value?: number; unit?: string; okLabel?: string;
  /** Extra line under the count (a price total, a karma cost). */
  detail?: (n: number) => string;
  signal?: AbortSignal;
}

export function pickCount(parent: HTMLElement, o: CountPickerOptions): Promise<number | undefined> {
  const min = o.min ?? 1, max = Math.max(min, o.max);
  let n = Math.min(max, Math.max(min, Math.floor(o.value ?? min)));
  return new Promise(resolve => {
    const dim = el('div', { x: 0, y: 0, w: 320, h: 568, zIndex: '40', background: 'rgba(0,0,0,0.65)' }, parent);
    const done = (v: number | undefined) => { dim.remove(); resolve(v); };
    o.signal?.addEventListener('abort', () => done(undefined), { once: true });
    const g = el('div', { x: 0, y: 44, w: 320, h: 524 }, dim); // below the header band
    dim.addEventListener('click', e => { if (e.target === dim || e.target === g) done(undefined); });
    // Item header (layout item_frame row), then the slider frame at design (16,372)/2.
    tile(g, { x: 10, y: 120, w: 51, h: 51 }, o.thumbnail, o.owned);
    textLabel(g, { x: 69, y: 120, w: 240, h: 15 }, o.name, { size: 12 });
    if (o.description) textLabel(g, { x: 69, y: 138, w: 240, h: 34 }, o.description, { size: 9, wrap: true });
    img(g, 'common/slider/slider_frame.png', { x: 8, y: 186, w: 305.5, h: 152.5 });
    textLabel(g, { x: 37.5, y: 196, w: 245, h: 22 }, `Owned ${o.owned}`, { size: 11, align: 'center' });
    const count = textLabel(g, { x: 107.5, y: 252, w: 105, h: 26 }, '', { size: 18, align: 'center' });
    textLabel(g, { x: 29.5, y: 262, w: 54, h: 18 }, String(min), { size: 12, align: 'center' });
    textLabel(g, { x: 238, y: 262, w: 54, h: 18 }, String(max), { size: 12, align: 'center' });
    const detail = textLabel(g, { x: 20, y: 286, w: 280, h: 14 }, '', { size: 10, align: 'center' });
    const sw = 241.5, sx = 39.5, sy = 300;
    img(g, 'common/slider/slider_base.png', { x: sx, y: sy, w: sw, h: 18.5 });
    const gauge = el('div', { x: sx + 4, y: sy + 2.5, w: 0, h: 13.5, overflow: 'hidden' }, g);
    img(gauge, 'common/slider/slider_gauge.png', { x: 0, y: 0, w: 236.5, h: 13.5 });
    const handle = img(g, 'common/slider/slider_handle.png', { x: sx, y: sy - 8.5, w: 35.5, h: 35.5 });
    const draw = () => {
      const t = max === min ? 1 : (n - min) / (max - min);
      gauge.style.width = `${236.5 * t}px`;
      handle.style.left = `${sx - 17.75 + sw * t}px`;
      count.set(`${n}${o.unit ?? ''}`);
      detail.set(o.detail?.(n) ?? '');
    };
    const setFrom = (clientX: number) => {
      const r = dim.getBoundingClientRect();
      const x = (clientX - r.left) * (320 / r.width);
      const t = Math.min(1, Math.max(0, (x - sx) / sw));
      n = min + Math.round(t * (max - min));
      draw();
    };
    const hit = el('div', { x: sx - 18, y: sy - 10, w: sw + 36, h: 40 }, g);
    hit.style.touchAction = 'none';
    hit.onpointerdown = e => { hit.setPointerCapture(e.pointerId); setFrom(e.clientX); };
    hit.onpointermove = e => { if (hit.hasPointerCapture(e.pointerId)) setFrom(e.clientX); };
    const step = (x: number, label: string, f: () => number) => {
      const b = el('div', { x, y: 306, w: 30, h: 30 }, g);
      Object.assign(b.style, { cursor: 'pointer' });
      b.setAttribute('role', 'button');
      b.setAttribute('aria-label', label);
      b.onclick = () => { n = Math.min(max, Math.max(min, f())); draw(); };
      return b;
    };
    step(0, 'less', () => n - 1); step(290, 'more', () => n + 1); // invisible fine-step zones beside the slider ends
    artButton(g, { x: 109, y: 348, w: 102, h: 42 }, { text: o.okLabel ?? 'OK' }, () => done(n));
    draw();
  });
}
