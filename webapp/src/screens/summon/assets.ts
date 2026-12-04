// Summon screens: original layouts and art (work/re/SUMMON_SPEC.md#ui-evidence).
import { chromeAssets, imageAsset, layoutAsset, subHeaderAssets, textAsset } from '../../ui/chromeAssets.ts';

/** SummonsCategorizationScene::initialize @0x1ea60d0 loads both; the banner frame is sp_dungeon_frame. */
export const bannerLayout = 'layout_dungeon_select_sp';
/** SummonsTopScene::initialize @0x16dbaa4 (gate carousel). */
export const gateLayout = 'layout_summons_top';
/** SummonsDetailScene::initialize @0x16a18a4 (the pull confirmation). */
export const detailLayout = 'layout_summons_detail';
/** GachaSummaryScene::initialize @0x169a304 (every awarded unit). */
export const resultLayout = 'layout_gacha_results';

export const menuBackground = 'common/base.jpg';
/** SummonsScrlItem::addObject @0x16d8c24 falls back to this when GachaInfo::getBgImg is empty. */
export const defaultGateArt = 'gacha_rare_bg_img.png';
export const defaultDoorArt = 'gacha_rare_door.png';
export const defaultButtonArt = 'gacha_rare_summons_btn1.png';

/** Gate art from the gacha list (bg_img / btn_img / door_img) lives in content/gacha/. */
export const gachaArt = (file: string) => `gacha/${file}`;
/** "x1.png" → two-state base "x" for ui/img.ts buttons. */
export const buttonBase = (file: string) => gachaArt(file.replace(/1?\.png$/i, ''));

export const plate = '/apk/sub_m_btn';
/** UnitDetailCommentScene::setUnitInfo @0x1bb626c: skip button. */
export const skipLabel = 'common/button/skip_btn_label';
/** GachaSummaryScene::initialize @0x169a304: continue button. */
export const continueLabel = 'unit_mix/unit_continue_btn_label';

/** GameUtils::getArrowLeft/Right (SummonsTopScene::setSummonsInfo @0x16dbc74) play these SAMs. */
export const arrowSams = ['ArrowLeft', 'ArrowRight'] as const;

/** Played by SummonsDetailScene::touchBegan @0x16a72d4 when the pull starts. */
export const revealMusic = 'bf119_zin_gatya.mp3';

const plates = [plate].flatMap(base => [`${base}1.png`, `${base}2.png`]);

export const bannerAssets = [
  ...chromeAssets, ...subHeaderAssets,
  layoutAsset(bannerLayout),
  imageAsset(menuBackground),
];

export const gateAssets = [
  ...chromeAssets, ...subHeaderAssets,
  layoutAsset(gateLayout),
  imageAsset(menuBackground),
];

export const detailAssets = [
  ...chromeAssets, ...subHeaderAssets,
  layoutAsset(detailLayout),
  imageAsset(menuBackground),
];

export const revealAssets = [
  ...plates.map(imageAsset),
  ...[skipLabel].flatMap(base => [imageAsset(`${base}1.png`), imageAsset(`${base}2.png`)]),
];

export const resultAssets = [
  ...chromeAssets, ...subHeaderAssets,
  layoutAsset(resultLayout),
  textAsset('/apk/num16_s_font.fnt'),
  ...[
    menuBackground, '/apk/num16_s_font.png', 'common/attribute_mark.png', 'common/star_rare.png',
    ...Array.from({ length: 8 }, (_, i) => `common/item_frame_${i}.png`),
    ...plates,
    ...[continueLabel].flatMap(base => [`${base}1.png`, `${base}2.png`]),
  ].map(imageAsset),
];
