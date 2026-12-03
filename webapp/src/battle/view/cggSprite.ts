// Generic cgg/cgs animation (UI effects: crystal drops, Brave Burst panel glow/gauge bar, hit effects).
// Same CSV format as unit animations (gfx/cgg.ts); these UI ones are authored in 2x pixels.
import { parseCgg, parseCgs, type CggFrame, type CgsStep } from '../../gfx/cgg.ts';
import { drawFrame, TICK_MS } from '../../gfx/unitAnimator.ts';
import { bundleUrls, loadImage, loadText } from './assets.ts';

export interface CggAnim { frames: CggFrame[]; steps: CgsStep[]; sheet: HTMLImageElement; durationMs: number }

const cache = new Map<string, Promise<CggAnim>>();

async function firstImage(urls: string[]): Promise<HTMLImageElement> {
  for (const u of urls) {
    try { return await loadImage(u); } catch { /* next */ }
  }
  throw new Error(`image ${urls[0]}`);
}

/**
 * Load <base>.png + <base>_cgg.csv + <base>_cgs.csv from content/_dlcbundle/ (or the APK built-ins),
 * or from explicit URLs.
 */
export function loadCggAnim(base: string, _dir = '_dlcbundle', urls?: { png: string; cgg: string; cgs: string }): Promise<CggAnim> {
  let p = cache.get(base);
  if (!p) {
    p = (async () => {
      const [sheet, cgg, cgs] = await Promise.all([
        firstImage(urls ? [urls.png] : bundleUrls(`${base}.png`)),
        loadText(urls ? [urls.cgg] : bundleUrls(`${base}_cgg.csv`)),
        loadText(urls ? [urls.cgs] : bundleUrls(`${base}_cgs.csv`)),
      ]);
      const frames = parseCgg(cgg);
      const steps = parseCgs(cgs).filter((s) => s.frameIndex < frames.length);
      return { frames, steps, sheet, durationMs: steps.reduce((t, s) => t + s.delay, 0) * TICK_MS };
    })();
    cache.set(base, p);
  }
  return p;
}

/** Draw the animation at time t (ms since start). Returns false once a non-looping run is over. */
export function drawCggAt(ctx: CanvasRenderingContext2D, a: CggAnim, t: number, x: number, y: number, scale = 0.5, loop = false, alpha = 1): boolean {
  if (!a.steps.length) return false;
  if (!loop && t >= a.durationMs) return false;
  let tick = (loop ? t % Math.max(1, a.durationMs) : t) / TICK_MS;
  let step = a.steps[a.steps.length - 1]!;
  for (const s of a.steps) {
    if (tick < s.delay) { step = s; break; }
    tick -= s.delay;
  }
  const frame = a.frames[step.frameIndex];
  if (frame) drawFrame(ctx, [a.sheet], frame, x, y, { scale, alpha, dx: step.xOffset, dy: step.yOffset });
  return true;
}
