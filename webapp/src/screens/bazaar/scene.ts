// Event Bazaar (EventTokenTopScene / EventTokenExchangeScene, layout_event_token_*.csv): the token(s) of the featured event,
// their balance and countdown, and the offers they buy. Buy asks for a count (stock and tokens bound it) and sends
// EventTokenExchangePurchase; the server charges the tokens and grants the reward (units go to the present box when they carry
// an Elgif skill).
import { music } from '../../audio/catalog.ts';
import { loadTable } from '../../data/tables.ts';
import type { EventExchangeOffer } from '../../api/generated.ts';
import type { Store } from '../../game/store.ts';
import type { BazaarService } from '../../game/services/bazaar.ts';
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
import { activeTokens, maxBuy, parseReward, timeLeftText } from './viewModel.ts';

const pad = (n: number) => String(n).padStart(4, '0');
// The router re-creates a popped-to scene from its factory, so the chosen token lives outside it.
const chosen: { token?: number } = {};

export function bazaarScene(store: Store, progression: HeaderProgression, bazaar: BazaarService): Scene {
  return {
    assets: [...countPickerAssets, ...chromeAssets, ...subHeaderAssets, imageAsset('common/base.jpg'), imageAsset('/apk/list_frame0.png')],
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal, onDispose } = ctx;
      const [items, units] = await Promise.all([
        loadTable<{ id: number; name: string; thumbnail: string }>('F_ITEM_MST', 'ItemMst').catch(() => []),
        loadTable<{ id: number; rarity?: number; element?: number }>('F_UNIT_MST', 'UnitMst').catch(() => []),
      ]);
      signal.throwIfAborted();
      const itemById = new Map(items.map(i => [Number(i.id), i]));
      const unitById = new Map(units.map(u => [Number(u.id), u]));
      img(root, 'common/base.jpg', { x: 0, y: 0, w: 320, h: 568 });
      const body = el('div', { x: 0, y: 0, w: 320, h: 568 }, root);
      subHeader(root, 'Event Bazaar', () => void router.pop());
      let offers: readonly EventExchangeOffer[] = [];

      async function load(): Promise<void> {
        await bazaar.tokens().catch(e => console.warn('tokens', e));
        const tokens = activeTokens(store.get('eventTokens').values());
        if (!tokens.some(t => t.token_id === chosen.token)) chosen.token = tokens[0]?.token_id;
        offers = chosen.token === undefined ? [] : await bazaar.offers(chosen.token).catch(e => { console.warn('offers', e); return []; });
        render();
      }

      async function buy(o: EventExchangeOffer): Promise<void> {
        const token = store.get('eventTokens').get(chosen.token ?? -1);
        if (!token) return;
        const most = maxBuy(o, token.amount);
        if (most < 1) { await alertDialog(root, o.remaining < 1 ? 'Sold out.' : 'Not enough tokens.', { signal }); return; }
        const reward = parseReward(o.reward);
        const n = most === 1 ? 1 : await pickCount(root, {
          name: o.name, thumbnail: itemById.get(reward?.target ?? 0)?.thumbnail ?? '', owned: token.amount, min: 1, max: most, value: 1, okLabel: 'Buy',
          detail: k => `${k} × ${o.price} = ${k * o.price} ${token.name}`, signal,
        });
        if (!n || !await confirmDialog(root, `Buy ${o.name}${n > 1 ? ` ×${n}` : ''} for ${n * o.price} ${token.name}?`, { signal })) return;
        try {
          const r = await bazaar.buy({ tokenId: token.token_id, offerId: o.id, count: n });
          if (r && Number(r.success) !== 1) { await alertDialog(root, r.message || 'The purchase failed.', { signal }); }
          else await alertDialog(root, `${o.name} purchased.`, { signal, title: 'Purchased' });
        } catch (e) {
          console.warn('bazaar buy', e);
          await alertDialog(root, 'The purchase could not be completed.', { signal });
        }
        await load();
      }

      function render(): void {
        body.replaceChildren();
        const tokens = activeTokens(store.get('eventTokens').values());
        if (!tokens.length) { textLabel(body, { x: 20, y: 220, w: 280, h: 40 }, 'There is no event bazaar open right now.', { size: 12, align: 'center', wrap: true }); return; }
        tokens.forEach((t, i) => {
          const w = Math.min(96, 290 / tokens.length);
          const tab = el('div', { x: 14 + i * (w + 4), y: 156, w, h: 26 }, body);
          Object.assign(tab.style, { background: t.token_id === chosen.token ? 'rgba(60,110,200,0.9)' : 'rgba(20,16,8,0.85)', border: '1px solid #c9a44a', borderRadius: '3px', boxSizing: 'border-box', cursor: 'pointer' });
          tab.setAttribute('role', 'button');
          tab.setAttribute('aria-label', `token ${t.token_id}`);
          textLabel(tab, { x: 0, y: 6, w, h: 14 }, t.name, { size: 9, align: 'center' }).el.style.pointerEvents = 'none';
          tab.onclick = () => { chosen.token = t.token_id; void load(); };
        });
        const token = store.get('eventTokens').get(chosen.token ?? -1);
        if (token) {
          img(body, `mytown_top/event_token_${pad(token.token_id)}_small_icon.png`, { x: 14, y: 188, w: 18, h: 18 });
          textLabel(body, { x: 36, y: 190, w: 140, h: 14 }, `${token.amount}`, { size: 12 });
          textLabel(body, { x: 160, y: 190, w: 146, h: 14 }, timeLeftText(token.timeleft), { size: 10, align: 'right' });
        }
        if (!offers.length) textLabel(body, { x: 20, y: 240, w: 280, h: 30 }, 'Nothing is on sale.', { size: 12, align: 'center' });
        scrollList(body, { x: 0, y: 212, w: 320, h: STAGE_H - 57 - 212 }, offers, (o, _i, box) => {
          const c = el('div', { x: box.x, y: box.y, w: 320, h: 75 });
          img(c, '/apk/list_frame0.png', { x: 0, y: 0, w: 320, h: 75 });
          const reward = parseReward(o.reward);
          if (reward?.type === 6) {
            const u = unitById.get(reward.target);
            unitIcon(c, { x: 10, y: 12, w: 51, h: 51 }, { unitId: reward.target, rarity: u?.rarity, element: Math.max(1, Number(u?.element ?? 1)) });
          } else tile(c, { x: 10, y: 12, w: 51, h: 51 }, itemById.get(reward?.target ?? 0)?.thumbnail ?? '', reward?.quantity ?? 1);
          textLabel(c, { x: 70, y: 10, w: 170, h: 16 }, o.name, { size: 11 });
          textLabel(c, { x: 70, y: 30, w: 170, h: 12 }, `Stock ${o.remaining}`, { size: 9 });
          textLabel(c, { x: 70, y: 46, w: 170, h: 14 }, `${o.price} ${token?.name ?? ''}`, { size: 10 });
          if (o.remaining < 1) textLabel(c, { x: 246, y: 28, w: 66, h: 16 }, 'Sold out', { size: 10, align: 'center', color: '#c08080' });
          else artButton(c, { x: 246, y: 16, w: 66, h: 40 }, { text: 'Buy' }, () => buy(o)).el.setAttribute('aria-label', `buy ${o.id}`);
          return c;
        }, { pitchY: 75, cellH: 75 });
      }
      render();
      void load();
      onDispose(store.subscribe('eventTokens', render));
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  };
}
