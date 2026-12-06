import { music } from '../../audio/catalog.ts';
import { Layout } from '../../ui/layout.ts';
import { img } from '../../ui/img.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { el, STAGE_H } from '../../ui/stage.ts';
import type { Scene } from '../../ui/scene.ts';
import { bindLayout } from '../../ui/widgets/bind.ts';
import { PLATE } from '../../ui/widgets/button.ts';
import { unitIcon } from '../../ui/widgets/icon.ts';
import { scrollList } from '../../ui/widgets/list.ts';
import type { Store } from '../../game/store.ts';
import { loadTable } from '../../data/tables.ts';
import { footerWith } from '../home.ts';
import { openUnitDetail } from '../routes.ts';
import { sortBase, sortLabel, unitsAssets, unitsBackground, unitsLayout } from './assets.ts';
import { openSortFilter, viewUnits } from '../unitList/view.ts';
import { observeUnitCount } from './viewModel.ts';

interface UnitMstRow { id: number; unit_name: string; rarity: number; element?: number }

export const unitsScene = (store: Store, progression: HeaderProgression): Scene => ({
  assets: unitsAssets,
  bgm: music.home,
  async mount(ctx) {
    const { root, router, signal, onDispose } = ctx;
    const [layout, rows] = await Promise.all([
      Layout.load(unitsLayout, 'fit'),
      loadTable<UnitMstRow>('F_UNIT_MST', 'UnitMst'),
    ]);
    signal.throwIfAborted();
    const ui = bindLayout(layout, root);
    const mst = new Map(rows.map(unit => [unit.id, unit]));
    img(root, unitsBackground, { x: 0, y: 0, w: 320, h: 568 });
    subHeader(root, 'Units', () => void router.back());

    const count = ui.number('unit_num', 'num16_font', '');
    onDispose(observeUnitCount(store, count.set));

    const cell = ui.box('unit_thum');
    // Extend the clip above the first row for the overhanging element marks.
    const clip = { x: 0, y: cell.y - 4, w: 320, h: STAGE_H - 122 - cell.y };
    const roster = () => viewUnits(store, mst as never);
    const list = scrollList(root, clip, roster(), (unit, _, box) => {
      const m = mst.get(unit.unit_id);
      const icon = unitIcon(undefined, { ...box, h: cell.h }, {
        unitId: unit.unit_id, rarity: m?.rarity, element: Math.max(1, Number(m?.element ?? 1)), level: unit.unit_lvl,
      });
      icon.title = m?.unit_name ?? '';
      icon.setAttribute('role', 'button');
      icon.style.cursor = 'pointer';
      icon.onclick = () => void openUnitDetail(router, String(unit.user_unit_id));
      return icon;
    }, {
      cols: 5, pitchX: 60, pitchY: cell.h + 12, x0: cell.x, y0: 4, cellW: cell.w, cellH: cell.h + 8,
    });
    onDispose(store.subscribe('units', () => list.update(roster())));
    onDispose(store.subscribe('favorites', () => list.update(roster())));

    ui.button('sort_btn', { base: sortBase, label: sortLabel, size: PLATE.square2 }, () => openSortFilter(root, () => list.update(roster())));
    await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
  },
});
