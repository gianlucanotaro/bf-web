// Randall achievements (layout_randall_achievement_*.csv): Records (the achievement lists with Receive / Receive All),
// Trade (hand Zel, Karma, units or spheres to Randall for Merit Points) and the Merit shop (buy units and items with Merit).
import { music } from '../../audio/catalog.ts';
import { loadTable } from '../../data/tables.ts';
import type { DefineMst, GetAchievementInfoResp } from '../../api/generated.ts';
import type { Store } from '../../game/store.ts';
import type { AchievementsService } from '../../game/services/achievements.ts';
import { MODE } from '../../game/services/achievements.ts';
import { freeWarehouse } from '../../game/warehouse.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import { chromeAssets, imageAsset, subHeaderAssets } from '../../ui/chromeAssets.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { img } from '../../ui/img.ts';
import type { Scene } from '../../ui/scene.ts';
import { artButton } from '../../ui/widgets/button.ts';
import { countPickerAssets, pickCount } from '../../ui/widgets/countPicker.ts';
import { alertDialog, confirmDialog } from '../../ui/widgets/dialog.ts';
import { unitIcon } from '../../ui/widgets/icon.ts';
import { tile } from '../../ui/widgets/itemTile.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { scrollList } from '../../ui/widgets/list.ts';
import { el, STAGE_H } from '../../ui/stage.ts';
import { footerWith } from '../home.ts';
import { favoriteIds, squadMembers } from '../unitSets.ts';
import {
  CATEGORY_NAMES, categories, claimRequests, claimable, dedicateSubject, entries, maxBuy, maxDedicate, merit, progressText, remaining, rewardOf,
  type Subject, type Trade, type UserSubject, type UserTrade,
} from './viewModel.ts';

type Tab = 'records' | 'trade' | 'shop';
const view: { tab: Tab; category: number } = { tab: 'records', category: 1 };

