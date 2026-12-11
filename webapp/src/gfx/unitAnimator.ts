/**
 * Canvas 2D renderer for unit sprite animations (cgg frames + cgs sequences).
 *
 * Composition follows BluuArc/BFFrameAnimator-js (MIT), FrameMaker.getFrame():
 * parts drawn in reverse list order; each part is flipped inside its own box,
 * then rotated by -rotate degrees about its centre, with globalAlpha = opacity/100;
 * blendMode 1 is an additive glow. Differences from that tool: we draw straight
 * to the target context with transforms (no per-part temp canvas or pixel loop),
 * use Canvas 'lighter' for additive parts, and apply each cgs step's x/y offset
 * (the attack lunge) to the whole frame.
 */
import {
  type AnimName,
  type Bounds,
  type CggFrame,
  type CgsStep,
  animationBounds,
  cgsFileId,
  parseCgg,
  parseCgs,
  parseCgsManifest,
} from './cgg.ts';
import { assets, AssetMissing, animationIdCandidates, firstText, loadUnitSheets, unitPaths } from './assets.ts';

export const TICK_MS = 1000 / 60;
const ANIM_NAMES: AnimName[] = ['idle', 'move', 'atk', 'skill'];

export class UnsupportedAnimation extends Error {
  constructor(unitId: string, detail: string) {
    super(`unit ${unitId}: ${detail}`);
    this.name = 'UnsupportedAnimation';
  }
}

export interface UnitAnimData {
  unitId: string;
  /** Id whose cgg/cgs files were used (may differ from unitId). */
  animId: string;
  frames: CggFrame[];
  anims: Partial<Record<AnimName, CgsStep[]>>;
  sheets: CanvasImageSource[];
}

export interface LoadOptions {
  /** F_UNIT_CGS_MST `anime_files` value for this unit, if the data layer has it. */
  manifest?: string | null;
}

/** Load sheets, frames and every available animation for a unit. */
export async function loadUnitAnimation(unitId: string, opts: LoadOptions = {}, loader: Pick<typeof assets, 'image' | 'text'> = assets): Promise<UnitAnimData> {
  const manifest = opts.manifest ? parseCgsManifest(opts.manifest) : null;
  if (manifest && !manifest.csv) {
    throw new UnsupportedAnimation(unitId, 'uses .sam animation files (not supported yet)');
  }
  const manifestId = manifest?.files.idle ? cgsFileId(manifest.files.idle) : null;
  const ids = animationIdCandidates(unitId, manifestId);

  const cgg = await firstText(ids.map(unitPaths.cgg), loader);
  const animId = ids.find((id) => cgg.url === unitPaths.cgg(id)) ?? unitId;
  const frames = parseCgg(cgg.text);

  const anims: Partial<Record<AnimName, CgsStep[]>> = {};
  await Promise.all(
    ANIM_NAMES.map(async (name) => {
      const named = manifest?.files[name];
      const urls = named ? [unitPaths.cgs(named)] : [];
      urls.push(...[animId, ...ids].map((id) => unitPaths.cgsByName(name, id)));
      try {
        const { text } = await firstText([...new Set(urls)], loader);
        const steps = parseCgs(text).filter((s) => s.frameIndex < frames.length);
        if (steps.length) anims[name] = steps;
      } catch (e) {
        if (!(e instanceof AssetMissing)) throw e;
      }
    }),
  );
  if (!anims.idle) throw new UnsupportedAnimation(unitId, 'no idle animation found');
  anims.move ??= anims.idle; // several units ship no move sequence
  anims.skill ??= anims.atk;

  let sheets: HTMLImageElement[];
  try {
    sheets = await loadUnitSheets(unitId, loader);
  } catch (e) {
    if (!(e instanceof AssetMissing) || animId === unitId) throw e;
    sheets = await loadUnitSheets(animId, loader);
  }
  return { unitId, animId, frames, anims, sheets };
}

export interface DrawOptions {
  /** Uniform scale (default 1). */
  scale?: number;
  /** 1 = as drawn in the sheet, -1 = mirrored horizontally. */
  facing?: 1 | -1;
  /** Apply the cgs step's x/y offset (attack lunge). Default true. */
  offsets?: boolean;
  /** Extra alpha multiplier (fades). */
  alpha?: number;
}

let warnedBlend2 = false;

/** Draw one cgg frame with its origin at (x, y). */
export function drawFrame(
  ctx: CanvasRenderingContext2D,
  sheets: CanvasImageSource[],
  frame: CggFrame,
  x: number,
  y: number,
  opts: DrawOptions & { dx?: number; dy?: number } = {},
): void {
  const scale = opts.scale ?? 1;
  const facing = opts.facing ?? 1;
  const alpha = opts.alpha ?? 1;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale * facing, scale);
  ctx.translate(opts.dx ?? 0, opts.dy ?? 0);
  for (let i = frame.parts.length - 1; i >= 0; i--) {
    const p = frame.parts[i]!;
    const sheet = sheets[p.pageId] ?? sheets[0];
    if (!sheet || p.imgW <= 0 || p.imgH <= 0 || p.opacity <= 0) continue;
    ctx.save();
    ctx.globalAlpha = (p.opacity / 100) * alpha;
    if (p.blendMode === 1) {
      ctx.globalCompositeOperation = 'lighter';
    } else if (p.blendMode === 2 && !warnedBlend2) {
      // ~0.3% of parts; drawn normally until its meaning is confirmed.
      warnedBlend2 = true;
      console.debug('cgg blendMode 2 drawn as normal');
    }
    ctx.translate(p.x + p.imgW / 2, p.y + p.imgH / 2);
    if (p.rotate) ctx.rotate((-p.rotate * Math.PI) / 180);
    if (p.flipType) ctx.scale(p.flipType & 1 ? -1 : 1, p.flipType & 2 ? -1 : 1);
    ctx.drawImage(sheet, p.imgX, p.imgY, p.imgW, p.imgH, -p.imgW / 2, -p.imgH / 2, p.imgW, p.imgH);
    ctx.restore();
  }
  ctx.restore();
}

