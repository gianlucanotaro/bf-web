// A canvas that plays original .sam timelines (gfx/sam/player.ts) at stage coordinates.
// SAM bounds are in 2x art pixels (640x640 for the gacha clips, 640x1136 for the tall-screen
// _iph5 variants); a clip is placed by the centre of its bounds at half scale.
import { loadSam } from '../../gfx/sam/textures.ts';
import { contentUrl } from '../../ui/paths.ts';
import { el } from '../../ui/stage.ts';
import type { Rect } from '../../ui/widgets/geometry.ts';

export type SamClip = Awaited<ReturnType<typeof loadSam>>;

const SAM_NAME = /^[\w-]+$/;

export function loadClip(name: string, signal: AbortSignal): Promise<SamClip> {
  if (!SAM_NAME.test(name)) return Promise.reject(new Error('Invalid SAM name'));
  return loadSam(contentUrl(`sam/${name}/${name}.sam`), signal);
}

export interface ClipOptions {
  /** Centre in stage coordinates. */
  cx: number;
  cy: number;
  section?: string;
  loop?: boolean;
  blend?: 'normal' | 'additive';
  /** Draw order; higher is drawn later. */
  z?: number;
  /** Keep drawing the final frame after a non-looping clip ends (until stopped). */
  hold?: boolean;
}

export interface Playing {
  /** Resolves when a non-looping clip ends or the clip is stopped. */
  readonly done: Promise<void>;
  stop(): void;
}

export interface SamCanvas {
  readonly el: HTMLCanvasElement;
  play(clip: SamClip, options: ClipOptions): Playing;
  /** Play the 'start' section once, then repeat 'loop' until stopped. */
  playThenLoop(clip: SamClip, options: Omit<ClipOptions, 'section' | 'loop'>): Playing;
  clear(): void;
}

export function samCanvas(parent: HTMLElement, box: Rect, signal: AbortSignal, scale = 0.5): SamCanvas {
  const RES = 2;
  const canvas = el('canvas', { x: box.x, y: box.y, w: box.w, h: box.h, pointerEvents: 'none' }, parent);
  canvas.width = Math.round(box.w * RES);
  canvas.height = Math.round(box.h * RES);
  const g = canvas.getContext('2d')!;
  interface Entry {
    z: number;
    draw(g: CanvasRenderingContext2D, now: number): boolean;
    finish(): void;
  }
  const active = new Set<Entry>();
  let frame = 0;

  const tick = (now: number) => {
    frame = 0;
    if (signal.aborted) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.setTransform(RES, 0, 0, RES, 0, 0);
    for (const entry of [...active].sort((a, b) => a.z - b.z)) {
      let alive = false;
      try {
        alive = entry.draw(g, now);
      } catch {
        alive = false;
      }
      if (!alive) {
        active.delete(entry);
        entry.finish();
      }
    }
    if (active.size) frame = requestAnimationFrame(tick);
  };
  const wake = () => { if (!frame && !signal.aborted) frame = requestAnimationFrame(tick); };
  signal.addEventListener('abort', () => {
    if (frame) cancelAnimationFrame(frame);
    for (const entry of active) entry.finish();
    active.clear();
  }, { once: true });

  function play(clip: SamClip, o: ClipOptions): Playing {
    const playback = clip.play({
      startMs: performance.now(),
      x: o.cx - box.x - (clip.bounds.x + clip.bounds.width / 2) * scale,
      y: o.cy - box.y - (clip.bounds.y + clip.bounds.height / 2) * scale,
      scale,
      blend: o.blend,
      section: o.section,
      loop: o.loop,
    });
    let resolve!: () => void;
    const done = new Promise<void>(r => { resolve = r; });
    let last: number | undefined;
    let held = false;
    const entry: Entry = {
      z: o.z ?? 0,
      draw: (ctx, now) => {
        if (!held && playback.draw(ctx, now)) {
          last = now;
          return true;
        }
        if (!o.hold || last === undefined) return false;
        if (!held) { held = true; resolve(); }
        return playback.draw(ctx, last);
      },
      finish: () => { playback.dispose(); resolve(); },
    };
    active.add(entry);
    wake();
    return {
      done,
      stop() {
        if (active.delete(entry)) entry.finish();
      },
    };
  }

  return {
    el: canvas,
    play,
    playThenLoop(clip, o) {
      let current = play(clip, { ...o, section: 'start' });
      let stopped = false;
      const done = current.done.then(async () => {
        if (stopped) return;
        current = play(clip, { ...o, section: 'loop', loop: true });
        await current.done;
      });
      return { done, stop() { stopped = true; current.stop(); } };
    },
    clear() {
      for (const entry of [...active]) { active.delete(entry); entry.finish(); }
    },
  };
}
