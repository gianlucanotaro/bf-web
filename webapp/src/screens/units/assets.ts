// Layout and thumbnail art from work/re/MENU_UI_SPEC.md#unit-list-screensunitsts.
import { chromeAssets, imageAsset, textAsset } from '../../ui/chromeAssets.ts';

export const unitsLayout = 'layout_unit_list';
export const unitsBackground = 'common/base.jpg';
export const sortBase = '/apk/sub_square2_btn';
export const sortLabel = 'common/button/sub_square2_btn_sort_label';

// Thumbnail URLs are selected at runtime from the owned roster.
export const unitsAssets = [
  ...chromeAssets,
  textAsset(`_dlcbundle/${unitsLayout}.csv`),
  textAsset('/apk/num16_s_font.fnt'),
  ...[
    unitsBackground, '/apk/header_title_base.png', '/apk/header_back_btn1.png', '/apk/header_back_btn2.png',
    '/apk/num16_s_font.png', 'common/attribute_mark.png',
    ...Array.from({ length: 8 }, (_, i) => `common/item_frame_${i}.png`),
    ...[sortBase, sortLabel].flatMap(path => [`${path}1.png`, `${path}2.png`]),
  ].map(imageAsset),
];