export interface PlayOptions {
  loop?: boolean;
  /** Called when a non-looping animation finishes (it then holds its last step). */
  onEnd?: () => void;
}

/** Plays a unit's animations at the original timing (cgs delays in 1/60 s ticks). */
export class UnitAnimator {
  readonly data: UnitAnimData;
  private name: AnimName = 'idle';
  private steps: CgsStep[];
  private index = 0;
  private elapsed = 0;
  private loop = true;
  private done = false;
  private onEnd: (() => void) | undefined;
  private boundsCache = new Map<AnimName, Bounds>();

  constructor(data: UnitAnimData) {
    this.data = data;
    this.steps = data.anims.idle ?? [];
  }

  static async load(unitId: string, opts?: LoadOptions): Promise<UnitAnimator> {
    return new UnitAnimator(await loadUnitAnimation(unitId, opts));
  }

  get current(): AnimName {
    return this.name;
  }

  get finished(): boolean {
    return this.done;
  }

  has(name: AnimName): boolean {
    return !!this.data.anims[name];
  }

  /** Start an animation from its first step. */
  play(name: AnimName, opts: PlayOptions = {}): void {
    const steps = this.data.anims[name] ?? this.data.anims.idle ?? [];
    this.name = name;
    this.steps = steps;
    this.index = 0;
    this.elapsed = 0;
    this.loop = opts.loop ?? true;
    this.done = false;
    this.onEnd = opts.onEnd;
  }

  /** Length of one pass of an animation in milliseconds. */
  durationMs(name: AnimName = this.name): number {
    const steps = this.data.anims[name] ?? [];
    return steps.reduce((t, s) => t + s.delay, 0) * TICK_MS;
  }

  /** Advance by dtMs of wall time. */
  update(dtMs: number): void {
    if (this.done || !this.steps.length) return;
    this.elapsed += dtMs;
    for (;;) {
      const step = this.steps[this.index]!;
      const len = step.delay * TICK_MS;
      if (this.elapsed < len) break;
      this.elapsed -= len;
      if (this.index + 1 < this.steps.length) {
        this.index++;
      } else if (this.loop) {
        this.index = 0;
      } else {
        this.done = true;
        this.elapsed = 0;
        this.onEnd?.();
        break;
      }
    }
  }

  /** Draw the current step with the unit origin at (x, y). */
  draw(ctx: CanvasRenderingContext2D, x: number, y: number, opts: DrawOptions = {}): void {
    const step = this.steps[this.index];
    if (!step) return;
    const frame = this.data.frames[step.frameIndex];
    if (!frame) return;
    const useOffsets = opts.offsets ?? true;
    drawFrame(ctx, this.data.sheets, frame, x, y, {
      ...opts,
      dx: useOffsets ? step.xOffset : 0,
      dy: useOffsets ? step.yOffset : 0,
    });
  }

  /** Bounding box of an animation in unit-local pixels (before scale/facing). */
  bounds(name: AnimName = this.name): Bounds {
    let b = this.boundsCache.get(name);
    if (!b) {
      b = animationBounds(this.data.frames, this.data.anims[name] ?? []);
      this.boundsCache.set(name, b);
    }
    return b;
  }
}

/** The key battle scenes use to find a fighter's loaded animation (unit id, or the monster art for a boss without a unit model). */
export const animationKey = (f: { unitId: number; art?: { cgg: string } }): string => (f.art ? `monster:${f.art.cgg}` : String(f.unitId));

/** A monster with its own art (content/monster/{cgg,cgs,img}): same frame and sequence format as units. */
export async function loadMonsterAnimation(art: { cgg: string; img: string; cgs: string }, loader: Pick<typeof assets, 'image' | 'text'> = assets): Promise<UnitAnimData> {
  const key = `monster:${art.cgg}`;
  const base = '/content/monster';
  const cgg = await firstText([`${base}/cgg/${art.cgg}`], loader);
  const frames = parseCgg(cgg.text);
  const anims: Partial<Record<AnimName, CgsStep[]>> = {};
  await Promise.all(ANIM_NAMES.map(async name => {
    try {
      const { text } = await firstText([`${base}/cgs/monster_${name}_cgs_${art.cgs}.csv`], loader);
      const steps = parseCgs(text).filter(s => s.frameIndex < frames.length);
      if (steps.length) anims[name] = steps;
    } catch (e) {
      if (!(e instanceof AssetMissing)) throw e;
    }
  }));
  if (!anims.idle) throw new UnsupportedAnimation(key, 'no idle animation found');
  anims.move ??= anims.idle;
  anims.atk ??= anims.idle;
  anims.skill ??= anims.atk;
  const sheet = await loader.image(`${base}/img/${art.img}`);
  return { unitId: key, animId: key, frames, anims, sheets: [sheet] };
}
