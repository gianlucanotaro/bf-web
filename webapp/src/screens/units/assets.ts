// Layout and thumbnail art from work/re/MENU_UI_SPEC.md#unit-list-screensunitsts.
import { chromeAssets, imageAsset, layoutAsset, subHeaderAssets, textAsset } from '../../ui/chromeAssets.ts';

export const unitsLayout = 'layout_unit_list';
export const unitsBackground = 'common/base.jpg';
export const sortBase = '/apk/sub_square2_btn';
export const sortLabel = 'common/button/sub_square2_btn_sort_label';

export const editLabel = 'common/button/sub_m_btn_edit_label';

// Thumbnail URLs are selected at runtime from the owned roster.
export const unitsAssets = [
  ...chromeAssets,
  ...subHeaderAssets,
  layoutAsset(unitsLayout),
  textAsset('/apk/num16_s_font.fnt'),
  ...[
    unitsBackground,
    '/apk/num16_s_font.png', 'common/attribute_mark.png',
    ...Array.from({ length: 8 }, (_, i) => `common/item_frame_${i}.png`),
    ...[sortBase, sortLabel, editLabel, '/apk/sub_m_btn'].flatMap(path => [`${path}1.png`, `${path}2.png`]),
  ].map(imageAsset),
];
