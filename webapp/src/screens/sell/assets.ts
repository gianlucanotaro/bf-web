// Sell screen art and layout (UnitSellTopScene2, layout_unit_sell_top2.csv; work/re/SELL_SPEC.md).
import { chromeAssets, imageAsset, layoutAsset, subHeaderAssets, textAsset } from '../../ui/chromeAssets.ts';

export const sellLayout = 'layout_unit_sell_top2';
export const sellBackground = 'common/base.jpg';
export const infoPlate = '/apk/unit_common_plate.png';
/** sell_btn: sub_m_btn plate with the Sell label (2x art, 204x84). */
export const sellLabel = 'common/button/sell_btn_label';

export const sellAssets = [
  ...chromeAssets, ...subHeaderAssets, layoutAsset(sellLayout), textAsset('/apk/num16_s_font.fnt'),
  ...[
    sellBackground, infoPlate, '/apk/sub_m_btn1.png', '/apk/sub_m_btn2.png', '/apk/sub_square2_btn1.png', '/apk/sub_square2_btn2.png', 'common/button/sub_square2_btn_sort_label1.png', 'common/button/sub_square2_btn_sort_label2.png', `${sellLabel}1.png`, `${sellLabel}2.png`,
    '/apk/num16_s_font.png', 'common/attribute_mark.png',
    ...Array.from({ length: 8 }, (_, i) => `common/item_frame_${i}.png`),
  ].map(imageAsset),
];
