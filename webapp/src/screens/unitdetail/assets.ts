// Unit detail art and layout (work/re/UNIT_DETAIL_SPEC.md). Unit art URLs are added per unit.
import { chromeAssets, imageAsset, layoutAsset, subHeaderAssets, textAsset } from '../../ui/chromeAssets.ts';

/** UnitDetailUserUnitScene::setStatusInfo @0x1bba36c reads its frames from this layout. */
export const detailLayout = 'layout_unit_detail_userunit';
export const detailBackground = 'common/base.jpg';
/** GameUtils::getStatusCaption @0x119602c: one caption per row (Type, Lv., Next Lv., HP, Atk, Def, Rec, BB Lv., SBB Lv., ...). */
export const statusChar = 'common/status_frame/status_char.png';
/** Row pitch 15 at 1x (rects in getStatusCaption: HP y=45, Atk y=60, ...), i.e. 30px in the 2x art. */
export const STATUS_CHAR = { w: 92, pitch: 30 } as const;
export const CAPTION = { type: 0, lv: 1, nextLv: 2, hp: 3, atk: 4, def: 5, rec: 6 } as const;
/** GameUtils::setStatusFrame @0x1eb90ec: 3-slice frames, m (45px) and up (level-up row). */
export const frameArt = (kind: 'm' | 'up', part: 'l' | 'c' | 'r') => `common/status_frame/status_frame_${kind}_${part}.png`;
/** setStatusInfo: ProgressBarEx base/bar. */
export const barBase = 'unit_mix/unit_mix_bar_base.png';
export const barGauge = 'unit_mix/unit_mix_bar_gauge.png';
/** leader_skill_label / add_extra_skill_base panels; the SBB tab overlays the BB pill. */
export const skillPanel = 'common/leader_burst_label.png';
export const extraPanel = 'common/extra2_label.png';
export const superLabel = 'common/leader_burst_label_super.png';
export const ultimateLabel = 'common/leader_burst_label_ultimate.png';
export const fullArt = (unitId: number) => `unit/img/unit_ills_full_${unitId}.png`;

export const detailAssets = [
  ...chromeAssets,
  ...subHeaderAssets,
  layoutAsset(detailLayout),
  textAsset('/apk/num16_font.fnt'),
  textAsset('/apk/num16_s_font.fnt'),
  ...[
    detailBackground, statusChar, barBase, barGauge, skillPanel, extraPanel, superLabel, ultimateLabel,
    '/apk/num16_font.png', '/apk/num16_s_font.png', 'common/attribute_mark.png', 'common/star_rare.png',
    ...Array.from({ length: 8 }, (_, i) => `common/item_frame_${i}.png`),
    ...(['m', 'up'] as const).flatMap(k => (['l', 'c', 'r'] as const).map(p => frameArt(k, p))),
  ].map(imageAsset),
];
