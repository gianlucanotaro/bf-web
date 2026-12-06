// Item Mix: one card per unlocked recipe (layout_item_mix.csv): the result, how many you own, its materials with
// owned / needed counts and the Mix button (ItemMix). The recipe list comes from the town's PermitReceipe set.
import { music } from '../../audio/catalog.ts';
import { loadTable } from '../../data/tables.ts';
import type { Store } from '../../game/store.ts';
import type { ItemsService } from '../../game/services/items.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { img, windowFrame } from '../../ui/img.ts';
import type { Scene } from '../../ui/scene.ts';
import { artButton } from '../../ui/widgets/button.ts';
import { alertDialog, confirmDialog } from '../../ui/widgets/dialog.ts';
import { pickCount } from '../../ui/widgets/countPicker.ts';
import { tile } from '../../ui/widgets/itemTile.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { scrollList } from '../../ui/widgets/list.ts';
import { el } from '../../ui/stage.ts';
import { freeWarehouse } from '../../game/warehouse.ts';
import { footerWith } from '../home.ts';
import { mixAssets, mixBackground } from './assets.ts';
import { canMix, maxMix, mixCards, mixCsv, stockOf, type MixCard, type RecipeMst } from './viewModel.ts';

interface ItemRow { id: number; name: string; thumbnail: string; item_type: number; description: string }

export type MixKind = 'item' | 'sphere';

export function itemMixScene(kind: MixKind, store: Store, progression: HeaderProgression, items: ItemsService): Scene {
  return {
    assets: mixAssets,
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal, onDispose } = ctx;
      const [itemRows, recipes] = await Promise.all([loadTable<ItemRow>('F_ITEM_MST', 'ItemMst'), loadTable<RecipeMst>('F_RECIPE_MST', 'ReceipeMst')]);
      signal.throwIfAborted();
      const mst = new Map(itemRows.map(r => [Number(r.id), r]));
      const isSphere = (id: number) => [3, 6].includes(Number(mst.get(id)?.item_type));
      img(root, mixBackground, { x: 0, y: 0, w: 320, h: 568 });
      const body = el('div', { x: 0, y: 0, w: 320, h: 568 }, root);
      subHeader(root, kind === 'sphere' ? 'Sphere Mix' : 'Item Mix', () => void router.pop());
      const name = (id: number) => mst.get(id)?.name ?? `Item ${id}`;

      async function mix(card: MixCard): Promise<void> {
        const r = card.recipe;
        const m = mst.get(r.item_id);
        // "Craft again" (MyTownItemMixScene::continueMix): after a craft, offer the same recipe while the stock allows.
        for (;;) {
          const stock = stockOf(freeWarehouse(store));
          const karma = Number(store.get('team').karma ?? 0);
          const most = maxMix(card, stock, karma);
          if (most < 1) { await alertDialog(root, 'You do not have the materials for this recipe.', { signal }); return; }
          const n = most === 1 ? 1 : await pickCount(root, {
            name: name(r.item_id), description: m?.description, thumbnail: m?.thumbnail ?? '', owned: stock.get(r.item_id) ?? 0,
            min: 1, max: most, value: 1, okLabel: 'Craft', detail: k => `${k}× craft${r.karma ? ` · ${k * r.karma} Karma` : ''}`, signal,
          });
          if (!n) return;
          if (!await confirmDialog(root, `Craft ${name(r.item_id)} ×${n * r.item_count}?${r.karma ? ` (${n * r.karma} Karma)` : ''}`, { signal })) return;
          try {
            await items.mix(mixCsv(r.id, n));
          } catch (e) {
            console.warn('item mix', e);
            await alertDialog(root, 'The recipe could not be crafted.', { signal });
            return;
          }
          await alertDialog(root, `${name(r.item_id)} ×${n * r.item_count} crafted.`, { signal, title: 'Crafted' });
          if (maxMix(card, stockOf(freeWarehouse(store)), Number(store.get('team').karma ?? 0)) < 1) return;
          if (!await confirmDialog(root, 'Craft it again?', { signal })) return;
        }
      }

      function render(): void {
        body.replaceChildren();
        const stock = stockOf(freeWarehouse(store));
        const cards = mixCards(recipes, new Set(store.get('recipes').keys()), id => isSphere(id) === (kind === 'sphere'));
        if (!cards.length) textLabel(body, { x: 20, y: 200, w: 280, h: 40 }, kind === 'sphere' ? 'No sphere recipes are unlocked yet.' : 'No recipes are unlocked yet.', { size: 12, align: 'center' });
        scrollList(body, { x: 0, y: 156, w: 320, h: 366 }, cards, (card, _i, box) => {
          const c = el('div', { x: box.x, y: box.y, w: 320, h: 170 });
          const r = card.recipe;
          const m = mst.get(r.item_id);
          windowFrame(c, { x: 15, y: 18, w: 290, h: 150 });
          textLabel(c, { x: 18, y: 0, w: 200, h: 16 }, `Recipe ${r.id}`, { size: 10 });
          tile(c, { x: 26, y: 26, w: 50, h: 50 }, m?.thumbnail ?? '', stock.get(r.item_id) ?? 0);
          textLabel(c, { x: 86, y: 28, w: 120, h: 16 }, name(r.item_id), { size: 12 });
          textLabel(c, { x: 86, y: 46, w: 120, h: 14 }, `Owned ${stock.get(r.item_id) ?? 0}${r.item_count > 1 ? ` · makes ${r.item_count}` : ''}`, { size: 9 });
          textLabel(c, { x: 26, y: 80, w: 268, h: 28 }, m?.description ?? '', { size: 9, wrap: true });
          textLabel(c, { x: 26, y: 112, w: 120, h: 12 }, 'Materials', { size: 9 });
          card.materials.forEach((mat, i) => {
            const have = stock.get(mat.item) ?? 0;
            textLabel(c, { x: 26 + (i % 2) * 140, y: 126 + Math.floor(i / 2) * 13, w: 140, h: 12 }, `${name(mat.item)} ${have}/${mat.need}`, { size: 9, color: have >= mat.need ? '#ffffff' : '#ff8080' });
          });
          if (r.karma) textLabel(c, { x: 210, y: 46, w: 90, h: 12 }, `${r.karma} Karma`, { size: 9, align: 'right' });
          const ok = canMix(card, stock, Number(store.get('team').karma ?? 0));
          const b = artButton(c, { x: 214, y: 26, w: 80, h: 28 }, { text: 'Mix' }, () => mix(card));
          b.setDisabled(!ok);
          return c;
        }, { pitchY: 170, cellH: 170 });
      }
      render();
      onDispose(store.subscribe('items', render));
      onDispose(store.subscribe('recipes', render));
      onDispose(store.subscribe('team', render));
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  };
}