export function achievementsScene(store: Store, progression: HeaderProgression, ach: AchievementsService, defines: () => DefineMst | undefined): Scene {
  return {
    assets: [...countPickerAssets, ...chromeAssets, ...subHeaderAssets, imageAsset('common/base.jpg'), imageAsset('/apk/list_frame0.png')],
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal, onDispose } = ctx;
      const [items, unitRows] = await Promise.all([
        loadTable<{ id: number; name: string; thumbnail: string; item_type: number }>('F_ITEM_MST', 'ItemMst').catch(() => []),
        loadTable<{ id: number; unit_name: string; rarity?: number; element?: number }>('F_UNIT_MST', 'UnitMst').catch(() => []),
      ]);
      signal.throwIfAborted();
      const itemById = new Map(items.map(i => [Number(i.id), i]));
      const unitById = new Map(unitRows.map(u => [Number(u.id), u]));
      img(root, 'common/base.jpg', { x: 0, y: 0, w: 320, h: 568 });
      const body = el('div', { x: 0, y: 0, w: 320, h: 568 }, root);
      subHeader(root, 'Achievements', () => void router.pop());
      let list: GetAchievementInfoResp | undefined;
      let shop: GetAchievementInfoResp | undefined;
      const points = () => (shop ?? list)?.achievementInfo.id ?? 0;

      async function load(): Promise<void> {
        try {
          list = await ach.load(MODE.subjects);
          shop = await ach.load(MODE.shop);
        } catch (e) { console.warn('achievements', e); }
        render();
      }
      const fail = (text: string) => alertDialog(root, text, { signal });

      async function receive(rows: ReturnType<typeof claimable>): Promise<void> {
        if (!rows.length) return;
        try {
          // Receive All sends one claim whose subject_id is the comma list of the page (a live capture does the same).
          const first = claimRequests(rows)[0]!;
          await ach.receive(rows.length === 1 ? [first] : [{ ...first, subject_id: rows.map(r => r.subject.id).join(',') }]);
        } catch (e) { console.warn('receive', e); await fail('The reward could not be claimed.'); }
        await load();
      }
      async function dedicate(condType: 4 | 5, label: string, own: number, perPoint: number, cap: number): Promise<void> {
        const subject = dedicateSubject((list?.subjectMst ?? []) as readonly Subject[], condType);
        const most = maxDedicate(own, perPoint, cap, 0);
        if (!subject || most <= 0) { await fail(`You have no ${label} to trade.`); return; }
        const steps = most / perPoint;
        const n = steps === 1 ? 1 : await pickCount(root, { name: `Trade ${label}`, description: `${perPoint} ${label} = 1 Merit Point`, thumbnail: '', owned: own, min: 1, max: steps, value: steps, okLabel: 'Trade', detail: k => `${k * perPoint} ${label} → ${k} Merit Points`, signal });
        if (!n || !await confirmDialog(root, `Trade ${n * perPoint} ${label} for ${n} Merit Points?`, { signal })) return;
        try { await ach.deliver({ condType, subjectId: String(subject.id), amount: n * perPoint, points: n }); } catch (e) { console.warn('deliver', e); await fail('The trade could not be completed.'); }
        await load();
      }
      /** Pick units (or sphere rows) to hand over: a tick grid, then Trade. */
      function pickGoods(kind: 'units' | 'spheres'): void {
        const subject = dedicateSubject((list?.subjectMst ?? []) as readonly Subject[], kind === 'units' ? 8 : 6);
        const dim = el('div', { x: 0, y: 0, w: 320, h: 568, zIndex: '40', background: 'rgba(0,0,0,0.85)' }, root);
        const chosen = new Set<number>();
        type Cand = { id: number; unit: ReturnType<typeof store.get<'units'>> extends ReadonlyMap<string, infer U> ? U : never } | { id: number; row: ReturnType<typeof freeWarehouse>[number] };
        const cands: Cand[] = kind === 'units'
          ? [...store.get('units').values()].filter(u => !favoriteIds(store).has(String(u.user_unit_id)) && !squadMembers(store).has(String(u.user_unit_id))).map(u => ({ id: u.user_unit_id, unit: u }))
          : freeWarehouse(store).filter(w => [3, 6].includes(Number(itemById.get(w.item_id)?.item_type))).map(w => ({ id: w.instance_id, row: w }));
        const draw = () => {
          dim.replaceChildren();
          textLabel(dim, { x: 14, y: 100, w: 292, h: 16 }, kind === 'units' ? 'Pick units to trade' : 'Pick spheres to trade', { size: 13, align: 'center' });
          textLabel(dim, { x: 14, y: 120, w: 292, h: 14 }, `${chosen.size} selected`, { size: 10, align: 'center', color: '#ffe080' });
          scrollList(dim, { x: 0, y: 140, w: 320, h: STAGE_H - 57 - 140 - 56 }, cands, (c, _i, box) => {
            const wrap = el('div', { x: box.x, y: box.y, w: box.w, h: box.h });
            wrap.className = 'btn';
            wrap.setAttribute('aria-label', `pick ${c.id}`);
            if ('unit' in c) { const m = unitById.get(c.unit.unit_id); unitIcon(wrap, { x: 0, y: 0, w: 51, h: 51 }, { unitId: c.unit.unit_id, rarity: m?.rarity, element: Math.max(1, Number(m?.element ?? 1)), level: c.unit.unit_lvl }); }
            else tile(wrap, { x: 0, y: 0, w: 51, h: 51 }, itemById.get(c.row.item_id)?.thumbnail ?? '', 1);
            if (chosen.has(c.id)) wrap.style.outline = '2px solid #ffe060';
            wrap.onclick = () => { if (chosen.has(c.id)) chosen.delete(c.id); else chosen.add(c.id); draw(); };
            return wrap;
          }, { cols: 5, pitchX: 60, pitchY: 62, x0: 10, y0: 4, cellW: 51, cellH: 56 });
          artButton(dim, { x: 20, y: STAGE_H - 57 - 48, w: 130, h: 38 }, { text: 'Cancel' }, () => dim.remove());
          const go = artButton(dim, { x: 170, y: STAGE_H - 57 - 48, w: 130, h: 38 }, { text: 'Trade' }, async () => {
            if (!subject || !chosen.size || !await confirmDialog(root, `Trade ${chosen.size} ${kind} to Randall for Merit Points?`, { signal })) return;
            try {
              await ach.deliver(kind === 'units' ? { condType: 8, subjectId: String(subject.id), unitIds: [...chosen] } : { condType: 6, subjectId: String(subject.id), rowIds: [...chosen] });
              dim.remove();
            } catch (e) { console.warn('deliver', e); await fail('The trade could not be completed.'); }
            await load();
          });
          go.setDisabled(!chosen.size);
        };
        draw();
      }
      async function buy(t: Trade): Promise<void> {
        const owned = (shop?.trades ?? []) as readonly UserTrade[];
        const most = maxBuy(t, owned, points());
        if (most < 1) { await fail(remaining(t, owned) < 1 ? 'Sold out.' : 'Not enough Merit Points.'); return; }
        const reward = rewardOf(t);
        const n = most === 1 ? 1 : await pickCount(root, { name: t.name, thumbnail: itemById.get(reward?.target ?? 0)?.thumbnail ?? '', owned: points(), min: 1, max: most, value: 1, okLabel: 'Buy', detail: k => `${k} × ${t.price} = ${k * t.price} Merit`, signal });
        if (!n || !await confirmDialog(root, `Buy ${t.name}${n > 1 ? ` ×${n}` : ''} for ${n * t.price} Merit Points?`, { signal })) return;
        try { await ach.trade({ tradeId: String(t.id), count: n }); await alertDialog(root, `${t.name} purchased.`, { signal, title: 'Purchased' }); } catch (e) { console.warn('trade', e); await fail('The purchase could not be completed.'); }
        await load();
      }

      function chip(x: number, y: number, w: number, label: string, on: boolean, tap: () => void): void {
        const b = el('div', { x, y, w, h: 24 }, body);
        Object.assign(b.style, { background: on ? 'rgba(60,110,200,0.9)' : 'rgba(20,16,8,0.85)', border: '1px solid #c9a44a', borderRadius: '3px', boxSizing: 'border-box', cursor: 'pointer' });
        b.setAttribute('role', 'button');
        b.setAttribute('aria-label', label);
        textLabel(b, { x: 0, y: 5, w, h: 14 }, label, { size: 10, align: 'center' }).el.style.pointerEvents = 'none';
        b.onclick = tap;
      }
      const row = (c: HTMLElement, y: number) => { img(c, '/apk/list_frame0.png', { x: 0, y, w: 320, h: 75 }); };

      function render(): void {
        body.replaceChildren();
        chip(14, 158, 92, 'Records', view.tab === 'records', () => { view.tab = 'records'; render(); });
        chip(114, 158, 92, 'Trade', view.tab === 'trade', () => { view.tab = 'trade'; render(); });
        chip(214, 158, 92, 'Merit Shop', view.tab === 'shop', () => { view.tab = 'shop'; render(); });
        textLabel(body, { x: 14, y: 186, w: 292, h: 14 }, `Merit Points ${points()}`, { size: 11, align: 'right', color: '#ffe080' });
        if (!list) { textLabel(body, { x: 20, y: 250, w: 280, h: 20 }, 'Loading…', { size: 12, align: 'center' }); return; }
        const top = 208, h = STAGE_H - 57 - top;
        const d = defines();
        if (view.tab === 'records') {
          const subjects = (list.subjectMst ?? []) as readonly Subject[];
          const cats = categories(subjects);
          cats.forEach((c, i) => chip(14 + i * 74, top, 70, CATEGORY_NAMES[c] ?? `Group ${c}`, view.category === c, () => { view.category = c; render(); }));
          const rows = entries(subjects, (list.subjects ?? []) as readonly UserSubject[], view.category);
          const ready = claimable(rows);
          const all = artButton(body, { x: 214, y: top + 30, w: 92, h: 24 }, { text: `Receive all (${ready.length})` }, () => receive(ready));
          all.el.setAttribute('aria-label', 'receive all');
          all.setDisabled(!ready.length);
          scrollList(body, { x: 0, y: top + 58, w: 320, h: h - 58 }, rows, (e, _i, box) => {
            const c = el('div', { x: box.x, y: box.y, w: 320, h: 80 });
            row(c, 0);
            textLabel(c, { x: 16, y: 8, w: 210, h: 28 }, e.subject.name.replace(/<br\s*\/?>/gi, ' '), { size: 11, wrap: true });
            textLabel(c, { x: 16, y: 40, w: 220, h: 28 }, e.subject.description.replace(/<br\s*\/?>/gi, ' '), { size: 9, wrap: true });
            textLabel(c, { x: 226, y: 8, w: 80, h: 14 }, progressText(e), { size: 10, align: 'right', color: e.status === 'claimable' ? '#9fe6a0' : '#fff' });
            textLabel(c, { x: 226, y: 24, w: 80, h: 12 }, `+${e.subject.point} Merit`, { size: 9, align: 'right', color: '#ffe080' });
            if (e.status === 'claimable') artButton(c, { x: 236, y: 38, w: 70, h: 30 }, { text: 'Receive' }, () => receive([e])).el.setAttribute('aria-label', `receive ${e.subject.id}`);
            else textLabel(c, { x: 226, y: 46, w: 80, h: 14 }, e.status === 'claimed' ? 'Received' : 'In progress', { size: 9, align: 'right', color: '#c8b88a' });
            return c;
          }, { pitchY: 82, cellH: 82 });
        } else if (view.tab === 'trade') {
          const goods = [
            { label: 'Zel', sub: d ? `${d.zel_per_achieve_point} Zel = 1 Merit Point` : '', run: () => d && dedicate(4, 'Zel', Number(store.get('team').zel ?? 0), d.zel_per_achieve_point, d.max_achieve_point_zel_per_day) },
            { label: 'Karma', sub: d ? `${d.karma_per_achieve_point} Karma = 1 Merit Point` : '', run: () => d && dedicate(5, 'Karma', Number(store.get('team').karma ?? 0), d.karma_per_achieve_point, d.max_achieve_point_karma_per_day) },
            { label: 'Units', sub: 'Trade spare units for Merit Points', run: () => pickGoods('units') },
            { label: 'Spheres', sub: 'Trade spare spheres for Merit Points', run: () => pickGoods('spheres') },
          ];
          goods.forEach((g, i) => {
            const c = el('div', { x: 0, y: top + i * 82, w: 320, h: 80 }, body);
            row(c, 0);
            textLabel(c, { x: 16, y: 10, w: 200, h: 16 }, `Trade ${g.label}`, { size: 13 });
            textLabel(c, { x: 16, y: 34, w: 210, h: 28 }, g.sub, { size: 9, wrap: true });
            artButton(c, { x: 236, y: 20, w: 70, h: 34 }, { text: 'Trade' }, () => void g.run()).el.setAttribute('aria-label', `trade ${g.label}`);
          });
        } else {
          const trades = (list.tradeMst ?? shop?.tradeMst ?? []) as readonly Trade[];
          const owned = (shop?.trades ?? []) as readonly UserTrade[];
          scrollList(body, { x: 0, y: top, w: 320, h }, trades, (t, _i, box) => {
            const c = el('div', { x: box.x, y: box.y, w: 320, h: 80 });
            row(c, 0);
            const reward = rewardOf(t);
            const u = reward?.type === 6 ? unitById.get(reward.target) : undefined;
            if (reward?.type === 6) unitIcon(c, { x: 10, y: 12, w: 51, h: 51 }, { unitId: reward.target, rarity: u?.rarity, element: Math.max(1, Number(u?.element ?? 1)) });
            else tile(c, { x: 10, y: 12, w: 51, h: 51 }, itemById.get(reward?.target ?? 0)?.thumbnail ?? '', reward?.quantity ?? 1);
            textLabel(c, { x: 70, y: 10, w: 160, h: 16 }, t.name, { size: 11 });
            textLabel(c, { x: 70, y: 30, w: 160, h: 12 }, `Stock ${remaining(t, owned)}/${t.limit_count}`, { size: 9 });
            textLabel(c, { x: 70, y: 46, w: 160, h: 14 }, `${t.price} Merit`, { size: 10, color: '#ffe080' });
            if (remaining(t, owned) < 1) textLabel(c, { x: 236, y: 28, w: 70, h: 16 }, 'Sold out', { size: 10, align: 'center', color: '#c08080' });
            else artButton(c, { x: 236, y: 20, w: 70, h: 34 }, { text: 'Buy' }, () => buy(t)).el.setAttribute('aria-label', `buy ${t.id}`);
            return c;
          }, { pitchY: 82, cellH: 82 });
        }
      }
      render();
      void load();
      onDispose(store.subscribe('team', render));
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  };
}
