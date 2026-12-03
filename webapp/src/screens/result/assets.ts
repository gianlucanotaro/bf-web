// MissionResultScene art and layout (work/re/MENU_UI_SPEC.md).
import { imageAsset, textAsset } from '../../ui/chromeAssets.ts';

export const resultLayout = 'layout_mission_result_top';
export const resultAssets = [
  textAsset(`_dlcbundle/${resultLayout}.csv`),
  textAsset('/apk/num32_font.fnt'),
  ...[
    'common/base.jpg', 'mission_result/mission_result_get_cap_frame.png',
    '/apk/zell_thum.png', 'common/karma_thum.png', 'common/experience_point.png',
    '/apk/dl_bar_frame.png', '/apk/dl_bar.png', '/apk/num32_font.png',
    '/apk/sub_m_btn1.png', '/apk/sub_m_btn2.png', '/apk/ok_btn_label1.png', '/apk/ok_btn_label2.png',
  ].map(imageAsset),
];
