// Gift box (PresentTopScene, layout_present_top.csv; work/re/GIFTS_SPEC.md).
// initSubHeader @0x193ffa8 titles it PRESENT_TOP ("Presents"). setPresentList @0x193ba6c builds one
// row per waiting present inside scroll_area: list_frame1 panel (base_panel), thumbnail
// (present_thum, PresentCommon::createThumbnail), name (present_name), note (present_note),
// arrival date (ins_date), a list_frame2b separator and the receive_btn; package_btn claims all.
// touchBegan @0x1944348 shows NO_PRESENT when the box is empty and PRESENT_UNIT_NG /
// PRESENT_ITEM_NG when the server refuses for capacity. Back pops.
import { music } from '../../audio/catalog.ts';
import type { UserPresentInfo } from '../../api/generated.ts';
import { loadTable } from '../../data/tables.ts';
import type { Store } from '../../game/store.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { img } from '../../ui/img.ts';
import { Layout } from '../../ui/layout.ts';
import type { LayoutItem } from '../../ui/layoutCsv.ts';
import type { Scene } from '../../ui/scene.ts';
import { el } from '../../ui/stage.ts';
import { bindLayout } from '../../ui/widgets/bind.ts';
import { artButton } from '../../ui/widgets/button.ts';
import { alertDialog } from '../../ui/widgets/dialog.ts';
import { itemIcon, unitIcon } from '../../ui/widgets/icon.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { scrollList } from '../../ui/widgets/list.ts';
import { footerWith } from '../home.ts';
import {
  background, giftBoxAssets, itemFrameBg, presentLayout, receiveAllArt, receiveArt, rowPanel, separator,
} from './assets.ts';
import { pendingPresents, presentDate, presentKind, presentName, THUMB_ART } from './viewModel.ts';

/** text.csv keys used by the scene. */
export const PRESENT_TOP = 'Presents';
export const NO_PRESENT = 'There are no Gifts to receive.';
const CAPACITY_NG = 'You are at max Unit capacity. Increase your capacity or fuse, evolve or sell Units.';

export interface GiftBox {
  listPresents(): Promise<unknown>;
  claimPresents(ids: readonly string[] | 'all'): Promise<unknown>;
}

interface UnitRow { id: number; unit_name: string; rarity?: number; element?: number }
interface ItemRow { id: number; name: string }

export function giftBoxScene(store: Store, progression: HeaderProgression, gifts: GiftBox): () => Scene {
  return () => ({
    assets: giftBoxAssets,
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal } = ctx;
      const [layout, units, items] = await Promise.all([
        Layout.load(presentLayout, 'body'),
        loadTable<UnitRow>('F_UNIT_MST', 'UnitMst').catch(() => [] as UnitRow[]),
        loadTable<ItemRow>('F_ITEM_MST', 'ItemMst').catch(() => [] as ItemRow[]),
        gifts.listPresents().catch(() => undefined),
      ]);
      signal.throwIfAborted();
      const ui = bindLayout(layout, root);
      const unitMst = new Map(units.map(u => [u.id, u]));
      const itemMst = new Map(items.map(i => [i.id, i]));
      const names = { unit: (id: number) => unitMst.get(id)?.unit_name, item: (id: number) => itemMst.get(id)?.name };

      img(root, background, { x: 0, y: 0, w: 320, h: 568 });
      const heading = subHeader(root, PRESENT_TOP, () => void router.pop());
      const allBox = ui.box('package_btn');
      const allY = Math.max(allBox.y, heading.offsetTop + heading.offsetHeight + 4);
      const scrollBox = ui.box('scroll_area');
      const scrollY = Math.max(scrollBox.y, allY + allBox.h + 4);
      const listBox = { ...scrollBox, y: scrollY, h: scrollBox.h - (scrollY - scrollBox.y) };

      const row = ui.box('base_panel');
      const rel = (id: string): LayoutItem => { const b = ui.box(id); return { ...b, y: b.y - row.y }; };
      const parts = {
        thumb: rel('present_thum'), name: rel('present_name'), note: rel('present_note'),
        date: rel('ins_date'), sep: rel('separate_bar'), receive: rel('receive_btn'),
      };
      const empty = textLabel(root, { ...listBox, h: 20, y: listBox.y + 40 }, NO_PRESENT, { align: 'center', size: 12 });

      const claim = async (ids: readonly string[] | 'all') => {
        try {
          await gifts.claimPresents(ids);
        } catch (e) {
          if (signal.aborted) return;
          const msg = e instanceof Error && /capacity|max/i.test(e.message) ? CAPACITY_NG : `Could not receive the gift. ${e instanceof Error ? e.message : ''}`;
          await alertDialog(root, msg, { signal });
        }
      };

      const renderRow = (p: Readonly<UserPresentInfo>) => {
        const r = el('div', { x: 0, y: 0, w: row.w, h: row.h });
        img(r, rowPanel, { x: 0, y: 0, w: row.w, h: row.h });
        thumbnail(r, parts.thumb, p, unitMst);
        textLabel(r, parts.name, presentName(p, names), { size: 12 });
        img(r, separator, parts.sep);
        textLabel(r, parts.note, p.description, { size: 10, wrap: true, color: '#e8e0c8' });
        textLabel(r, parts.date, presentDate(p), { size: 8, color: '#c8c0a8' });
        artButton(r, parts.receive, receiveArt, () => claim([p.present_id]));
        return r;
      };
      const list = scrollList(root, listBox, [] as Readonly<UserPresentInfo>[], renderRow, { pitchY: row.h, cellH: row.h });
      const all = artButton(root, { ...allBox, y: allY }, receiveAllArt, () => claim('all'));

      const refresh = () => {
        const rows = pendingPresents(store.get('presents').values());
        list.update(rows);
        empty.el.style.display = rows.length ? 'none' : '';
        all.setDisabled(rows.length === 0);
      };
      refresh();
      ctx.onDispose(store.subscribe('presents', refresh));
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  });
}

function thumbnail(parent: HTMLElement, box: LayoutItem, p: Readonly<UserPresentInfo>, units: Map<number, UnitRow>): void {
  const kind = presentKind(p.present_type);
  const id = Number(p.target_id);
  if (kind === 'unit') {
    const m = units.get(id);
    unitIcon(parent, box, { unitId: id, rarity: m?.rarity, element: m?.element });
  } else if (kind === 'item') {
    itemIcon(parent, box, { itemId: id });
  } else {
    img(parent, itemFrameBg, box);
    img(parent, THUMB_ART[kind] ?? THUMB_ART.other!, box);
  }
}
