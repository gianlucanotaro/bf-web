// Unit menu (UnitTopScene::initialize @0x1ba73e8, layout_unit_top.csv): six tiles, reached from the
// footer's Unit tab. Box = unit list, Edit = squads, Mix = fusion; Sphere is not built yet.
import { music } from '../../audio/catalog.ts';
import type { Store } from '../../game/store.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import { chromeAssets, imageAsset, layoutAsset, subHeaderAssets } from '../../ui/chromeAssets.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { img, labeledButton } from '../../ui/img.ts';
import { Layout } from '../../ui/layout.ts';
import type { Router, Scene } from '../../ui/scene.ts';
import { bindLayout } from '../../ui/widgets/bind.ts';
import { footerWith } from '../home.ts';

const LAYOUT = 'layout_unit_top';
/** setLayoutControl @0x1ba77ec: each tile is main_l_btn1/2 with its unit_top_*_btn label; Sphere uses item_top/sphere_eqp_btn. */
const PLATE = 'common/button/main_l_btn';
const TILES = [
  ['box_btn', 'unit_top/unit_top_box_btn'],
  ['edit_btn', 'unit_top/unit_top_edit_btn'],
  ['mix_btn', 'unit_top/unit_top_mix_btn'],
  ['evo_btn', 'unit_top/unit_top_evo_btn'],
  ['sell_btn', 'unit_top/unit_top_sell_btn'],
  ['sphere_eqp', 'item_top/sphere_eqp_btn'],
] as const;

export interface UnitMenuTargets {
  list(router: Router): void;
  squad(router: Router): void;
  fusion(router: Router): void;
  sell(router: Router): void;
  spheres(router: Router): void;
  evolve(router: Router): void;
  soon(router: Router, title: string): void;
}

export const unitMenuScene = (store: Store, progression: HeaderProgression, go: UnitMenuTargets): Scene => ({
  assets: [
    ...chromeAssets, ...subHeaderAssets, layoutAsset(LAYOUT),
    ...['common/base.jpg', ...[PLATE, ...TILES.map(t => t[1])].flatMap(base => [`${base}1.png`, `${base}2.png`])].map(imageAsset),
  ],
  bgm: music.home,
  async mount(ctx) {
    const { root, router, signal } = ctx;
    const layout = await Layout.load(LAYOUT, 'fit');
    signal.throwIfAborted();
    const ui = bindLayout(layout, root);
    img(root, 'common/base.jpg', { x: 0, y: 0, w: 320, h: 568 });
    subHeader(root, 'Units');
    const action: Record<string, () => void> = {
      box_btn: () => go.list(router),
      edit_btn: () => go.squad(router),
      mix_btn: () => go.fusion(router),
      evo_btn: () => go.evolve(router),
      sell_btn: () => go.sell(router),
      sphere_eqp: () => go.spheres(router),
    };
    for (const [id, base] of TILES) {
      const b = ui.box(id);
      const box = { x: b.x, y: b.y, w: b.w, h: b.h };
      const tile = labeledButton(root, PLATE, base, box, action[id]!);
      tile.setAttribute('aria-label', id);
    }
    await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
  },
});
