// Dungeon keys (the Administration Office, layout_randall_key.csv): the three keys with how many you hold, a Receive button for the
// day's key and the parade tiers each key can open (spend 1 / 3 / 5). An opened parade stays in the Vortex for the key's window.
import { music } from '../../audio/catalog.ts';
import type { DungeonKeyMst } from '../../api/generated.ts';
import type { Store } from '../../game/store.ts';
import type { VortexService } from '../../game/services/vortex.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import { chromeAssets, imageAsset, subHeaderAssets } from '../../ui/chromeAssets.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { img } from '../../ui/img.ts';
import type { Scene } from '../../ui/scene.ts';
import { artButton } from '../../ui/widgets/button.ts';
import { alertDialog, confirmDialog } from '../../ui/widgets/dialog.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { scrollList } from '../../ui/widgets/list.ts';
import { el, STAGE_H } from '../../ui/stage.ts';
import { footerWith } from '../home.ts';
import { canReceive, canUse, nextReceiptText, parseUsagePattern, possession, windowText, type KeyInfo, type KeyMst } from './viewModel.ts';

const BG = 'Randall/randall_reception.jpg';

export function keysScene(store: Store, progression: HeaderProgression, keys: () => readonly DungeonKeyMst[], vortex: VortexService): Scene {
  return {
    assets: [...chromeAssets, ...subHeaderAssets, imageAsset(BG), imageAsset('/apk/list_frame0.png'), ...keys().flatMap(k => k.thumbnail_img.split(',').map(f => imageAsset(`dungeon_key/${f}`)))],
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal, onDispose } = ctx;
      img(root, BG, { x: 0, y: 0, w: 320, h: 568 });
      const body = el('div', { x: 0, y: 0, w: 320, h: 568 }, root);
      subHeader(root, 'Dungeon Keys', () => void router.pop());
      void vortex.refresh().catch(e => console.warn('key refresh', e));

      async function receive(k: KeyMst): Promise<void> {
        try { await vortex.receive(k.id); } catch (e) { console.warn('key receive', e); await alertDialog(root, 'The key could not be claimed.', { signal }); }
      }
      async function use(k: KeyMst, count: number, name: string): Promise<void> {
        if (!await confirmDialog(root, `Spend ${count} ${k.name}${count > 1 ? 's' : ''} to open ${name}? It stays open for ${windowText(k.limit_sec)}.`, { signal })) return;
        try {
          await vortex.use({ keyId: k.id, count });
          await alertDialog(root, `${name} is open for ${windowText(k.limit_sec)}. Find it in the Vortex on the world map.`, { signal, title: 'Parade open' });
        } catch (e) {
          console.warn('key use', e);
          await alertDialog(root, 'The parade could not be opened.', { signal });
        }
      }

      function render(): void {
        body.replaceChildren();
        const msst = keys() as readonly KeyMst[];
        const navi = el('div', { x: 14, y: 160, w: 292, h: 56 }, body);
        Object.assign(navi.style, { background: 'rgba(0,0,0,.55)', border: '1px solid #c9a44a', borderRadius: '6px' });
        textLabel(navi, { x: 8, y: 6, w: 276, h: 44 }, 'Welcome to the Administration Office. Claim the day\'s keys here, then spend them to open a parade in the Vortex.', { size: 10, wrap: true });
        scrollList(body, { x: 0, y: 226, w: 320, h: STAGE_H - 57 - 226 }, [...msst], (k, _i, box) => {
          const info = store.get('dungeonKeys').get(k.id) as KeyInfo | undefined;
          const tiers = parseUsagePattern(k.usage_pattern);
          const c = el('div', { x: box.x, y: box.y, w: 320, h: 118 });
          img(c, '/apk/list_frame0.png', { x: 0, y: 0, w: 320, h: 75 });
          img(c, `dungeon_key/${k.thumbnail_img.split(',')[0]}`, { x: 10, y: 12, w: 51, h: 51 });
          textLabel(c, { x: 70, y: 10, w: 170, h: 16 }, k.name, { size: 12 });
          textLabel(c, { x: 70, y: 30, w: 170, h: 12 }, `You have ${possession(info)} / ${k.possession_limit}`, { size: 10 });
          textLabel(c, { x: 70, y: 46, w: 170, h: 24 }, canReceive(k, info) ? 'A key can be claimed today.' : nextReceiptText(info) || 'Claimed for today.', { size: 9, wrap: true });
          const r = artButton(c, { x: 246, y: 16, w: 66, h: 40 }, { text: 'Receive' }, () => receive(k));
          r.el.setAttribute('aria-label', `receive ${k.id}`);
          r.setDisabled(!canReceive(k, info));
          tiers.forEach((t, i) => {
            const b = artButton(c, { x: 10 + i * 100, y: 80, w: 96, h: 30 }, { text: `Open · ${t.count} key${t.count > 1 ? 's' : ''}` }, () => use(k, t.count, t.name));
            b.el.setAttribute('aria-label', `use ${k.id} x${t.count}`);
            b.setDisabled(!canUse(t, info));
          });
          return c;
        }, { pitchY: 124, cellH: 124 });
      }
      render();
      onDispose(store.subscribe('dungeonKeys', render));
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  };
}
