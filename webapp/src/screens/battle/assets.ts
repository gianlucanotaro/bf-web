import { assets, unitPaths } from '../../gfx/assets.ts';
import { animationKey, loadMonsterAnimation, loadUnitAnimation } from '../../gfx/unitAnimator.ts';
import type { Fighter } from '../../battle/engine.ts';
// Static MissionBattle art and layout (work/re/BATTLE_UI_SPEC.md).
// Unit and wave assets depend on the party and MissionStart reply.
import { battleArt, BATTLE_UI, hitEffectUrls } from '../../battle/view/assets.ts';
import { bundleAsset, imageAsset, layoutAsset, textAsset } from '../../ui/chromeAssets.ts';
import { DIALOG_ART } from '../../ui/widgets/dialog.ts';

export const battleBackground = (image: string) => `dungeon/${image || 'dungeon_battle_10100.jpg'}`;

export const battleAssets = (background: string) => [
  layoutAsset('layout_battle'),
  imageAsset(battleBackground(background)),
  { kind: 'image' as const, url: BATTLE_UI },
  ...[
    'battle_header_ip5.png', 'battle_target_mark.png', 'battle_dead.png',
    'battle_menu_btn1.png', 'battle_menu_btn2.png', 'battle_auto_btn3.png', 'battle_autooff_btn1.png',
    'battle_footer_base_ip5.png', 'battle_footer_frame_ip5.png',
  ].map(file => ({ kind: 'image' as const, url: battleArt(file) })),
  ...['battle_damage_font', 'battle_ui_font01', 'battle_ui_font02'].flatMap(name => [
    bundleAsset(`${name}.fnt`, 'text', true), bundleAsset(`${name}.png`, 'image', true),
  ]),
  bundleAsset('battle_recover_font.png', 'image', true),
  ...['drop_battle_crystal', 'drop_heart_crystal', 'drop_zel', 'drop_karma', 'BattleBraveBarstBg', 'BattleBraveBarstBar']
    .flatMap(name => [
      bundleAsset(`${name}.png`, 'image', true),
      bundleAsset(`${name}_cgg.csv`, 'text', true),
      bundleAsset(`${name}_cgs.csv`, 'text', true),
    ]),
  ...['101', '102'].flatMap(id => {
    const { png, cgg, cgs } = hitEffectUrls(id);
    return [imageAsset(png), textAsset(cgg), textAsset(cgs)].map(ref => ({ ...ref, optional: true }));
  }),
  ...['base', 'line_top', 'line_bottom', 'line_left', 'line_right', 'corner_lt', 'corner_rt', 'corner_lb', 'corner_rb']
    .map(part => ({ ...imageAsset(`wide_use/wide_use_frame_${part}.png`), optional: true })),
  ...[DIALOG_ART.yes.base, DIALOG_ART.yes.label, DIALOG_ART.no.label, DIALOG_ART.ok.label]
    .flatMap(base => [imageAsset(base + '1.png'), imageAsset(base + '2.png')]),
];

// Resolve animation candidates with the same loader used by the renderer. This
// pins only the sheets that actually load, including split or borrowed sheets.
export async function preloadBattleAssets(party: Fighter[], waves: Fighter[][], signal: AbortSignal) {
  const lease = assets.scope(signal);
  const everyone = [...party, ...waves.flat()];
  const unitIds = new Set(everyone.filter(fighter => !fighter.art).map(fighter => String(fighter.unitId)));
  const monsters = new Map(everyone.filter(fighter => fighter.art).map(fighter => [animationKey(fighter), fighter.art!]));
  try {
    const [, animations] = await Promise.all([
      lease.load(party.map(fighter => ({ ...imageAsset(unitPaths.battle(String(fighter.unitId))), optional: true }))),
      Promise.all([...unitIds].map(async id => {
        const data = await loadUnitAnimation(id, {}, lease).catch(error => {
          signal.throwIfAborted();
          console.warn('unit anim', id, error);
          return undefined;
        });
        return [id, data] as const;
      })).then(async rows => [...rows, ...await Promise.all([...monsters].map(async ([key, art]) => {
        const data = await loadMonsterAnimation(art, lease).catch(error => {
          signal.throwIfAborted();
          console.warn('monster anim', key, error);
          return undefined;
        });
        return [key, data] as const;
      }))]),
    ]);
    signal.throwIfAborted();
    return { lease, animations: new Map(animations) };
  } catch (error) {
    lease.release();
    throw error;
  }
}
