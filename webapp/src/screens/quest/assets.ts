// Runtime layout and art from work/re/MENU_UI_SPEC.md#quest-dungeon-select-screensquestts-questscreen
// and #quest-mission-select-screensquestts-missionlistscreen.
import { chromeAssets, imageAsset, layoutAsset, subHeaderAssets } from '../../ui/chromeAssets.ts';

export const dungeonLayout = 'layout_dungeon_select';
export const missionLayout = 'layout_mission_select2';
export const areaFrame = 'mission_select/area_name_frame.png';
export const dungeonFrame = 'mission_select/dungeon_name_frame_off.png';
export const dungeonLight = 'mission_select/dungeon_name_frame_light.png';
export const missionBackground = 'common/base.jpg';
export const missionFrame = 'mission_select/mission_frame_off.png';
export const missionLight = 'mission_select/mission_frame_light.png';
export const arrowLeft = 'mission_select/arrow_left.png';
export const arrowRight = 'mission_select/arrow_right.png';
export const clearMark = 'mission_select/clear.png';
export const homePlate = '/apk/sub_s_btn';
export const homeLabel = 'common/button/home_btn_label';

const questChrome = [
  ...chromeAssets,
  ...subHeaderAssets,
  imageAsset(clearMark),
];

// The area background comes from AreaMst and loads at runtime.
export const dungeonAssets = [
  ...questChrome,
  layoutAsset(dungeonLayout),
  ...[areaFrame, dungeonFrame, dungeonLight, arrowLeft, arrowRight].map(imageAsset),
];

export const missionAssets = [
  ...questChrome,
  layoutAsset(missionLayout),
  ...[missionBackground, missionFrame, missionLight].map(imageAsset),
  ...[homePlate, homeLabel].flatMap(base => [imageAsset(base + '1.png'), imageAsset(base + '2.png')]),
];
