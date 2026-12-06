// Item Box / Item Sell art (ItemBoxListScene, ItemSellListScene; layout_item_box_list.csv / layout_item_sell_list.csv).
import { chromeAssets, imageAsset, layoutAsset, subHeaderAssets, textAsset } from '../../ui/chromeAssets.ts';

export const boxLayout = 'layout_item_box_list';
export const sellLayout = 'layout_item_sell_list';
export const listBackground = 'common/base.jpg';
export const infoPlate = '/apk/unit_common_plate.png';
export const sellLabel = 'common/button/sell_btn_label';

import { countPickerAssets } from '../../ui/widgets/countPicker.ts';

export const listAssets = [
  ...countPickerAssets, ...chromeAssets, ...subHeaderAssets, layoutAsset(boxLayout), layoutAsset(sellLayout), textAsset('/apk/num16_s_font.fnt'),
  ...[
    listBackground, infoPlate, '/apk/sub_square2_btn1.png', '/apk/sub_square2_btn2.png', 'common/button/sub_square2_btn_sort_label1.png', 'common/button/sub_square2_btn_sort_label2.png', '/apk/sub_m_btn1.png', '/apk/sub_m_btn2.png', `${sellLabel}1.png`, `${sellLabel}2.png`,
    'common/item_frame_bg.png', '/apk/num16_s_font.png',
    ...Array.from({ length: 8 }, (_, i) => `common/item_frame_${i}.png`),
  ].map(imageAsset),
];
