// Pure parser and lookup for the original layout files (layout_*.csv). No DOM, no fetch, so
// tests/layout.test.ts can run it under node with synthetic fixtures.
//
// Row format: "x,y,w,h,fontSize,id," in the 640x960 design space (2x of 320x480), CRLF line
// ends and a trailing comma in the shipped files. Stage coordinates are 320x568 points: every
// value is halved and y is shifted by the anchor offset. On the taller screen the original keeps
// the header at the top, moves the footer to the bottom, and shifts scene content down by
// -GameLayer::getOffsetY() = (568-480)/2 = 44 (AnotherHomeScene::setLayoutControl @0x16e28bc:
// LayoutControl::getY() then GameLayer::getOffsetY()).

export interface LayoutItem { x: number; y: number; w: number; h: number; font: number; id: string }
import { STAGE_H } from './stage.ts';

export type Anchor = 'top' | 'body' | 'fit' | 'bottom';
/** top: header; body: scene content (centred for the 480 design height); bottom: the footer, which follows the stage height. */
export const ANCHOR_DY: Readonly<Record<Exclude<Anchor, 'fit'>, number>> = {
  top: 0, body: 44, get bottom() { return STAGE_H - 480; },
};
export const ANCHORS: readonly Anchor[] = ['top', 'body', 'bottom'];
/** 'fit' is 'body' for scenes that end in a bottom bar: their bottom strip (info plate, buttons, ticker) uses the
 *  footer's bottom anchor and their list areas grow to meet it. */

/** A row that was skipped, with its 1-based line number in the CSV. */
export interface LayoutIssue { line: number; reason: string }

export interface ParsedLayout { name: string; items: LayoutItem[]; issues: LayoutIssue[] }

// Shipped files write some coordinates as sums, e.g. "724+135" or "720+110+100+270+135" (only
// + and - occur across every local layout CSV). Anything else is malformed.
const SUM = /^[+-]?\d+(?:\.\d+)?(?:[+-]\d+(?:\.\d+)?)*$/;

/** A numeric cell: a plain number or a +/- sum of numbers; NaN when malformed. */
export function layoutNumber(cell: string): number {
  const c = cell.replace(/\s+/g, '');
  if (!SUM.test(c)) return NaN;
  let total = 0;
  for (const m of c.matchAll(/([+-]?)(\d+(?:\.\d+)?)/g)) total += (m[1] === '-' ? -1 : 1) * Number(m[2]);
  return total;
}

const csvName = (name: string) => (name.endsWith('.csv') ? name : `${name}.csv`);

/**
 * Parse a layout CSV into stage points. Blank lines are ignored; rows without an id or with a
 * malformed coordinate are skipped and reported in `issues` (never turned into NaN boxes).
 * Duplicate ids keep every occurrence in file order. An empty font column means 0.
 */
export function parseLayoutCsv(text: string, name: string, anchor: Anchor = 'body'): ParsedLayout {
  const dy = anchor === 'fit' ? ANCHOR_DY.body : ANCHOR_DY[anchor];
  if (dy === undefined) throw new Error(`${csvName(name)}: unknown anchor ${String(anchor)}`);
  const items: LayoutItem[] = [];
  const issues: LayoutIssue[] = [];
  const lines = text.replace(/^﻿/, '').split(/\r\n|\r|\n/);
  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (!line || /^,*$/.test(line)) return;
    const cells = line.split(',').map((c) => c.trim());
    const id = cells[5] ?? '';
    if (!id) {
      issues.push({ line: i + 1, reason: 'missing id' });
      return;
    }
    const nums: number[] = [];
    for (let k = 0; k < 5; k++) {
      const cell = cells[k] ?? '';
      const v = k === 4 && cell === '' ? 0 : layoutNumber(cell);
      if (!Number.isFinite(v)) {
        issues.push({ line: i + 1, reason: `${id}: malformed ${['x', 'y', 'w', 'h', 'font'][k]} "${cell}"` });
        return;
      }
      nums.push(v);
    }
    const [x, y, w, h, font] = nums as [number, number, number, number, number];
    if (w < 0 || h < 0) {
      issues.push({ line: i + 1, reason: `${id}: negative size ${w}x${h}` });
      return;
    }
    let top = y / 2 + dy, height = h / 2;
    if (anchor === 'fit') {
      // The original's two anchors on a taller screen: scene content is centred ((H - 480) / 2, 44 at 568), the
      // bottom strip (info plate, buttons, ticker) hangs off the footer (H - 480). Lists reach down to the strip.
      const centred = (STAGE_H - 480) / 2;
      // The sub-header row (Back, title, Change Base...) stays right under the header like the sub header itself.
      top = y / 2 + (y >= 700 ? STAGE_H - 480 : y < 250 ? 44 : centred);
      if (y >= 250 && y < 700 && y + h >= 790 && h >= 300) height += (STAGE_H - 480) - centred;
    }
    items.push({ x: x / 2, y: top, w: w / 2, h: height, font: font / 2, id });
  });
  return { name: csvName(name), items, issues };
}

export class LayoutMissingError extends Error {
  readonly csv: string;
  readonly id: string;
  readonly occurrence: number;
  constructor(csv: string, id: string, occurrence = 0) {
    super(occurrence ? `${csv}: layout id "${id}" #${occurrence} missing` : `${csv}: layout id "${id}" missing`);
    this.name = 'LayoutMissingError';
    this.csv = csv;
    this.id = id;
    this.occurrence = occurrence;
  }
}

/** Lookup over one parsed CSV. Missing ids throw with the CSV name so layout drift is visible. */
export class Layout {
  readonly name: string;
  readonly items: readonly LayoutItem[];
  constructor(items: readonly LayoutItem[], name = 'layout') {
    this.items = items;
    this.name = csvName(name);
  }

  static parse(text: string, name: string, anchor: Anchor = 'body'): Layout {
    return new Layout(parseLayoutCsv(text, name, anchor).items, name);
  }

  /** First item with this id. */
  get(id: string): LayoutItem {
    return this.nth(id, 0);
  }

  /** The `n`-th (0-based) occurrence of a duplicated id, in file order. */
  nth(id: string, n: number): LayoutItem {
    const it = this.all(id)[n];
    if (!it) throw new LayoutMissingError(this.name, id, n);
    return it;
  }

  /** Every occurrence of an id (empty if absent). */
  all(id: string): LayoutItem[] {
    return this.items.filter((i) => i.id === id);
  }

  has(id: string): boolean {
    return this.items.some((i) => i.id === id);
  }

  /** Throws one error naming the CSV and every id that is absent. */
  require(...ids: string[]): void {
    const missing = ids.filter((id) => !this.has(id));
    if (missing.length) throw new LayoutMissingError(this.name, missing.join('", "'));
  }
}
