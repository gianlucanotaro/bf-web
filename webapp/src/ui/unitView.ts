// A <canvas> that plays one unit's animation; stops when removed from the DOM.
import { UnitAnimator } from '../gfx/unitAnimator.ts';

export interface UnitViewOptions { w: number; h: number; scale?: number; facing?: 1 | -1; anim?: 'idle' | 'move' | 'atk' }

export function unitView(unitId: number | string, o: UnitViewOptions): HTMLCanvasElement {
  const c = document.createElement('canvas');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  c.width = o.w * dpr;
  c.height = o.h * dpr;
  c.style.width = `${o.w}px`;
  c.style.height = `${o.h}px`;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  UnitAnimator.load(String(unitId)).then((a) => {
    a.play(o.anim ?? 'idle');
    const b = a.bounds('idle');
    let last = performance.now();
    const tick = (t: number) => {
      if (!c.isConnected) return;
      a.update(t - last);
      last = t;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, c.width, c.height);
      const scale = o.scale ?? 1;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      // Centre the idle bounding box horizontally; stand on the bottom edge.
      const x = o.w / 2 - ((b.minX + b.maxX) / 2) * scale;
      const y = o.h - b.maxY * scale;
      a.draw(g, x, y, { scale, facing: o.facing ?? 1 });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame((t) => { last = t; tick(t); });
  }).catch((e) => console.warn('unit animation', unitId, e));
  return c;
}
