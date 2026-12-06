// Evolution art and layouts (work/re/EVO_SPEC.md).
import { chromeAssets, imageAsset, layoutAsset, subHeaderAssets, textAsset } from '../../ui/chromeAssets.ts';

/** UnitEvoSelectScene2::initialize @0x1bfa890. */
export const selectLayout = 'layout_unit_evo_select2';
/** UnitEvoDetailScene::initialize @0x1be67d8. */
export const detailLayout = 'layout_unit_evo_detail';
export const playLayout = 'layout_unit_evo_play';
export const resultLayout = 'layout_unit_evo_result';
export const evoBackground = 'common/base.jpg';
export const platform = 'party_edit/unit_table.png';
export const infoPlate = '/apk/unit_common_plate.png';
/** evo button: sub_m_btn plate + unit_evo_btn_label. */
export const evoLabel = 'unit_evo/unit_evo_btn_label';
export const possibleMark = 'unit_evo/evo_possible.png';
export const elemCap = 'unit_evo/evo_elem_cap.png';
export const elemUnitCap = 'unit_evo/evo_elem_unit_cap.png';
export const giftFrame = 'common/gift_frame.png';
export const frameArt = (kind: 'm', part: 'l' | 'c' | 'r') => `common/status_frame/status_frame_${kind}_${part}.png`;

const common = [
  evoBackground, platform, infoPlate, '/apk/sub_m_btn1.png', '/apk/sub_m_btn2.png', `${evoLabel}1.png`, `${evoLabel}2.png`,
  possibleMark, elemCap, elemUnitCap, '/apk/sub_square2_btn1.png', '/apk/sub_square2_btn2.png', 'common/button/sub_square2_btn_sort_label1.png', 'common/button/sub_square2_btn_sort_label2.png', 'common/status_frame/status_char.png', '/apk/num16_s_font.png', 'common/attribute_mark.png',
  'unit_mix/unit_mix_bar_base.png', 'unit_mix/unit_mix_bar_gauge.png', 'common/dl_bar_frame.png', 'common/dl_bar.png',
  'party_edit/party_status_char.png', 'unit_mix/status_window.png',
  ...(['l', 'c', 'r'] as const).map(p => frameArt('m', p)),
  ...Array.from({ length: 8 }, (_, i) => `common/item_frame_${i}.png`),
].map(imageAsset);

const base = (layout: string) => [...chromeAssets, ...subHeaderAssets, layoutAsset(layout), textAsset('/apk/num16_s_font.fnt'), ...common];
export const selectAssets = base(selectLayout);
export const detailAssets = base(detailLayout);
export const playAssets = base(playLayout);
export const resultAssets = base(resultLayout);
