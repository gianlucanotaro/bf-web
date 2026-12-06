// Item menu (ItemTopScene, layout_item_top.csv): four tiles drawn from item_top/*_btn1/2 art.
import { music } from '../../audio/catalog.ts';
import type { Store } from '../../game/store.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import { chromeAssets, imageAsset, layoutAsset, subHeaderAssets } from '../../ui/chromeAssets.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { button, img } from '../../ui/img.ts';
import { Layout } from '../../ui/layout.ts';
import type { Router, Scene } from '../../ui/scene.ts';
import { bindLayout } from '../../ui/widgets/bind.ts';
import { footerWith } from '../home.ts';

const LAYOUT = 'layout_item_top';
const TILES = ['item_box', 'item_edit', 'item_sell', 'item_mix'] as const;
type Tile = (typeof TILES)[number];

export type ItemMenuTargets = Record<Tile, (router: Router) => void>;

export const itemMenuScene = (store: Store, progression: HeaderProgression, go: ItemMenuTargets): Scene => ({
  assets: [
    ...chromeAssets, ...subHeaderAssets, layoutAsset(LAYOUT), imageAsset('common/base.jpg'),
    ...TILES.flatMap(t => [1, 2].map(n => imageAsset(`item_top/${t}_btn${n}.png`))),
  ],
  bgm: music.home,
  async mount(ctx) {
    const { root, router, signal } = ctx;
    const layout = await Layout.load(LAYOUT, 'fit');
    signal.throwIfAborted();
    const ui = bindLayout(layout, root);
    img(root, 'common/base.jpg', { x: 0, y: 0, w: 320, h: 568 });
    subHeader(root, 'Items');
    for (const id of TILES) {
      const b = ui.box(id);
      button(root, `item_top/${id}_btn`, { x: b.x, y: b.y, w: b.w, h: b.h }, () => go[id](router)).setAttribute('aria-label', id);
    }
    await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
  },
});
