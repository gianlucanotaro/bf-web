import { bundleUrls } from '../gfx/assets.ts';
import type { AssetRef } from './scene.ts';
import { artUrl } from './img.ts';

export const imageAsset = (path: string): AssetRef => ({ url: artUrl(path), kind: 'image' });
export const textAsset = (path: string): AssetRef => ({ url: artUrl(path), kind: 'text' });

export function bundleAsset(name: string, kind: AssetRef['kind'], optional = false): AssetRef {
  const [url, fallback] = bundleUrls(name);
  return { url, kind, fallback: [fallback], optional };
}

export const layoutAsset = (name: string): AssetRef => bundleAsset(`${name}.csv`, 'text');
export const subHeaderAssets = ['header_title_base.png', 'header_back_btn1.png', 'header_back_btn2.png']
  .map(name => imageAsset(`/apk/${name}`));

export const chromeAssets = [
  layoutAsset('layout_header'),
  layoutAsset('layout_footer'),
  imageAsset('header/header_ui.png'),
  textAsset('/apk/num16_font.fnt'),
  imageAsset('/apk/num16_font.png'),
  ...['footer_base', 'footer_btn'].flatMap(name => [
    textAsset(`footer/${name}.plist`), imageAsset(`footer/${name}.png`),
  ]),
];
