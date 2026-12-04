// Squad edit art and layouts (work/re/SQUAD_SPEC.md). Unit art is added per unit at runtime.
import { chromeAssets, imageAsset, layoutAsset, subHeaderAssets, textAsset } from '../../ui/chromeAssets.ts';

/** PartyEditTopScene2::initialize @0x1913f58 loads layout_party_edit_top2.csv. */
export const topLayout = 'layout_party_edit_top2';
/** PartyEditListScene2::initialize @0x190cda8 loads layout_party_edit_list.csv. */
export const listLayout = 'layout_party_edit_list';
export const squadBackground = 'common/base.jpg';
/** setPartyDeck @0x191493c: unit_table.png under each party_unit slot. */
export const unitTable = 'party_edit/unit_table.png';
/** setPartyCost @0x191cc5c: plate_total_cost.png behind cost_num. */
export const costPlate = 'party_edit/plate_total_cost.png';
/** partyName @0x191a49c: deck_name_label.png at party_name_frame. */
export const nameLabel = 'common/deck_name_label.png';
/** positionMark @0x1916a58: home_position_mark.png (on/off halves). */
export const pageMark = 'home/home_position_mark.png';
/** setLeaderIcon @0x191f304: LeaderMark4 frame. */
export const leaderMark = '/apk/LeaderMark4_118x32.png';
/** setPartyDeck: leader_burst_label.png at leader_skill_label. */
export const skillPanel = 'common/leader_burst_label.png';
/** party_status_char_short.png: 30px rows Lv. / HP / COST / ATK / DEF / REC (2x art). */
export const statChar = 'party_edit/party_status_char.png';
export const costChar = 'party_edit/party_status_char_short.png';
export const positionLabel = 'party_edit/layout_change_btn_label';
/** setLayoutControl @0x1917d20: sub_square2_btn plate + leader_change_btn_label. */
export const squareBase = '/apk/sub_square2_btn';
export const leaderLabel = 'party_edit/leader_change_btn_label';
export const arrowLeft = '/apk/ArrowLeft_51x55.png';
export const arrowRight = '/apk/ArrowRight_51x55.png';
/** PartyEditListScene2::setupRemoveUnitButton @0x1911688. */
export const removeFrame = 'common/remove_frame';

export const squadAssets = [
  ...chromeAssets,
  ...subHeaderAssets,
  layoutAsset(topLayout),
  textAsset('/apk/num16_s_font.fnt'),
  ...[
    squadBackground, unitTable, costPlate, nameLabel, pageMark, leaderMark, skillPanel, arrowLeft, arrowRight, statChar, costChar, `${positionLabel}1.png`, `${positionLabel}2.png`,
    '/apk/num16_s_font.png', 'common/attribute_mark.png', 'common/star_rare.png',
    `${squareBase}1.png`, `${squareBase}2.png`, `${leaderLabel}1.png`, `${leaderLabel}2.png`,
    ...Array.from({ length: 8 }, (_, i) => `common/item_frame_${i}.png`),
  ].map(imageAsset),
];

export const pickAssets = [
  ...chromeAssets,
  ...subHeaderAssets,
  layoutAsset(listLayout),
  textAsset('/apk/num16_s_font.fnt'),
  ...[
    squadBackground, '/apk/num16_s_font.png', 'common/attribute_mark.png', `${removeFrame}1.png`, `${removeFrame}2.png`,
    ...Array.from({ length: 8 }, (_, i) => `common/item_frame_${i}.png`),
  ].map(imageAsset),
];
