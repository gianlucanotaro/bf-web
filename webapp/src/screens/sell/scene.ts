// Sell (UnitSellTopScene2, layout_unit_sell_top2.csv): tap units to mark them, the info plate shows the
// Zel they are worth, Sell asks for confirmation and sends UnitSell. Favourites and squad members are greyed.
import { music } from '../../audio/catalog.ts';
import { loadTable } from '../../data/tables.ts';
import type { Store } from '../../game/store.ts';
import type { createUnitsService } from '../../game/services/units.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { img } from '../../ui/img.ts';
import { Layout } from '../../ui/layout.ts';
import type { Scene } from '../../ui/scene.ts';
import { bindLayout } from '../../ui/widgets/bind.ts';
import { artButton, PLATE } from '../../ui/widgets/button.ts';
import { alertDialog, confirmDialog } from '../../ui/widgets/dialog.ts';
import { unitIcon } from '../../ui/widgets/icon.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { scrollList } from '../../ui/widgets/list.ts';
import { openSortFilter, viewUnits } from '../unitList/view.ts';
import { footerWith } from '../home.ts';
import { favoriteIds, squadMembers } from '../unitSets.ts';
import { infoPlate, sellAssets, sellBackground, sellLabel, sellLayout } from './assets.ts';
import { canSell, sellTotal, toggle, type SellMst } from './viewModel.ts';

// The router re-creates a popped-to scene from its factory, so the marks live outside it.
const marked: { ids: string[] } = { ids: [] };

export function sellScene(store: Store, progression: HeaderProgression, units: ReturnType<typeof createUnitsService>): Scene {
  return {
    assets: sellAssets,
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal, onDispose } = ctx;
      const [layout, rows] = await Promise.all([Layout.load(sellLayout, 'fit'), loadTable<SellMst>('F_UNIT_MST', 'UnitMst')]);
      signal.throwIfAborted();
      const ui = bindLayout(layout, root);
      const mst = new Map(rows.map(u => [u.id, u]));
      img(root, sellBackground, { x: 0, y: 0, w: 320, h: 568 });
      subHeader(root, 'Sell Units', () => { marked.ids = []; void router.pop(); });
      const unitList = () => viewUnits(store, mst as never);
      const cell = ui.box('unit_thum');
      const clip = ui.box('clip_area');
      const lock = () => ({ favs: favoriteIds(store), squad: squadMembers(store) });
      let holder = lock();

      const list = scrollList(root, { x: 0, y: cell.y - 4, w: 320, h: clip.y + clip.h - cell.y + 4 }, unitList(), (unit, _, box) => {
        const id = String(unit.user_unit_id);
        const m = mst.get(unit.unit_id);
        const icon = unitIcon(undefined, { ...box, h: cell.h }, {
          unitId: unit.unit_id, rarity: m?.rarity, element: Math.max(1, Number(m?.element ?? 1)), level: unit.unit_lvl,
        });
        icon.title = m?.unit_name ?? '';
        icon.setAttribute('role', 'button');
        icon.style.cursor = 'pointer';
        const ok = canSell(id, holder.favs, holder.squad);
        const on = marked.ids.includes(id);
        if (!ok) icon.style.filter = 'brightness(0.45)';
        else if (on) {
          icon.style.outline = '2px solid #ff5050';
          textLabel(icon, { x: 0, y: 2, w: box.w - 3, h: 12 }, 'SELL', { size: 9, align: 'right', color: '#ff8080' });
        }
        icon.onclick = () => { if (ok) { marked.ids = toggle(marked.ids, id); refresh(); } };
        return icon;
      }, { cols: 5, pitchX: 60, pitchY: cell.h + 12, x0: cell.x, y0: 4, cellW: cell.w, cellH: cell.h + 8 });

      const info = ui.box('ope_info_frame');
      img(root, infoPlate, { x: info.x, y: info.y, w: 320, h: 45 });
      textLabel(root, ui.box('sell_zel'), 'Zel gained', { size: 9 });
      const value = textLabel(root, ui.box('sell_zel_value'), '0', { size: 11 });
      const count = textLabel(root, ui.box('unit_num'), '', { size: 11, align: 'right' });
      const btn = ui.box('sell_btn');
      artButton(root, { x: btn.x, y: btn.y, w: btn.w, h: btn.h }, { base: '/apk/sub_m_btn', label: sellLabel, size: PLATE.subM, text: 'Sell' }, async () => {
        const chosen = marked.ids.filter(id => store.get('units').has(id));
        if (!chosen.length) { await alertDialog(root, 'Select units to sell.', { signal }); return; }
        const total = sellTotal(chosen.map(id => store.get('units').get(id)!.unit_id), mst);
        if (!await confirmDialog(root, `Sell ${chosen.length} unit(s) for ${total} Zel?`, { signal })) return;
        try {
          await units.sell(chosen.map(id => ({ user_unit_id: Number(id) })));
        } catch (e) {
          console.warn('sell', e);
          await alertDialog(root, 'The sale could not be completed.', { signal });
          return;
        }
        marked.ids = [];
        refresh();
        await alertDialog(root, `Sold for ${total} Zel.`, { signal, title: 'Sold' });
      });

      function refresh(): void {
        holder = lock();
        marked.ids = marked.ids.filter(id => store.get('units').has(id));
        list.update(unitList());
        value.set(String(sellTotal(marked.ids.map(id => store.get('units').get(id)!.unit_id), mst)));
        count.set(`${marked.ids.length}/${store.get('units').size}`);
      }
      const sortButton = ui.button('sort_btn', { base: '/apk/sub_square2_btn', label: 'common/button/sub_square2_btn_sort_label', size: PLATE.square2 }, () => openSortFilter(root, refresh));
      sortButton.el.style.zIndex = '12';
      refresh();
      onDispose(store.subscribe('units', refresh));
      onDispose(store.subscribe('favorites', refresh));
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  };
}
