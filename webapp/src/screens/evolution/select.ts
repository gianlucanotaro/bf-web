// Evolution unit select (UnitEvoSelectScene2, layout_unit_evo_select2.csv): the unit grid; units that
// have an evolution recipe are tappable, the rest are dimmed. Tapping opens the detail scene.
import { music } from '../../audio/catalog.ts';
import { loadTable } from '../../data/tables.ts';
import type { Store } from '../../game/store.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { img } from '../../ui/img.ts';
import { Layout } from '../../ui/layout.ts';
import type { Router, Scene } from '../../ui/scene.ts';
import { bindLayout } from '../../ui/widgets/bind.ts';
import { PLATE } from '../../ui/widgets/button.ts';
import { openSortFilter, viewUnits } from '../unitList/view.ts';
import { unitIcon } from '../../ui/widgets/icon.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { scrollList } from '../../ui/widgets/list.ts';
import { evoBackground, selectAssets, selectLayout } from './assets.ts';
import { footerWith } from '../home.ts';

interface EvoRow { unit_id: number; evo_unit_id: number }
interface UnitRow { id: number; unit_name: string; rarity: number; element?: number }

export function evolutionSelectScene(
  store: Store, progression: HeaderProgression, openDetail: (router: Router, userUnitId: string) => void,
): Scene {
  return {
    assets: selectAssets,
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal } = ctx;
      const [layout, evo, units] = await Promise.all([
        Layout.load(selectLayout, 'fit'),
        loadTable<EvoRow>('F_UNIT_EVO_MST', 'UnitEvoMst'),
        loadTable<UnitRow>('F_UNIT_MST', 'UnitMst'),
      ]);
      signal.throwIfAborted();
      const ui = bindLayout(layout, root);
      const mst = new Map(units.map(u => [u.id, u]));
      const evolvable = new Set(evo.filter(r => r.evo_unit_id).map(r => r.unit_id));
      img(root, evoBackground, { x: 0, y: 0, w: 320, h: 568 });
      subHeader(root, 'Evolve Unit', () => void router.pop());
      const cell = ui.box('unit_thum');
      const clip = ui.box('clip_area');
      // Evolvable units first, so the ones that can be used are at the top.
      const roster = () => viewUnits(store, mst as never).sort((a, b) => Number(evolvable.has(b.unit_id)) - Number(evolvable.has(a.unit_id)));
      const picker = scrollList(root, { x: 0, y: cell.y - 4, w: 320, h: clip.y + clip.h - cell.y + 4 }, roster(), (unit, _, box) => {
        const m = mst.get(unit.unit_id);
        const icon = unitIcon(undefined, { ...box, h: cell.h }, {
          unitId: unit.unit_id, rarity: m?.rarity, element: Math.max(1, Number(m?.element ?? 1)), level: unit.unit_lvl,
        });
        icon.title = m?.unit_name ?? '';
        icon.setAttribute('role', 'button');
        const ok = evolvable.has(unit.unit_id);
        if (!ok) icon.style.filter = 'brightness(0.45)';
        icon.style.cursor = ok ? 'pointer' : 'default';
        icon.onclick = () => { if (ok) openDetail(router, String(unit.user_unit_id)); };
        return icon;
      }, { cols: 5, pitchX: 60, pitchY: cell.h + 12, x0: cell.x, y0: 4, cellW: cell.w, cellH: cell.h + 8 });
      textLabel(root, ui.box('unit_num'), `${roster().filter(u => evolvable.has(u.unit_id)).length}/${roster().length}`, { size: 11, align: 'right' });
      ui.button('sort_btn', { base: '/apk/sub_square2_btn', label: 'common/button/sub_square2_btn_sort_label', size: PLATE.square2 }, () => openSortFilter(root, () => picker.update(roster()))).el.style.zIndex = '12';
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  };
}
