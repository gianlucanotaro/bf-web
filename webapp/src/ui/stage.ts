// The original game lays out on a 320×568 portrait screen (art is drawn at 2×).
// We keep that logical size and scale the whole stage to fit the window.
export const STAGE_W = 320;
export const STAGE_H = 568;

export function mountStage(root: HTMLElement): HTMLElement {
  root.style.width = `${STAGE_W}px`;
  root.style.height = `${STAGE_H}px`;
  const fit = () => {
    const s = Math.min(window.innerWidth / STAGE_W, window.innerHeight / STAGE_H);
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
  const { x, y, w, h, ...rest } = style;
  e.style.position = 'absolute';
  if (x !== undefined) e.style.left = `${x}px`;
  if (y !== undefined) e.style.top = `${y}px`;
  if (w !== undefined) e.style.width = `${w}px`;
  if (h !== undefined) e.style.height = `${h}px`;
  Object.assign(e.style, rest);
  parent?.appendChild(e);
  return e;
}
