// work/re/MENU_UI_SPEC.md#new-player-screenscreatets
import { STARTERS } from '../../game/session.ts';
import { imageAsset, textAsset } from '../../ui/chromeAssets.ts';

export const createLayout = 'layout_user_create';
export const createBackground = 'common/base.jpg';
export const cardBackground = 'common/base2.jpg';
export const nameFrame = 'common/handle_name_frame.png';
export const createPlate = '/apk/sub_m_btn';
export const createLabel = 'common/button/sub_m_btn_decide_label';
export const starterArt = (id: number) => `unit/img/unit_ills_full_${id}.png`;

export const createAssets = [
  textAsset(`_dlcbundle/${createLayout}.csv`),
  imageAsset(createBackground),
  imageAsset(cardBackground),
  imageAsset(nameFrame),
  imageAsset('common/attribute_mark.png'),
  ...['base', 'line_top', 'line_bottom', 'line_left', 'line_right', 'corner_lt', 'corner_rt', 'corner_lb', 'corner_rb']
    .map(part => imageAsset(`wide_use/wide_use_frame_${part}.png`)),
  ...[createPlate, createLabel].flatMap(base => [imageAsset(`${base}1.png`), imageAsset(`${base}2.png`)]),
  // Unit names are resolved by loadTable using the runtime table index.
  ...STARTERS.map(({ unitId }) => imageAsset(starterArt(unitId))),
];
