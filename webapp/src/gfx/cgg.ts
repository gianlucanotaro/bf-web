/**
 * Parsers for Brave Frontier unit animation data.
 *
 * Format reference: BluuArc/BFFrameAnimator-js (MIT), js/FrameMaker/index.js
 * (`_cggLineToEntry`, `_processCgs`). Field meanings below follow that code and
 * were checked against every unit_cgg_*.csv in the archive (2,520 files).
 *
 * cgg (`content/unit/cgg/unit_cgg_<id>.csv`) — one line per *frame*:
 *   anchorType, partCount, then partCount groups of 11 fields:
 *   x, y, flipType, blendMode, opacity, rotate, imgX, imgY, imgW, imgH, pageId
 *   - x, y: top-left of the part relative to the unit origin (feet/centre).
 *   - flipType: 0 none, 1 horizontal, 2 vertical, 3 both (flip inside the part box).
 *   - blendMode: 0 normal, 1 additive (glow), 2 rare (~0.3% of parts; meaning unverified).
 *   - opacity: 0..100. rotate: degrees, counter-clockwise (drawn as -rotate).
 *   - img*: source rectangle on sprite sheet `pageId` (0 = first sheet, 1 = second).
 *   Parts are listed front-to-back: draw them in reverse order.
 *
 * cgs (`content/unit/cgs/unit_<idle|move|atk>_cgs_<id>.csv`) — one line per step:
 *   frameIndex (into cgg), xOffset, yOffset, delay (in 1/60 s game ticks).
 *
 * F_UNIT_CGS_MST (`6rjmY7tV`, field `Kn51uR4Y`) maps a unit to its cgs files:
 *   "1:unit_idle_cgs_10011.csv|2:unit_move_cgs_10011.csv|3:unit_atk_cgs_10011.csv|4:..."
 *   slot 1 idle, 2 move, 3 attack, 4 skill. Some units use `.sam` files instead
 *   (a different, newer format that this module does not parse).
 */

export type FlipType = 0 | 1 | 2 | 3;

export interface CggPart {
  x: number;
  y: number;
  flipType: FlipType;
  blendMode: number;
  opacity: number;
  rotate: number;
  imgX: number;
  imgY: number;
  imgW: number;
  imgH: number;
  pageId: number;
}

export interface CggFrame {
  anchorType: number;
  parts: CggPart[];
}

export interface CgsStep {
  frameIndex: number;
  xOffset: number;
  yOffset: number;
  /** Duration in 1/60 s ticks (at least 1). */
  delay: number;
}

export type AnimName = 'idle' | 'move' | 'atk' | 'skill';

export interface CgsManifest {
  /** File names by slot, e.g. { idle: 'unit_idle_cgs_10011.csv', ... }. */
  files: Partial<Record<AnimName, string>>;
  /** True when every file is a cgs csv (false when the unit uses .sam). */
  csv: boolean;
}

const FIELDS_PER_PART = 11;
const SLOT_NAMES: Record<string, AnimName> = { '1': 'idle', '2': 'move', '3': 'atk', '4': 'skill' };

function numbers(line: string): number[] {
  // Lines end with a trailing comma; Windows line endings also occur.
  return line
    .trim()
    .split(',')
    .filter((s) => s !== '')
    .map(Number);
}

/** Parse a cgg csv into frames. Malformed parts are skipped, never thrown. */
export function parseCgg(text: string): CggFrame[] {
  const frames: CggFrame[] = [];
  for (const line of text.split(/\r?\n/)) {
    const f = numbers(line);
    if (f.length < 2) continue;
    const anchorType = f[0] ?? 0;
    const count = f[1] ?? 0;
    const parts: CggPart[] = [];
    for (let i = 0; i < count; i++) {
      const o = 2 + i * FIELDS_PER_PART;
      const v = f.slice(o, o + FIELDS_PER_PART);
      if (v.length < FIELDS_PER_PART || v.some((n) => Number.isNaN(n))) continue;
      const [x, y, flip, blend, opacity, rotate, imgX, imgY, imgW, imgH, pageId] = v as [
        number, number, number, number, number, number, number, number, number, number, number,
      ];
      parts.push({
        x, y,
        flipType: (flip & 3) as FlipType,
        blendMode: blend,
        opacity,
        rotate,
        imgX, imgY, imgW, imgH,
        pageId,
      });
    }
    frames.push({ anchorType, parts });
  }
  return frames;
}

/** Parse a cgs csv into animation steps. */
export function parseCgs(text: string): CgsStep[] {
  const steps: CgsStep[] = [];
  for (const line of text.split(/\r?\n/)) {
    const f = numbers(line);
    if (f.length < 4 || f.slice(0, 4).some((n) => Number.isNaN(n))) continue;
    steps.push({
      frameIndex: f[0]!,
      xOffset: f[1]!,
      yOffset: f[2]!,
      delay: Math.max(1, f[3]!),
    });
  }
  return steps;
}

/** Parse an F_UNIT_CGS_MST `anime_files` value. */
export function parseCgsManifest(value: string): CgsManifest {
  const files: Partial<Record<AnimName, string>> = {};
  let csv = true;
  for (const entry of value.split('|')) {
    const sep = entry.indexOf(':');
    if (sep < 0) continue;
    const name = SLOT_NAMES[entry.slice(0, sep)];
    const file = entry.slice(sep + 1).trim();
    if (!name || !file) continue;
    files[name] = file;
    if (!file.endsWith('.csv')) csv = false;
  }
  return { files, csv };
}

/** Id embedded in a cgs file name: `unit_idle_cgs_60132.csv` -> `60132`. */
export function cgsFileId(file: string): string | null {
  const m = /^unit_(?:idle|move|atk|skill)_cgs_(\d+)\.csv$/.exec(file);
  return m ? m[1]! : null;
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Bounding box of an animation (part rectangles plus per-step offsets), in unit-local pixels. */
export function animationBounds(frames: CggFrame[], steps: CgsStep[]): Bounds {
  const b: Bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const s of steps) {
    const frame = frames[s.frameIndex];
    if (!frame) continue;
    for (const p of frame.parts) {
      // A rotated part can reach up to its half-diagonal from its centre.
      const r = p.rotate ? Math.hypot(p.imgW, p.imgH) / 2 : 0;
      const cx = p.x + p.imgW / 2 + s.xOffset;
      const cy = p.y + p.imgH / 2 + s.yOffset;
      const hw = r || p.imgW / 2;
      const hh = r || p.imgH / 2;
      b.minX = Math.min(b.minX, cx - hw);
      b.maxX = Math.max(b.maxX, cx + hw);
      b.minY = Math.min(b.minY, cy - hh);
      b.maxY = Math.max(b.maxY, cy + hh);
    }
  }
  if (!Number.isFinite(b.minX)) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  return b;
}

/** Total duration of one loop in ticks (1/60 s). */
export function animationTicks(steps: CgsStep[]): number {
  return steps.reduce((sum, s) => sum + s.delay, 0);
}
