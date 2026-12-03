// Static MissionBattle art and layout (work/re/BATTLE_UI_SPEC.md).
// Unit and wave assets depend on the party and MissionStart reply.
import { battleArt, BATTLE_UI } from '../../battle/view/assets.ts';
import { imageAsset, textAsset } from '../../ui/chromeAssets.ts';
import { DIALOG_ART } from '../../ui/widgets/dialog.ts';

export const battleBackground = (image: string) => `dungeon/${image || 'dungeon_battle_10100.jpg'}`;

export const battleAssets = (background: string) => [
  textAsset('_dlcbundle/layout_battle.csv'),
  imageAsset(battleBackground(background)),
  { kind: 'image' as const, url: BATTLE_UI },
  ...[
    'battle_header_ip5.png', 'battle_target_mark.png', 'battle_dead.png',
    'battle_menu_btn1.png', 'battle_menu_btn2.png', 'battle_auto_btn3.png', 'battle_autooff_btn1.png',
    'battle_footer_base_ip5.png', 'battle_footer_frame_ip5.png',
  ].map(file => ({ kind: 'image' as const, url: battleArt(file) })),
  ...[DIALOG_ART.yes.base, DIALOG_ART.yes.label, DIALOG_ART.no.label, DIALOG_ART.ok.label]
    .flatMap(base => [imageAsset(base + '1.png'), imageAsset(base + '2.png')]),
];
