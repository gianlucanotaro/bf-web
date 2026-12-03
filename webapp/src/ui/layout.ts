// Original layout files (layout_*.csv): "x,y,w,h,fontSize,id," in the 640x960 design
// space (2x of 320x480). Loaded from the downloaded content (/content/_dlcbundle/) or the
// APK built-ins (/apk/, scripts/copy_apk_assets.py).
//
// On taller screens the original keeps the header at the top, moves the footer to the
// bottom, and shifts scene content down by -GameLayer::getOffsetY() = (568-480)/2 = 44
// (see AnotherHomeScene::setLayoutControl @0x16e28bc: LayoutControl::getY() then
// GameLayer::getOffsetY()). `anchor` selects which of those a layout uses.
import { contentUrl } from './paths.ts';

export interface LayoutItem { x: number; y: number; w: number; h: number; font: number; id: string }
export type Anchor = 'top' | 'body' | 'bottom';
export const ANCHOR_DY: Record<Anchor, number> = { top: 0, body: 44, bottom: 88 };

const cache = new Map<string, Promise<LayoutItem[]>>();

async function fetchText(urls: string[]): Promise<string> {
  for (const u of urls) {
    const r = await fetch(u).catch(() => undefined);
    if (r?.ok) {
      const t = await r.text();
      if (!t.trimStart().startsWith('<')) return t; // dev server's index.html fallback
    }
  }
  throw new Error(`layout not found: ${urls[0]}`);
}

/** All items of a layout file in stage (320x568) pixels. Duplicate ids keep every entry. */
export function loadLayoutItems(name: string, anchor: Anchor = 'body'): Promise<LayoutItem[]> {
  const key = `${name}@${anchor}`;
  let p = cache.get(key);
  if (!p) {
    p = fetchText([contentUrl(`_dlcbundle/${name}.csv`), `/apk/${name}.csv`]).then((text) =>
      text.split(/\r?\n/).map((l) => l.split(',')).filter((c) => c.length >= 6 && c[5]).map((c) => ({
        x: Number(c[0]) / 2, y: Number(c[1]) / 2 + ANCHOR_DY[anchor], w: Number(c[2]) / 2, h: Number(c[3]) / 2,
        font: Number(c[4]) / 2, id: c[5]!.trim(),
      })));
    cache.set(key, p);
  }
  return p;
}

export class Layout {
  constructor(readonly items: LayoutItem[]) {}
  static async load(name: string, anchor: Anchor = 'body') { return new Layout(await loadLayoutItems(name, anchor)); }
  /** First item with this id (throws if missing so layout drift is visible). */
  get(id: string): LayoutItem {
    const it = this.items.find((i) => i.id === id);
    if (!it) throw new Error(`layout item ${id} missing`);
    return it;
  }
  has(id: string) { return this.items.some((i) => i.id === id); }
}
