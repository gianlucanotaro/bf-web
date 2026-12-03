// Pure stage-coordinate helpers shared by the widgets (no DOM; unit-tested in tests/layout.test.ts).

export interface Rect { x: number; y: number; w: number; h: number }

/** Art of size w x h centred in a layout box. The box stays the hit area (art hit boxes). */
export function centerIn(box: Rect, w: number, h: number): Rect {
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}

/** Shrink (positive d) or grow (negative d) a box on every side. */
export function inset(box: Rect, d: number): Rect {
  return { x: box.x + d, y: box.y + d, w: Math.max(0, box.w - 2 * d), h: Math.max(0, box.h - 2 * d) };
}

/** A box relative to another box's origin (for children of a positioned container). */
export function relativeTo(box: Rect, origin: { x: number; y: number }): Rect {
  return { x: box.x - origin.x, y: box.y - origin.y, w: box.w, h: box.h };
}

export interface GridSpec {
  /** Columns per row (1 = a vertical list). */
  cols: number;
  /** Horizontal distance between cell origins. */
  pitchX: number;
  /** Vertical distance between row origins (the row spacing). */
  pitchY: number;
  /** Offset of the first cell inside the list. */
  x0?: number;
  y0?: number;
}

/** Origin of cell `index` in a row-major grid. */
export function gridCell(index: number, g: GridSpec): { x: number; y: number } {
  const cols = Math.max(1, Math.floor(g.cols));
  return { x: (g.x0 ?? 0) + (index % cols) * g.pitchX, y: (g.y0 ?? 0) + Math.floor(index / cols) * g.pitchY };
}

/** Scrollable content height for `count` cells (no trailing gap after the last row). */
export function gridHeight(count: number, g: GridSpec, cellH: number): number {
  if (count <= 0) return 0;
  const rows = Math.ceil(count / Math.max(1, Math.floor(g.cols)));
  return (g.y0 ?? 0) + (rows - 1) * g.pitchY + cellH;
}

/** Split a box into `n` equal columns (tab strips, button rows). */
export function splitColumns(box: Rect, n: number): Rect[] {
  const w = box.w / Math.max(1, n);
  return Array.from({ length: Math.max(0, n) }, (_, i) => ({ x: box.x + i * w, y: box.y, w, h: box.h }));
}
