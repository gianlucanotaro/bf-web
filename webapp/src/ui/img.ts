// Original-art helpers: images at half size (art is 2x), sub-rectangles of sheets,
// two-state buttons (…1.png / …2.png pressed), 9-slice windows (content/wide_use/).
import { el } from './stage.ts';
import { contentUrl } from './paths.ts';

export interface Box { x: number; y: number; w?: number; h?: number }

/** URL of an art path: under /content/ unless it already starts with '/' (e.g. /apk/...). */
export const artUrl = (path: string) => (path.startsWith('/') ? path : contentUrl(path));

/** <img> of a content file (path under /content/ unless it starts with '/'). Size defaults to natural/2. */
export function img(parent: HTMLElement, path: string, b: Box): HTMLImageElement {
  const i = el('img', { x: b.x, y: b.y, w: b.w, h: b.h }, parent);
  i.src = artUrl(path);
  i.draggable = false;
  if (b.w === undefined || b.h === undefined) {
    i.addEventListener('load', () => {
      if (b.w === undefined) i.style.width = `${i.naturalWidth / 2}px`;
      if (b.h === undefined) i.style.height = `${i.naturalHeight / 2}px`;
    }, { once: true });
  }
  return i;
}

const sizes = new Map<string, Promise<[number, number]>>();
function naturalSize(url: string): Promise<[number, number]> {
  let p = sizes.get(url);
  if (!p) {
    p = new Promise((res) => { const i = new Image(); i.onload = () => res([i.naturalWidth, i.naturalHeight]); i.onerror = () => res([0, 0]); i.src = url; });
    sizes.set(url, p);
  }
  return p;
}

/** A sub-rectangle (sheet pixels) of an image, drawn at half size at x,y (optionally stretched to w). */
export function sprite(parent: HTMLElement, path: string, src: { x: number; y: number; w: number; h: number }, b: Box): HTMLElement {
  const url = artUrl(path);
  const d = el('div', { x: b.x, y: b.y, w: b.w ?? src.w / 2, h: b.h ?? src.h / 2, backgroundImage: `url("${url}")`, backgroundRepeat: 'no-repeat' }, parent);
  naturalSize(url).then(([nw, nh]) => {
    const sx = (b.w ?? src.w / 2) / src.w;
    const sy = (b.h ?? src.h / 2) / src.h;
    d.style.backgroundSize = `${nw * sx}px ${nh * sy}px`;
    d.style.backgroundPosition = `${-src.x * sx}px ${-src.y * sy}px`;
  });
  return d;
}

/** Two-state button: `base` + '1.png' normal, '2.png' pressed (the original naming). */
export function button(parent: HTMLElement, base: string, b: Box, onClick: () => void, suffix: [string, string] = ['1.png', '2.png']): HTMLImageElement {
  const i = img(parent, base + suffix[0], b);
  i.className = 'btn';
  const up = i.src;
  const down = artUrl(base) + suffix[1];
  i.onpointerdown = () => { i.src = down; };
  i.onpointerup = i.onpointerleave = () => { i.src = up; };
  i.onclick = onClick;
  return i;
}

/** Composite button like the original: base plate + text label overlay, each with 1/2 (pressed) states. */
export function labeledButton(parent: HTMLElement, base: string, labelPath: string, b: Box & { w: number; h: number }, onClick: () => void): HTMLElement {
  const wrap = el('div', { x: b.x, y: b.y, w: b.w, h: b.h }, parent);
  wrap.className = 'btn';
  const u = artUrl;
  const bi = img(wrap, `${base}1.png`, { x: 0, y: 0, w: b.w, h: b.h });
  const li = img(wrap, `${labelPath}1.png`, { x: 0, y: 0, w: b.w, h: b.h });
  wrap.onpointerdown = () => { bi.src = u(`${base}2.png`); li.src = u(`${labelPath}2.png`); };
  wrap.onpointerup = wrap.onpointerleave = () => { bi.src = u(`${base}1.png`); li.src = u(`${labelPath}1.png`); };
  wrap.onclick = onClick;
  return wrap;
}

/** 9-slice window from content/wide_use (corners 25px at 2x -> 12.5px). */
export function windowFrame(parent: HTMLElement, b: { x: number; y: number; w: number; h: number }): HTMLElement {
  const f = el('div', { x: b.x, y: b.y, w: b.w, h: b.h }, parent);
  const c = 12.5;
  const p = (n: string) => contentUrl(`wide_use/wide_use_frame_${n}.png`);
  el('div', { x: 4, y: 4, w: b.w - 8, h: b.h - 8, backgroundImage: `url("${p('base')}")`, backgroundSize: '50px 50px' }, f);
  const part = (n: string, x: number, y: number, w: number, h: number) =>
    el('div', { x, y, w, h, backgroundImage: `url("${p(n)}")`, backgroundSize: '100% 100%' }, f);
  part('line_top', c, 0, b.w - 2 * c, c);
  part('line_bottom', c, b.h - c, b.w - 2 * c, c);
  part('line_left', 0, c, c, b.h - 2 * c);
  part('line_right', b.w - c, c, c, b.h - 2 * c);
  part('corner_lt', 0, 0, c, c);
  part('corner_rt', b.w - c, 0, c, c);
  part('corner_lb', 0, b.h - c, c, c);
  part('corner_rb', b.w - c, b.h - c, c, c);
  return f;
}

/** Element mark from common/attribute_mark.png (6 icons, 26x26 at 2x; fire, water, earth, thunder, light, dark). */
export function elementMark(parent: HTMLElement, element: number, b: Box): HTMLElement {
  return sprite(parent, 'common/attribute_mark.png', { x: (Math.max(1, element) - 1) * 26, y: 0, w: 26, h: 26 }, b);
}

/** Rarity stars (common/star_rare.png, 52px at 2x). */
export function stars(parent: HTMLElement, n: number, b: Box, size = 10): void {
  for (let i = 0; i < n; i++) img(parent, 'common/star_rare.png', { x: b.x + i * (size - 1), y: b.y, w: size, h: size });
}

/** Text in the original font (Arial Bold from the APK), with the game's black outline. */
export function label(parent: HTMLElement, text: string, b: Box & { size?: number; color?: string; align?: 'left' | 'right' | 'center' }): HTMLElement {
  const d = el('div', { x: b.x, y: b.y, w: b.w, h: b.h, fontSize: `${b.size ?? 11}px`, color: b.color ?? '#fff', textAlign: b.align ?? 'left', lineHeight: b.h ? `${b.h}px` : undefined }, parent);
  d.className = 'label';
  d.textContent = text;
  return d;
}
