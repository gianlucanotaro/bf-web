// work/re/MENU_UI_SPEC.md#title-screenstitlets
import { imageAsset, layoutAsset } from '../../ui/chromeAssets.ts';

export const titleLayout = 'layout_title';
export const titleBackground = 'title/title2_logo_iph5.png';
export const titlePrompt = 'title/title_msg.png';

export const titleAssets = [
  layoutAsset(titleLayout),
  imageAsset(titleBackground),
  imageAsset(titlePrompt),
];
