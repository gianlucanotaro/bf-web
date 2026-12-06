// Item Edit art (ItemEditTopScene, layout_item_edit_top.csv / _list.csv; work/re/ITEM_SPEC.md).
import { chromeAssets, imageAsset, layoutAsset, subHeaderAssets, textAsset } from '../../ui/chromeAssets.ts';

export const editTopLayout = 'layout_item_edit_top';
export const editListLayout = 'layout_item_edit_list';
export const editBackground = 'common/base.jpg';
export const editFrame = 'item_edit/item_frame_edit.png';
export const editFrameBg = 'item_edit/item_frame_edit_bg.png';
export const fullLabel = 'common/button/full_tank_btn_label';
export const resetLabel = 'item_edit/reset_btn_label';

import { countPickerAssets } from '../../ui/widgets/countPicker.ts';

export const editAssets = [
  ...countPickerAssets, ...chromeAssets, ...subHeaderAssets, layoutAsset(editTopLayout), layoutAsset(editListLayout), textAsset('/apk/num16_s_font.fnt'),
  ...[
    editBackground, editFrame, editFrameBg, '/apk/sub_m_btn1.png', '/apk/sub_m_btn2.png', '/apk/sub_square2_btn1.png', '/apk/sub_square2_btn2.png',
    'common/button/sub_square2_btn_sort_label1.png', 'common/button/sub_square2_btn_sort_label2.png',
    `${fullLabel}1.png`, `${fullLabel}2.png`, `${resetLabel}1.png`, `${resetLabel}2.png`,
    'common/item_frame_bg.png', '/apk/num16_s_font.png',
    ...Array.from({ length: 8 }, (_, i) => `common/item_frame_${i}.png`),
  ].map(imageAsset),
];
