// Layout, button states, and menu window order from work/re/MENU_UI_SPEC.md#home-screenshomets.
import { chromeAssets, imageAsset, layoutAsset } from '../../ui/chromeAssets.ts';

export const homeLayout = 'layout_home2';
export const homeBackground = '/apk/base.jpg';
export const slotBackground = 'home/home_character_frame_bg.png';
export const partyFrame = 'home/home_character_frame.png';
export const pageMark = 'home/home_position_mark.png';
export const buttonStates = ['3.png', '4.png'] satisfies [string, string];

export const homeButtons = [
  { id: 'menu_new_btn', art: 'home/home_new_btn_menu', title: 'Menu' },
  { id: 'mission_new_btn', art: 'home/home_new_btn_mission', title: 'Daily Tasks' },
  { id: 'overlay_menu_new_btn', art: 'home/home_new_btn_shortcut' },
  { id: 'exchange_menu_new_btn', art: 'home/home_new_btn_exchange', title: 'Exchange' },
  { id: 'notice_new_btn', art: 'home/home_new_btn_info', title: 'News' },
  { id: 'present_new_btn', art: 'home/home_new_btn_box', title: 'Gift Box' },
];

export const homeWindows = [
  { art: 'home/home_win_arena2.png', title: 'Arena' },
  { art: 'home/new_home_win_quest.png' },
  { art: 'home/home_win_gate.png', title: 'Vortex Gate' },
  { art: 'home/home_win_smn_lab.png', title: 'Summoner Lab' },
];

// Owned unit art depends on the live roster and loads when a slot is drawn.
export const homeAssets = [
  ...chromeAssets,
  layoutAsset(homeLayout),
  ...[homeBackground, slotBackground, partyFrame, pageMark].map(imageAsset),
  ...homeWindows.map(({ art }) => imageAsset(art)),
  ...homeButtons.flatMap(({ art }) => buttonStates.map(suffix => imageAsset(art + suffix))),
];
