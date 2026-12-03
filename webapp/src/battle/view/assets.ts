// Small cached loaders for battle art: images and text with fallbacks between the downloaded
// content (/content/...) and the APK built-ins copied to /apk/ (scripts/copy_apk_assets.py).
import { contentUrl } from '../../ui/paths.ts';

const images = new Map<string, Promise<HTMLImageElement>>();
const texts = new Map<string, Promise<string>>();

export function loadImage(url: string): Promise<HTMLImageElement> {
  let p = images.get(url);
  if (!p) {
    p = new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error(`image ${url}`));
      i.src = url;
    });
    images.set(url, p);
  }
  return p;
}

/** First URL that answers with real content (the dev server falls back to index.html for misses). */
export function loadText(urls: string[]): Promise<string> {
  const key = urls.join('|');
  let p = texts.get(key);
  if (!p) {
    p = (async () => {
      for (const u of urls) {
        const r = await fetch(u).catch(() => undefined);
        if (!r?.ok) continue;
        const t = await r.text();
        if (!t.trimStart().startsWith('<!')) return t;
      }
      throw new Error(`not found: ${urls[0]}`);
    })();
    texts.set(key, p);
  }
  return p;
}

/** A file shipped in both places: content/_dlcbundle/<name> or /apk/<name>. */
export const bundleUrls = (name: string) => [contentUrl(`_dlcbundle/${name}`), `/apk/${name}`];

export async function loadBundleImage(name: string): Promise<HTMLImageElement> {
  for (const u of bundleUrls(name)) {
    try { return await loadImage(u); } catch { /* try next */ }
  }
  throw new Error(`image ${name}`);
}

export const BATTLE_UI = contentUrl('battle/battle_ui.png');
export const battleArt = (name: string) => contentUrl(`battle/${name}`);
