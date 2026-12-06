// Item Box (browse everything you own, tap for details) and Item Sell (tap a stack, pick a count, sell for Zel).
import { music } from '../../audio/catalog.ts';
import { loadTable } from '../../data/tables.ts';
import type { Store } from '../../game/store.ts';
import type { ItemsService } from '../../game/services/items.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { img, windowFrame } from '../../ui/img.ts';
import { Layout } from '../../ui/layout.ts';
import type { Scene } from '../../ui/scene.ts';
import { bindLayout } from '../../ui/widgets/bind.ts';
import { artButton, PLATE } from '../../ui/widgets/button.ts';
import { alertDialog, confirmDialog } from '../../ui/widgets/dialog.ts';
import { pickCount } from '../../ui/widgets/countPicker.ts';
import { tile } from '../../ui/widgets/itemTile.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { scrollList } from '../../ui/widgets/list.ts';
import { el } from '../../ui/stage.ts';
import { freeWarehouse } from '../../game/warehouse.ts';
import { footerWith } from '../home.ts';
import { boxLayout, infoPlate, listAssets, listBackground, sellLabel, sellLayout } from './assets.ts';
import { openItemSortFilter, viewStacks } from './sortFilter.ts';
import { lockedItems, sellable, sellEntries, sellTotal, stacks, toggleLock, type ItemMstRow, type Stack } from './viewModel.ts';

export type ListMode = 'box' | 'sell';
// The router re-creates a popped-to scene from its factory, so the marks live outside it.
const marks = new Map<number, number>();

