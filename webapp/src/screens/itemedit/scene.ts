// Item Edit: the five battle-item slots (top) and the battle items in storage (list). Tap a stored item to move it onto
// the bar (up to its per-slot maximum), tap a slot to return it; Full tops every slot up, Reset empties the bar.
// The edited bar is sent (ItemEdit) when you leave the screen.
import { music } from '../../audio/catalog.ts';
import { loadTable } from '../../data/tables.ts';
import type { Store } from '../../game/store.ts';
import type { ItemsService } from '../../game/services/items.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { img } from '../../ui/img.ts';
import { Layout } from '../../ui/layout.ts';
import type { Scene } from '../../ui/scene.ts';
import { bindLayout } from '../../ui/widgets/bind.ts';
import { artButton, PLATE } from '../../ui/widgets/button.ts';
import { alertDialog } from '../../ui/widgets/dialog.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { scrollList } from '../../ui/widgets/list.ts';
import { el } from '../../ui/stage.ts';
import { tile } from '../../ui/widgets/itemTile.ts';
import { freeWarehouse } from '../../game/warehouse.ts';
import { pickCount } from '../../ui/widgets/countPicker.ts';
import { openItemSortFilter, viewStacks } from '../itemlist/sortFilter.ts';
import { footerWith } from '../home.ts';
import { editAssets, editBackground, editFrame, editFrameBg, editListLayout, editTopLayout, fullLabel, resetLabel } from './assets.ts';
import { addable, addItem, changed, fillAll, removeSlot, resetEdit, startEdit, toRequest, type Edit } from './viewModel.ts';

interface ItemRow { id: number; name: string; thumbnail: string; item_type: number; max_equipped: number }

export function itemEditScene(store: Store, progression: HeaderProgression, items: ItemsService): Scene {
  return {
    assets: editAssets,
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal, onDispose } = ctx;
      const [top, list, rows] = await Promise.all([
        Layout.load(editTopLayout, 'fit'), Layout.load(editListLayout, 'fit'), loadTable<ItemRow>('F_ITEM_MST', 'ItemMst'),
      ]);
      signal.throwIfAborted();
      const mst = new Map(rows.map(r => [Number(r.id), r]));
      const max = (id: number) => Number(mst.get(id)?.max_equipped ?? 0);
      const usable = (id: number) => Number(mst.get(id)?.item_type) === 1 && max(id) > 0;
      img(root, editBackground, { x: 0, y: 0, w: 320, h: 568 });
      const body = el('div', { x: 0, y: 0, w: 320, h: 568 }, root);
      const saved = () => [...store.get('equip').values()];
      const storage = () => {
        const m = new Map<number, number>();
        for (const w of freeWarehouse(store)) if (usable(w.item_id) && w.item_num > 0) m.set(w.item_id, (m.get(w.item_id) ?? 0) + w.item_num);
        return m;
      };
      let edit: Edit = startEdit(saved(), storage());
      let leaving = false;

      async function save(): Promise<boolean> {
        if (!changed(edit, saved())) return true;
        try {
          await items.setLoadout(toRequest(edit));
          return true;
        } catch (e) {
          console.warn('item edit', e);
          await alertDialog(root, 'The item bar could not be saved.', { signal });
          return false;
        }
      }
      const leave = async () => { if (leaving) return; leaving = true; if (await save()) await router.pop(); else leaving = false; };
      subHeader(root, 'Item Edit', () => { void leave(); });

      const n0 = (id: number) => edit.stock.get(id) ?? 0;
      const set = (next: Edit) => { edit = next; render(); };
      function render(): void {
        body.replaceChildren();
        const t = bindLayout(top, body);
        const fb = t.box('item_frame');
        img(body, editFrameBg, { x: 0, y: fb.y, w: 322, h: 75 });
        for (let i = 0; i < 5; i++) {
          const b = t.box(`item_thum${i}`);
          const slot = edit.slots[i]!;
          const holder = slot.item
            ? tile(body, b, mst.get(slot.item)?.thumbnail ?? '', slot.count)
            : el('div', { x: b.x, y: b.y, w: b.w, h: b.h, background: 'rgba(0,0,0,.35)', border: '1px solid #6a5a2a' }, body);
          holder.className = 'btn';
          holder.setAttribute('aria-label', `slot ${i}`);
          holder.onclick = () => set(removeSlot(edit, i));
        }
        img(body, editFrame, { x: 0, y: fb.y, w: 322, h: 75 });
        const fullB = t.box('full_btn'), resetB = t.box('reset_btn');
        artButton(body, { x: fullB.x, y: fullB.y, w: fullB.w, h: fullB.h }, { base: '/apk/sub_m_btn', label: fullLabel, size: PLATE.subM, text: 'Full' }, () => set(fillAll(edit, max)));
        artButton(body, { x: resetB.x, y: resetB.y, w: resetB.w, h: resetB.h }, { base: '/apk/sub_m_btn', label: resetLabel, size: PLATE.subM, text: 'Reset' }, () => set(resetEdit(edit)));

        const l = bindLayout(list, body);
        const cell = l.box('warehouse_item_thum');
        // The original shows the stored items in a separate list scene; here they sit under the buttons.
        const listY = resetB.y + resetB.h + 6;
        const stored = viewStacks([...edit.stock].filter(([id, n]) => usable(id) && n > 0).map(([item, total]) => ({ item, total, rows: [] })), mst as never).map(s => [s.item, s.total] as const);
        if (!stored.length) textLabel(body, { x: 20, y: listY + 10, w: 280, h: 30 }, 'No battle items in storage.', { size: 11, align: 'center' });
        const sortBtn = l.button('sort_btn', { base: '/apk/sub_square2_btn', label: 'common/button/sub_square2_btn_sort_label', size: PLATE.square2 }, () => openItemSortFilter(root, render));
        sortBtn.el.style.zIndex = '12';
        scrollList(body, { x: 0, y: listY, w: 320, h: l.box('footer_ticker').y - listY }, stored, ([id, n], _i, box) => {
          const c = tile(el('div', { x: box.x, y: box.y, w: box.w, h: box.h }), { x: 0, y: 0, w: cell.w, h: cell.h }, mst.get(id)?.thumbnail ?? '', n);
          const wrap = c.parentElement!;
          wrap.className = 'btn';
          wrap.setAttribute('aria-label', `item ${id}`);
          wrap.title = mst.get(id)?.name ?? '';
          wrap.onclick = async () => {
            const room = addable(edit, id, max);
            if (room <= 0) return;
            const m = mst.get(id)!;
            const n = room === 1 ? 1 : await pickCount(root, { name: m.name, thumbnail: m.thumbnail, owned: n0(id), max: room, value: room, description: `Up to ${max(id)} per slot`, signal });
            if (n) set(addItem(edit, id, max, n));
          };
          return wrap;
        }, { cols: 5, pitchX: 63, pitchY: cell.h + 12, x0: cell.x, y0: 4, cellW: cell.w, cellH: cell.h + 8 });
      }
      render();
      onDispose(() => { if (!leaving && changed(edit, saved())) void items.setLoadout(toRequest(edit)).catch(e => console.warn('item edit', e)); });
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  };
}
