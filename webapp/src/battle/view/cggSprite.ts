// Generic cgg/cgs animation (UI effects: crystal drops, Brave Burst panel glow/gauge bar, hit effects).
// Same CSV format as unit animations (gfx/cgg.ts); these UI ones are authored in 2x pixels.
import { parseCgg, parseCgs, type CggFrame, type CgsStep } from '../../gfx/cgg.ts';
import { drawFrame, TICK_MS } from '../../gfx/unitAnimator.ts';
import { bundleUrls, loadImage, loadText } from './assets.ts';

export interface CggAnim { frames: CggFrame[]; steps: CgsStep[]; sheet: HTMLImageElement; durationMs: number }

async function firstImage(urls: readonly string[]): Promise<HTMLImageElement> {
  for (const u of urls) {
    try { return await loadImage(u); } catch { /* next */ }
  }
  throw new Error(`image ${urls[0]}`);
}

type CggSequence = Omit<CggAnim, 'sheet'>;
const sequences = new Map<string, Promise<CggSequence>>();

async function loadSequence(cggUrls: readonly string[], cgsUrls: readonly string[]): Promise<CggSequence> {
  const [cgg, cgs] = await Promise.all([loadText(cggUrls), loadText(cgsUrls)]);
  const frames = parseCgg(cgg);
  const steps = parseCgs(cgs).filter((s) => s.frameIndex < frames.length);
  return { frames, steps, durationMs: steps.reduce((t, s) => t + s.delay, 0) * TICK_MS };
}

/** Load a bundle animation or an effect with explicit URLs. */
export async function loadCggAnim(base: string, urls?: { png: string; cgg: string; cgs: string }): Promise<CggAnim> {
  const key = urls?.cgg ?? base;
  let sequence = sequences.get(key);
  if (!sequence) {
    sequence = loadSequence(
      urls ? [urls.cgg] : bundleUrls(`${base}_cgg.csv`),
      urls ? [urls.cgs] : bundleUrls(`${base}_cgs.csv`),
    );
    sequences.set(key, sequence);
    void sequence.catch(() => sequences.delete(key));
  }
  const [sheet, parsed] = await Promise.all([
    firstImage(urls ? [urls.png] : bundleUrls(`${base}.png`)),
    sequence,
  ]);
  return { ...parsed, sheet };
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
