// Equip Sphere: the list of spheres you own (free copies and worn ones), Equip opens the unit picker
// (layout_item_sphere_eqp_select), picking a unit sends ItemSphereEqp. Tapping a worn sphere's unit takes it off.
import { music } from '../../audio/catalog.ts';
import { loadTable } from '../../data/tables.ts';
import type { UserUnitInfo } from '../../api/generated.ts';
import type { Store } from '../../game/store.ts';
import type { ItemsService } from '../../game/services/items.ts';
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
import { el } from '../../ui/stage.ts';
import { openSortFilter, viewUnits } from '../unitList/view.ts';
import { freeWarehouse } from '../../game/warehouse.ts';
import { footerWith } from '../home.ts';
import { equipLabel, rowFrame, sphereAssets, sphereBackground, sphereListLayout, sphereSelectLayout } from './assets.ts';
import { equipSphere, isSphere, unequipSphere, wearers, type SphereMst, type Wearer } from './viewModel.ts';

interface UnitRow { id: number; unit_name: string; rarity?: number; element?: number }
interface Row { item: number; count: number; wearer?: Wearer }

// The router re-creates a popped-to scene from its factory, so the pick lives outside it.
const state: { picking?: { item: number; from?: Wearer } } = {};

export function spheresScene(store: Store, progression: HeaderProgression, items: ItemsService): Scene {
  return {
    assets: sphereAssets,
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal, onDispose } = ctx;
      const [listLayout, selectLayout, itemRows, unitRows] = await Promise.all([
        Layout.load(sphereListLayout, 'fit'), Layout.load(sphereSelectLayout, 'fit'),
        loadTable<SphereMst>('F_ITEM_MST', 'ItemMst'), loadTable<UnitRow>('F_UNIT_MST', 'UnitMst'),
      ]);
      signal.throwIfAborted();
      const mst = new Map(itemRows.filter(isSphere).map(m => [Number(m.id), m]));
      const units = new Map(unitRows.map(u => [u.id, u]));
      img(root, sphereBackground, { x: 0, y: 0, w: 320, h: 568 });
      const body = el('div', { x: 0, y: 0, w: 320, h: 568 }, root);
      const title = subHeader(root, 'Equip Sphere', () => {
        if (state.picking) { state.picking = undefined; render(); } else void router.pop();
      });
      void title;

      const rows = (): Row[] => {
        const list = [...store.get('units').values()];
        const free = new Map<number, number>();
        for (const w of freeWarehouse(store)) if (mst.has(w.item_id) && w.item_num > 0) free.set(w.item_id, (free.get(w.item_id) ?? 0) + w.item_num);
        const out: Row[] = [...free].map(([item, count]) => ({ item, count }));
        for (const [item, ws] of wearers(list)) if (mst.has(item)) for (const wearer of ws) out.push({ item, count: 1, wearer });
        return out.sort((a, b) => a.item - b.item || Number(!!a.wearer) - Number(!!b.wearer));
      };
      const unitById = (id: number) => store.get('units').get(String(id));

      async function send(packed: string, done: string): Promise<void> {
        try {
          await items.equipSpheres(packed);
        } catch (e) {
          console.warn('equip sphere', e);
          await alertDialog(root, 'The change could not be saved.', { signal });
          return;
        }
        state.picking = undefined;
        render();
        void done;
      }

      function renderList(): void {
        const ui = bindLayout(listLayout, body);
        const clip = ui.box('clip_area');
        const data = rows();
        if (!data.length) textLabel(body, { x: 20, y: clip.y + 20, w: 280, h: 40 }, 'You have no spheres.', { size: 12, align: 'center' });
        scrollList(body, { x: 0, y: clip.y, w: 320, h: clip.h }, data, (row, _i, cell) => {
          const m = mst.get(row.item)!;
          const c = el('div', { x: cell.x, y: cell.y, w: 320, h: 75 });
          img(c, rowFrame, { x: 0, y: 0, w: 320, h: 75 });
          // Row template from layout_item_sphere_eqp_list.csv (design px / 2, relative to the 640x150 sphere_frame).
          const T: Record<string, [number, number, number, number]> = {
            sphere_thum: [10, 12, 51, 51], sphere_name: [79.5, 12, 184.5, 14.5], sphere_desc: [64.5, 26, 181.5, 35],
            eqp_btn: [252, 15.5, 56, 45], unit_thum: [254.5, 12, 51, 51], cnt_base: [280.5, 13, 29.5, 18],
          };
          const rel = (id: string) => { const [x, y, w, h] = T[id]!; return { x, y, w, h }; };
          img(c, `item/${m.thumbnail}`, rel('sphere_thum'));
          textLabel(c, rel('sphere_name'), m.name, { size: 12 });
          textLabel(c, rel('sphere_desc'), m.description, { size: 9 });
          if (row.wearer) {
            const u = unitById(row.wearer.userUnitId);
            const um = u && units.get(u.unit_id);
            if (u) {
              const t = rel('unit_thum');
              const icon = unitIcon(c, t, { unitId: u.unit_id, rarity: um?.rarity, element: Math.max(1, Number(um?.element ?? 1)), level: u.unit_lvl });
              icon.className = 'btn';
              icon.onclick = async () => {
                if (!await confirmDialog(root, `Take ${m.name} off ${um?.unit_name ?? 'this unit'}?`, { signal })) return;
                await send(unequipSphere(u, row.wearer!.slot), 'removed');
              };
            }
          } else {
            textLabel(c, rel('cnt_base'), `×${row.count}`, { size: 10, align: 'right' });
            const b = rel('eqp_btn');
            artButton(c, { x: b.x, y: b.y, w: b.w, h: b.h }, { base: '/apk/sub_square2_btn', label: equipLabel, size: PLATE.square2, text: 'Equip' }, () => {
              state.picking = { item: row.item };
              render();
            });
          }
          return c;
        }, { pitchY: 75, cellH: 75 });
      }

      function renderSelect(): void {
        const pick = state.picking!;
        const m = mst.get(pick.item)!;
        const ui = bindLayout(selectLayout, body);
        const cell = ui.box('unit_thum');
        const unitList = () => viewUnits(store, units as never);
        textLabel(body, { x: 14, y: cell.y - 20, w: 200, h: 14 }, `Equip ${m.name} on…`, { size: 11 });
        const list = scrollList(body, { x: 0, y: cell.y - 4, w: 320, h: ui.box('footer_ticker').y - cell.y + 4 }, unitList(), (u: UserUnitInfo, _i, box) => {
          const um = units.get(u.unit_id);
          const icon = unitIcon(undefined, { ...box, h: cell.h }, { unitId: u.unit_id, rarity: um?.rarity, element: Math.max(1, Number(um?.element ?? 1)), level: u.unit_lvl });
          icon.title = um?.unit_name ?? '';
          icon.className = 'btn';
          const worn = [u.equipitem_id, u.equipitem_id2].filter(Boolean);
          if (worn.length) textLabel(icon, { x: 0, y: 2, w: box.w - 3, h: 12 }, `◆${worn.length}`, { size: 9, align: 'right', color: '#ffe080' });
          icon.onclick = async () => {
            const from = pick.from && unitById(pick.from.userUnitId);
            const r = equipSphere(u, pick.item, mst, from && pick.from ? { ...from, ...pick.from } : undefined);
            if (!r.ok) { await alertDialog(root, r.reason, { signal }); return; }
            await send(r.packed, 'equipped');
          };
          return icon;
        }, { cols: 5, pitchX: 60, pitchY: cell.h + 12, x0: cell.x, y0: 4, cellW: cell.w, cellH: cell.h + 8 });
        const sort = ui.button('sort_btn', { base: '/apk/sub_square2_btn', label: 'common/button/sub_square2_btn_sort_label', size: PLATE.square2 }, () => openSortFilter(root, () => list.update(unitList())));
        sort.el.style.zIndex = '12';
      }

      function render(): void {
        body.replaceChildren();
        if (state.picking) renderSelect(); else renderList();
      }
      render();
      onDispose(store.subscribe('units', render));
      onDispose(store.subscribe('items', render));
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  };
}