export function itemListScene(mode: ListMode, store: Store, progression: HeaderProgression, items: ItemsService): Scene {
  return {
    assets: listAssets,
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal, onDispose } = ctx;
      const [layout, rows] = await Promise.all([Layout.load(mode === 'box' ? boxLayout : sellLayout, 'fit'), loadTable<ItemMstRow>('F_ITEM_MST', 'ItemMst')]);
      signal.throwIfAborted();
      const mst = new Map(rows.map(r => [Number(r.id), r]));
      img(root, listBackground, { x: 0, y: 0, w: 320, h: 568 });
      const body = el('div', { x: 0, y: 0, w: 320, h: 568 }, root);
      subHeader(root, mode === 'box' ? 'Item Box' : 'Sell Items', () => { marks.clear(); void router.pop(); });
      const locked = () => new Set([...store.get('itemFavorites').values()].filter(f => f.favorite).map(f => f.instance_id));
      /** Rows that may be sold (box: every row). */
      const rowsNow = () => freeWarehouse(store);
      const all = (): Stack[] => (mode === 'sell' ? sellable(rowsNow(), mst, locked()) : stacks(rowsNow(), mst));
      /** Stacks locked in full: shown dimmed in the sell list, never selectable. */
      const onlyLocked = (): Stack[] => {
        const free = new Set(all().map(s => s.item));
        return mode === 'sell' ? stacks(rowsNow().filter(r => locked().has(r.instance_id)), mst).filter(s => !free.has(s.item)) : [];
      };

      function popup(content: (parent: HTMLElement, close: () => void) => void): void {
        const dim = el('div', { x: 0, y: 0, w: 320, h: 568, zIndex: '30', background: 'rgba(0,0,0,0.6)' }, root);
        windowFrame(dim, { x: 20, y: 150, w: 280, h: 220 });
        content(dim, () => dim.remove());
      }
      const header = (parent: HTMLElement, s: Stack) => {
        const m = mst.get(s.item)!;
        tile(parent, { x: 34, y: 166, w: 51, h: 51 }, m.thumbnail, s.total);
        textLabel(parent, { x: 94, y: 168, w: 196, h: 16 }, m.name, { size: 12 });
        textLabel(parent, { x: 94, y: 186, w: 196, h: 40, }, m.description, { size: 9, wrap: true });
      };
      function detail(s: Stack): void {
        popup((p, close) => {
          header(p, s);
          textLabel(p, { x: 34, y: 232, w: 252, h: 14 }, `Sells for ${mst.get(s.item)?.sell_price ?? 0} Zel each`, { size: 10 });
          const isLocked = s.rows.length > 0 && s.rows.every(r => locked().has(r.instance_id));
          artButton(p, { x: 34, y: 316, w: 120, h: 42 }, { text: isLocked ? 'Unlock' : 'Lock' }, async () => {
            try { await items.setFavorites(toggleLock(rowsNow(), locked(), s.item)); close(); } catch (e) { console.warn('item lock', e); await alertDialog(root, 'The lock could not be saved.', { signal }); }
          });
          artButton(p, { x: 166, y: 316, w: 120, h: 42 }, { text: 'OK' }, close);
        });
      }
      async function pick(s: Stack): Promise<void> {
        const m = mst.get(s.item)!;
        const price = Number(m.sell_price ?? 0);
        const n = await pickCount(root, {
          name: m.name, description: m.description, thumbnail: m.thumbnail, owned: s.total, min: 0, max: s.total,
          value: marks.get(s.item) ?? Math.min(1, s.total), detail: k => `${k} × ${price} = ${k * price} Zel`, okLabel: 'Select', signal,
        });
        if (n === undefined) return;
        if (n > 0) marks.set(s.item, n); else marks.delete(s.item);
        render();
      }

      function render(): void {
        body.replaceChildren();
        const ui = bindLayout(layout, body);
        const cell = ui.box('warehouse_item_thum');
        const data = viewStacks([...all(), ...onlyLocked()], mst);
        const fullyLocked = new Set(onlyLocked().map(s => s.item));
        for (const id of [...marks.keys()]) if (!all().some(s => s.item === id)) marks.delete(id);
        const num = ui.box('item_num');
        textLabel(body, { x: num.x - 70, y: num.y, w: num.w + 70, h: num.h }, `Items ${data.reduce((t, s) => t + s.total, 0)}`, { size: 11, align: 'right' });
        const bottom = mode === 'sell' ? ui.box('ope_info_frame').y : ui.box('footer_ticker').y;
        if (!data.length) textLabel(body, { x: 20, y: cell.y + 10, w: 280, h: 30 }, 'You have no items.', { size: 12, align: 'center' });
        scrollList(body, { x: 0, y: cell.y - 4, w: 320, h: bottom - cell.y + 4 }, data, (s, _i, box) => {
          const wrap = el('div', { x: box.x, y: box.y, w: box.w, h: box.h });
          const m = mst.get(s.item)!;
          const t = tile(wrap, { x: 0, y: 0, w: cell.w, h: cell.h }, m.thumbnail, s.total);
          wrap.className = 'btn';
          wrap.setAttribute('aria-label', `item ${s.item}`);
          wrap.title = m.name;
          const n = marks.get(s.item);
          if (n) {
            t.style.outline = '2px solid #ff5050';
            textLabel(t, { x: 0, y: 2, w: cell.w - 3, h: 12 }, `SELL ${n}`, { size: 9, align: 'right', color: '#ff8080' });
          }
          const lockedRows = s.rows.some(r => locked().has(r.instance_id)) || fullyLocked.has(s.item);
          if (lockedRows) textLabel(t, { x: 2, y: 2, w: 30, h: 12 }, 'LOCK', { size: 8, color: '#ffe080' });
          if (fullyLocked.has(s.item)) t.style.filter = 'brightness(0.45)';
          wrap.onclick = () => (mode === 'box' ? detail(s) : fullyLocked.has(s.item) ? undefined : void pick(s));
          return wrap;
        }, { cols: 5, pitchX: 63, pitchY: cell.h + 12, x0: cell.x, y0: 4, cellW: cell.w, cellH: cell.h + 8 });
        const sortBtn = ui.button('sort_btn', { base: '/apk/sub_square2_btn', label: 'common/button/sub_square2_btn_sort_label', size: PLATE.square2 }, () => openItemSortFilter(root, render));
        sortBtn.el.style.zIndex = '12';
        if (mode === 'sell') {
          const info = ui.box('ope_info_frame');
          img(body, infoPlate, { x: info.x, y: info.y, w: 320, h: 45 });
          textLabel(body, { x: 12, y: info.y + 6, w: 120, h: 14 }, 'Zel gained', { size: 9 });
          textLabel(body, { x: 12, y: info.y + 22, w: 120, h: 16 }, String(sellTotal(marks, mst)), { size: 12 });
          artButton(body, { x: 109, y: info.y + 2, w: 102, h: 42 }, { base: '/apk/sub_m_btn', label: sellLabel, size: PLATE.subM, text: 'Sell' }, async () => {
            const entries = sellEntries(marks, all());
            if (!entries.length) { await alertDialog(root, 'Select items to sell.', { signal }); return; }
            const total = sellTotal(marks, mst);
            if (!await confirmDialog(root, `Sell ${marks.size} kind(s) of item for ${total} Zel?`, { signal })) return;
            try {
              await items.sell(entries);
            } catch (e) {
              console.warn('item sell', e);
              await alertDialog(root, 'The sale could not be completed.', { signal });
              return;
            }
            marks.clear();
            render();
            await alertDialog(root, `Sold for ${total} Zel.`, { signal, title: 'Sold' });
          });
        }
      }
      render();
      onDispose(store.subscribe('items', render));
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  };
}
