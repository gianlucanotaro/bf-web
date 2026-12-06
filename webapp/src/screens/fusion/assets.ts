// Fusion (Power Fusion) art and layouts (work/re/FUSION_SPEC.md).
import { chromeAssets, imageAsset, layoutAsset, subHeaderAssets, textAsset } from '../../ui/chromeAssets.ts';

/** The fusion screen: the base unit centred and five material slots (elem_unit0..4). The client also ships a
 *  ten-slot layout_unit_mix_mn10.csv, which is not what this game version shows. */
export const mainLayout = 'layout_unit_mix_main';
/** Base / material pickers (UnitMixBaseSelect / UnitMixElemSelect). */
export const baseSelectLayout = 'layout_unit_mix_base_select';
export const elemSelectLayout = 'layout_unit_mix_elem_select';
export const resultLayout = 'layout_unit_mix_result';
export const fusionBackground = 'common/base.jpg';
export const platform = 'party_edit/unit_table.png';
/** setLayoutControl: ope_info_frame is filled with unit_common_plate.png. */
export const infoFrame = '/apk/unit_common_plate.png';
export const infoPlate = 'unit_mix/unit_mix_plate.png';
export const barBase = 'unit_mix/unit_mix_bar_base.png';
export const barGauge = 'unit_mix/unit_mix_bar_gauge.png';
/** Whole-button art (plate + label), states 1 / 2. */
export const mixButton = 'unit_mix/unit_mix_btn_label';
export const baseChangeButton = 'unit_mix/base_change_btn_label';
export const continueButton = 'unit_mix/unit_continue_btn_label';

const common = [
  fusionBackground, platform, infoFrame, infoPlate, barBase, barGauge,
  `${mixButton}1.png`, `${mixButton}2.png`, `${baseChangeButton}1.png`, `${baseChangeButton}2.png`,
  `${continueButton}1.png`, `${continueButton}2.png`, 'unit_mix/status_window.png', 'unit_mix/status_display_btn_label1.png', 'unit_mix/status_display_btn_label2.png',
  '/apk/sub_m_btn1.png', '/apk/sub_m_btn2.png', '/apk/sub_square2_btn1.png', '/apk/sub_square2_btn2.png', 'common/button/sub_square2_btn_sort_label1.png', 'common/button/sub_square2_btn_sort_label2.png',
  '/apk/num16_s_font.png', 'common/attribute_mark.png',
  ...Array.from({ length: 8 }, (_, i) => `common/item_frame_${i}.png`),
];

const base = (layout: string) => [
  ...chromeAssets, ...subHeaderAssets, layoutAsset(layout), textAsset('/apk/num16_s_font.fnt'),
  ...common.map(imageAsset),
];
export const mainAssets = base(mainLayout);
export const pickAssets = [...base(baseSelectLayout), layoutAsset(elemSelectLayout)];
export const resultAssets = base(resultLayout);
