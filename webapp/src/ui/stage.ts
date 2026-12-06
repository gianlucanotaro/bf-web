// The original game lays out on a 320×568 portrait screen (art is drawn at 2×).
// We keep that logical size and scale the whole stage to fit the window.
export const STAGE_W = 320;
/** The design height (iPhone 5): layouts, headers and most scenes are authored for 320x568. */
export const BASE_H = 568;
/** The tallest stage we extend to; beyond this the stage is centred with black bars. */
const MAX_H = 760;
/**
 * The logical height of the stage. On a taller screen the stage grows (instead of leaving black bars) so
 * the footer sits at the real bottom: the original does the same (header at the top, footer at the bottom).
 * Set by mountStage before any scene is built.
 */
export let STAGE_H = BASE_H;

export function mountStage(root: HTMLElement): HTMLElement {
  root.style.width = `${STAGE_W}px`;
  const fit = () => {
    const byWidth = window.innerWidth / STAGE_W;
    STAGE_H = Math.round(Math.min(Math.max(window.innerHeight / byWidth, BASE_H), MAX_H));
    root.style.height = `${STAGE_H}px`;
    const s = Math.min(byWidth, window.innerHeight / STAGE_H);
    root.style.transform = `translate(-50%, -50%) scale(${s})`;
  };
  window.addEventListener('resize', fit);
  fit();
  return root;
}

/** Create an absolutely positioned element in logical (320×568) coordinates. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K, style: Omit<Partial<CSSStyleDeclaration>, 'x' | 'y'> & { x?: number; y?: number; w?: number; h?: number } = {},
  parent?: HTMLElement,
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  const { x, y, w, ...more } = style;
  // Full-screen layers and backgrounds are authored as 320x568; they cover the whole (possibly taller) stage.
  const h = more.h === BASE_H && w === STAGE_W && y === 0 ? STAGE_H : more.h;
  const { h: _h, ...rest } = more;
  e.style.position = 'absolute';
  if (x !== undefined) e.style.left = `${x}px`;
  if (y !== undefined) e.style.top = `${y}px`;
  if (w !== undefined) e.style.width = `${w}px`;
  if (h !== undefined) e.style.height = `${h}px`;
  Object.assign(e.style, rest);
  parent?.appendChild(e);
  return e;
}
