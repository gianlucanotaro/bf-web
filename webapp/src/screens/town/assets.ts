// My Town art: the baked town picture (mytown_top/mytown_base.jpg), the karma-injection screen (layout_mytown_facility_ext.csv)
// and the Music House (layout_mytown_sound_room.csv).
import { chromeAssets, imageAsset, layoutAsset, subHeaderAssets, textAsset } from '../../ui/chromeAssets.ts';

export const townBackground = 'mytown_top/mytown_base.jpg';
export const extLayout = 'layout_mytown_facility_ext';
export const soundLayout = 'layout_mytown_sound_room';
export const EXT = 'mytown_facility_ext';
export const LOCATE_ICON: Record<number, string> = { 1: 'locate_mount', 2: 'locate_lake', 3: 'locate_field', 4: 'locate_forest' };

const extImages = ['exp_frame1', 'exp_frame2', 'exp_full', 'facility_item', 'facility_sphere', 'karma_injection_btn1', 'karma_injection_btn2',
  'locate_field', 'locate_forest', 'locate_lake', 'locate_mount', 'select_facility_arrow', 'select_facility_arrow_light', 'select_facility_frame'];

export const townAssets = [...chromeAssets, ...subHeaderAssets, imageAsset(townBackground), imageAsset('common/base.jpg'), textAsset('/apk/num16_s_font.fnt'), imageAsset('/apk/num16_s_font.png')];
export const extAssets = [...chromeAssets, ...subHeaderAssets, layoutAsset(extLayout), imageAsset('common/base.jpg'), ...extImages.map(n => imageAsset(`${EXT}/${n}.png`))];
export const soundAssets = [...chromeAssets, ...subHeaderAssets, layoutAsset(soundLayout), imageAsset('common/base.jpg'), imageAsset('/apk/list_frame0.png'),
  ...[1, 2, 3, 4].map(n => imageAsset(`mytown_sound/sound_icon_${n}.png`))];
