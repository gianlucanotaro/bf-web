// Summon category rail (SummonsCategorizationScene, work/re/SUMMON_SPEC.md#ui-evidence):
// initConnect @0x1ea5f70 sends GachaListRequest, setSummonsCategoryInfo @0x1ea6250 stacks one
// GachaCategoryMst::getCategoryImg banner per tile (content/gacha/) in a scrolling clip, and
// touchEnded @0x1ea7004 opens SummonsTopScene with that tile's gates.
import { music } from '../../audio/catalog.ts';
import type { GachaListResp } from '../../api/generated.ts';
import type { Store } from '../../game/store.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { img } from '../../ui/img.ts';
import { Layout } from '../../ui/layout.ts';
import type { Scene } from '../../ui/scene.ts';
import { el } from '../../ui/stage.ts';
import { alertDialog } from '../../ui/widgets/dialog.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { footerWith } from '../home.ts';
import { openSummonGate } from '../routes.ts';
import { bannerAssets, bannerLayout, gachaArt, menuBackground } from './assets.ts';
import { summonBanners, type SummonBanner } from './model.ts';

export interface SummonCatalogue { list(): Promise<GachaListResp> }

// Below the sub-header plate and above the footer ticker (the scene's clip_area starts under
// the header, which our sub-header covers).
const LIST = { x: 0, y: 156, w: 320, h: 334 };
const GAP = 4;

export function summonBannerScene(store: Store, progression: HeaderProgression, service: SummonCatalogue): () => Scene {
  let scrollTop = 0;
  return () => ({
    assets: bannerAssets,
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal, onDispose } = ctx;
      img(root, menuBackground, { x: 0, y: 0, w: 320, h: 568 });
      subHeader(root, 'Summon', () => void router.back());
      const chrome = Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
      const [layout, catalogue] = await Promise.all([
        Layout.load(bannerLayout, 'body'),
        service.list().catch(() => undefined),
      ]);
      signal.throwIfAborted();
      if (!catalogue) {
        await chrome;
        await alertDialog(root, 'Could not load the Summon gates. Please try again.', { signal });
        if (!signal.aborted) void router.back();
        return;
      }
      // sp_dungeon_frame is the 640x224 banner slot; tiles are drawn at their art's half size.
      const frame = layout.get('sp_dungeon_frame');
      const banners = summonBanners(catalogue);
      const list = el('div', { ...LIST, overflowY: 'auto', overflowX: 'hidden', scrollbarWidth: 'none', overscrollBehavior: 'contain' }, root);
      list.setAttribute('role', 'list');
      let y = GAP;
      const rows: { banner: SummonBanner; tile: HTMLElement }[] = [];
      for (const banner of banners) {
        const tile = el('button', { x: frame.x + (frame.w - 300) / 2, y, w: 300, h: 75, padding: '0', border: '0', background: 'transparent' }, list);
        tile.type = 'button';
        tile.className = 'btn';
        tile.setAttribute('aria-label', banner.gates[0]?.name ?? 'Summon');
        const art = img(tile, gachaArt(banner.img), { x: 0, y: 0, w: 300 });
        // Tiles without original art keep the slot with the gate name (no original fallback art).
        art.onerror = () => {
          art.remove();
          img(tile, gachaArt('gacha_hero_selector_banner.png'), { x: 0, y: 0, w: 300, h: 75 }).style.filter = 'grayscale(1) brightness(0.55)';
          textLabel(tile, { x: 0, y: 0, w: 300, h: 75 }, banner.gates[0]?.name ?? 'Summon', { size: 14, align: 'center' });
        };
        tile.onclick = () => {
          scrollTop = list.scrollTop;
          void openSummonGate(router, banner.gates);
        };
        rows.push({ banner, tile });
        y += 75 + GAP;
      }
      // Top banners are 600x440 art; small ones 600x150. Re-flow once each image knows its size.
      const reflow = () => {
        let top = GAP;
        for (const { tile } of rows) {
          const art = tile.querySelector('img');
          const h = art && art.naturalWidth ? 300 * art.naturalHeight / art.naturalWidth : 75;
          tile.style.top = `${top}px`;
          tile.style.height = `${h}px`;
          top += h + GAP;
        }
        spacer.style.top = `${top}px`;
      };
      const spacer = el('div', { x: 0, y, w: 1, h: 1 }, list);
      for (const { tile } of rows) tile.querySelector('img')?.addEventListener('load', reflow, { signal });
      reflow();
      list.scrollTop = scrollTop;
      onDispose(() => { scrollTop = list.scrollTop; });
      if (!banners.length) textLabel(root, { x: 0, y: 260, w: 320, h: 20 }, 'No Summon gates are open.', { align: 'center' });
      await chrome;
    },
  });
}
