import { music } from '../../audio/catalog.ts';
import { Layout } from '../../ui/layout.ts';
import { img } from '../../ui/img.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { el } from '../../ui/stage.ts';
import type { Scene } from '../../ui/scene.ts';
import { bindLayout } from '../../ui/widgets/bind.ts';
import { artButton, PLATE } from '../../ui/widgets/button.ts';
import { unitIcon } from '../../ui/widgets/icon.ts';
import { scrollList } from '../../ui/widgets/list.ts';
import type { Store } from '../../game/store.ts';
import { loadTable } from '../../data/tables.ts';
import { footerWith } from '../home.ts';
import { openSquad, openUnitDetail } from '../routes.ts';
import { editLabel, sortBase, sortLabel, unitsAssets, unitsBackground, unitsLayout } from './assets.ts';
import { observeUnitCount } from './viewModel.ts';

interface UnitMstRow { id: number; unit_name: string; rarity: number; element?: number }

export const unitsScene = (store: Store, progression: HeaderProgression): Scene => ({
  assets: unitsAssets,
  bgm: music.home,
  async mount(ctx) {
    const { root, router, signal, onDispose } = ctx;
    const [layout, rows] = await Promise.all([
      Layout.load(unitsLayout, 'body'),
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
    const clip = { x: 0, y: cell.y - 4, w: 320, h: 470 - cell.y };
    const list = scrollList(root, clip, [...store.get('units').values()], (unit, _, box) => {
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
    onDispose(store.subscribe('units', units => list.update([...units.values()])));

    // Squad editing entry: sub_m plate with the Edit label, on the sort button's row.
    const sortBox = ui.box('sort_btn');
    artButton(root, { x: 12, y: sortBox.y + sortBox.h / 2 - PLATE.subM.h / 2, w: PLATE.subM.w, h: PLATE.subM.h },
      { base: '/apk/sub_m_btn', label: editLabel, size: PLATE.subM }, () => void openSquad(router));

    ui.button('sort_btn', { base: sortBase, label: sortLabel, size: PLATE.square2 }, () => {});
    await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
  },
});
