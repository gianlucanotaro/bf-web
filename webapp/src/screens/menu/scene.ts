// Main menu (MenuScene, layout_menu.csv), opened from Home's Menu button: the tiles are menu/menu_*_btn1/2 art. Tiles that
// lead to screens that exist open them; the rest show the "coming soon" page.
import { music } from '../../audio/catalog.ts';
import type { Store } from '../../game/store.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import { chromeAssets, imageAsset, layoutAsset, subHeaderAssets } from '../../ui/chromeAssets.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { button, img } from '../../ui/img.ts';
import { Layout } from '../../ui/layout.ts';
import type { Router, Scene } from '../../ui/scene.ts';
import { bindLayout } from '../../ui/widgets/bind.ts';
import { artButton } from '../../ui/widgets/button.ts';
import { STAGE_H } from '../../ui/stage.ts';
import { footerWith } from '../home.ts';

const LAYOUT = 'layout_menu';
/** layout id -> art; `daily_task` and `archive` share a slot in the layout (two client versions), only daily_task is used. */
const TILES: readonly (readonly [id: string, art: string, target: keyof MenuTargets])[] = [
  ['player_btn', 'menu_player_btn', 'player'], ['daily_task', 'menu_brave_btn', 'dailyTasks'], ['official', 'menu_official_btn', 'official'],
  ['unit_dict_btn', 'menu_unit_dict_btn', 'unitDict'], ['item_dict_btn', 'menu_item_dict_btn', 'itemDict'], ['config_btn', 'menu_config_btn', 'config'],
  ['help_btn', 'menu_help_btn', 'help'], ['credit_btn', 'menu_credit_btn', 'credit'], ['special', 'menu_archive_btn', 'achievements'],
];
export interface MenuTargets {
  player(r: Router): void; dailyTasks(r: Router): void; official(r: Router): void; unitDict(r: Router): void; itemDict(r: Router): void;
  config(r: Router): void; help(r: Router): void; credit(r: Router): void; achievements(r: Router): void; memoirs(r: Router): void; frontier(r: Router): void; guild(r: Router): void; raid(r: Router): void;
}

export const menuScene = (store: Store, progression: HeaderProgression, go: MenuTargets): Scene => ({
  assets: [
    ...chromeAssets, ...subHeaderAssets, layoutAsset(LAYOUT), imageAsset('common/base.jpg'),
    ...TILES.flatMap(([, art]) => [1, 2].map(n => imageAsset(`menu/${art}${n}.png`))),
  ],
  bgm: music.home,
  async mount(ctx) {
    const { root, router, signal } = ctx;
    const layout = await Layout.load(LAYOUT, 'fit');
    signal.throwIfAborted();
    const ui = bindLayout(layout, root);
    img(root, 'common/base.jpg', { x: 0, y: 0, w: 320, h: 568 });
    subHeader(root, 'Menu');
    for (const [id, art, target] of TILES) {
      const b = ui.box(id);
      button(root, `menu/${art}`, { x: b.x, y: b.y, w: b.w, h: b.h }, () => go[target](router)).setAttribute('aria-label', id);
    }
    // Not in the original menu layout: the story replay gallery gets a plain button under the tiles.
    artButton(root, { x: 30, y: STAGE_H - 57 - 44, w: 120, h: 30 }, { text: 'Memoirs' }, () => go.memoirs(router)).el.setAttribute('aria-label', 'memoirs');
    artButton(root, { x: 170, y: STAGE_H - 57 - 44, w: 120, h: 30 }, { text: 'Frontier' }, () => go.frontier(router)).el.setAttribute('aria-label', 'frontier');
    artButton(root, { x: 30, y: STAGE_H - 57 - 80, w: 120, h: 30 }, { text: 'Guild' }, () => go.guild(router)).el.setAttribute('aria-label', 'guild');
    artButton(root, { x: 170, y: STAGE_H - 57 - 80, w: 120, h: 30 }, { text: 'Raid' }, () => go.raid(router)).el.setAttribute('aria-label', 'raid');
    await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
  },
});
