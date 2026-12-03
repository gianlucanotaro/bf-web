import type { AssetRef } from './scene.ts';
import { artUrl } from './img.ts';

export const imageAsset = (path: string): AssetRef => ({ url: artUrl(path), kind: 'image' });
export const textAsset = (path: string): AssetRef => ({ url: artUrl(path), kind: 'text' });

export const chromeAssets = [
  textAsset('_dlcbundle/layout_header.csv'),
  textAsset('_dlcbundle/layout_footer.csv'),
  imageAsset('header/header_ui.png'),
  textAsset('/apk/num16_font.fnt'),
  imageAsset('/apk/num16_font.png'),
  ...['footer_base', 'footer_btn'].flatMap(name => [
    textAsset(`footer/${name}.plist`), imageAsset(`footer/${name}.png`),
  ]),
];
