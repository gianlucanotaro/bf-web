import { assets, bundleUrls, contentUrl } from '../../gfx/assets.ts';
export { bundleUrls };

export const loadImage = assets.image;

export async function loadText(urls: readonly string[]): Promise<string> {
  for (const url of urls) {
    try { return await assets.text(url); } catch { /* try next */ }
  }
  throw new Error(`not found: ${urls[0]}`);
}

export async function loadBundleImage(name: string): Promise<HTMLImageElement> {
  for (const url of bundleUrls(name)) {
    try { return await loadImage(url); } catch { /* try next */ }
  }
  throw new Error(`image ${name}`);
}

export const BATTLE_UI = contentUrl('battle/battle_ui.png');
export const battleArt = (name: string) => contentUrl(`battle/${name}`);

export function hitEffectUrls(id: string) {
  return {
    png: contentUrl(`effect/img/effect_anime_${id}.png`),
    cgg: contentUrl(`effect/cgg/effect_cgg_${id}.csv`),
    cgs: contentUrl(`effect/cgs/effect_cgs_${id}.csv`),
  };
}
