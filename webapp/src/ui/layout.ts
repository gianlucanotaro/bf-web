// Loader for the original layout files (layout_*.csv). Parsing and lookup live in the pure
// ./layoutCsv.ts (unit-tested); this module only fetches the text at runtime from the downloaded
// content (/content/_dlcbundle/) or the APK built-ins (/apk/, scripts/copy_apk_assets.py).
// Nothing here is bundled: the CSVs stay on the local server.
import { assets, bundleUrls } from '../gfx/assets.ts';
import { Layout as CsvLayout, parseLayoutCsv, type Anchor, type LayoutItem } from './layoutCsv.ts';

export { LayoutMissingError, ANCHOR_DY, ANCHORS, parseLayoutCsv, layoutNumber } from './layoutCsv.ts';
export type { Anchor, LayoutItem, LayoutIssue, ParsedLayout } from './layoutCsv.ts';

const layouts = new Map<string, Promise<Layout>>();
const warned = new Set<string>();

/** The pure lookup plus the runtime loader (`Layout.load`) existing screens call. */
export class Layout extends CsvLayout {
  static load(name: string, anchor: Anchor = 'body'): Promise<Layout> { return loadLayout(name, anchor); }
}

async function layoutText(name: string): Promise<string> {
  for (const url of bundleUrls(`${name}.csv`)) {
    try { return await assets.text(url); } catch { /* try next */ }
  }
  throw new Error(`layout not found: ${name}`);
}

/** Fetch and parse one layout for an anchor; skipped rows are reported once with the CSV name. */
export function loadLayout(name: string, anchor: Anchor = 'body'): Promise<Layout> {
  const key = `${name}@${anchor}`;
  let p = layouts.get(key);
  if (!p) {
    p = layoutText(name).then((text) => {
      const parsed = parseLayoutCsv(text, name, anchor);
      if (parsed.issues.length && !warned.has(name)) {
        warned.add(name);
        console.warn(`${parsed.name}: skipped rows`, parsed.issues.map((i) => `${i.line}: ${i.reason}`));
      }
      return new Layout(parsed.items, name);
    });
    p.catch(() => layouts.delete(key));
    layouts.set(key, p);
  }
  return p;
}

/** Adapter for older callers: all items of a layout in stage (320x568) points. */
export async function loadLayoutItems(name: string, anchor: Anchor = 'body'): Promise<LayoutItem[]> {
  return [...(await loadLayout(name, anchor)).items];
}

