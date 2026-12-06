// Equip Sphere art (ItemSphereEqpListScene, layout_item_sphere_eqp_list.csv / _select.csv; work/re/SPHERE_SPEC.md).
import { chromeAssets, imageAsset, layoutAsset, subHeaderAssets, textAsset } from '../../ui/chromeAssets.ts';

export const sphereListLayout = 'layout_item_sphere_eqp_list';
export const sphereSelectLayout = 'layout_item_sphere_eqp_select';
export const sphereBackground = 'common/base.jpg';
export const rowFrame = '/apk/list_frame0.png';
export const equipLabel = 'item_sphere_eqp/eqp_btn_label';

export const sphereAssets = [
  ...chromeAssets, ...subHeaderAssets, layoutAsset(sphereListLayout), layoutAsset(sphereSelectLayout), textAsset('/apk/num16_s_font.fnt'),
  ...[
    sphereBackground, rowFrame, '/apk/sub_m_btn1.png', '/apk/sub_m_btn2.png', '/apk/sub_square2_btn1.png', '/apk/sub_square2_btn2.png',
    'common/button/sub_square2_btn_sort_label1.png', 'common/button/sub_square2_btn_sort_label2.png',
    `${equipLabel}1.png`, `${equipLabel}2.png`, '/apk/unit_common_plate.png', '/apk/num16_s_font.png', 'common/attribute_mark.png',
    ...Array.from({ length: 8 }, (_, i) => `common/item_frame_${i}.png`),
  ].map(imageAsset),
];
