// Item Mix art (MyTownItemMixScene / ItemMixScene, layout_item_mix.csv).
import { chromeAssets, imageAsset, layoutAsset, subHeaderAssets, textAsset } from '../../ui/chromeAssets.ts';

export const mixLayout = 'layout_item_mix';
export const mixBackground = 'common/base.jpg';

import { countPickerAssets } from '../../ui/widgets/countPicker.ts';

export const mixAssets = [
  ...countPickerAssets, ...chromeAssets, ...subHeaderAssets, layoutAsset(mixLayout), textAsset('/apk/num16_s_font.fnt'),
  ...[mixBackground, 'common/item_frame_bg.png', '/apk/num16_s_font.png', ...Array.from({ length: 8 }, (_, i) => `common/item_frame_${i}.png`)].map(imageAsset),
];
