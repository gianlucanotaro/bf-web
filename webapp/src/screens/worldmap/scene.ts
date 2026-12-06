// World map (LandScene @0x185ee18, layout_landScene.csv; work/re/WORLDMAP_SPEC.md): the painted world
// (landimg001 + landimg002, 640x960 each at 2x, side by side) scrolls sideways and every land the player can
// reach is a marker at its map position (F_LAND_MST x / y, public/lands.json). Tapping a land opens its areas.
import { music } from '../../audio/catalog.ts';
import type { DungeonKeyMst } from '../../api/generated.ts';
import type { Store } from '../../game/store.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import { chromeAssets, imageAsset, subHeaderAssets } from '../../ui/chromeAssets.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { img } from '../../ui/img.ts';
import type { Scene } from '../../ui/scene.ts';
import { el, STAGE_H } from '../../ui/stage.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { footerWith } from '../home.ts';
import { loadTables, worldNow } from './data.ts';

const MAP = ['land/landimg001.jpg', 'land/landimg002.jpg'];

export function worldMapScene(
  store: Store, progression: HeaderProgression, keys: () => readonly DungeonKeyMst[], openLand: (router: import('../../ui/scene.ts').Router, landId: number) => void,
): Scene {
  return {
    assets: [...chromeAssets, ...subHeaderAssets, ...MAP.map(imageAsset)],
    bgm: 'bf005_worldmap.mp3',
    async mount(ctx) {
      const { root, router, signal, onDispose } = ctx;
      const tables = await loadTables(keys());
      signal.throwIfAborted();
      img(root, 'common/base.jpg', { x: 0, y: 0, w: 320, h: 568 });
      subHeader(root, 'World Map', () => void router.back());

      // The map strip: 1280x960 (2x) = 640x480 stage points, panned by the scroller.
      const top = 76 + Math.max(0, Math.round((STAGE_H - 568) / 2));
      const scroller = el('div', { x: 0, y: top, w: 320, h: 480, overflowX: 'auto', overflowY: 'hidden', scrollbarWidth: 'none' }, root);
      const strip = el('div', { x: 0, y: 0, w: 640, h: 480 }, scroller);
      MAP.forEach((m, i) => img(strip, m, { x: i * 320, y: 0, w: 320, h: 480 }));

      const draw = () => {
        for (const old of [...strip.querySelectorAll('[data-land]')]) old.remove();
        const world = worldNow(tables, store);
        for (const land of world.lands) {
          const pin = tables.pins.find(p => p.land_id === land.land_id);
          if (!pin || !land.visible) continue;
          const mark = el('div', { x: pin.x / 2 - 38, y: pin.y / 2 - 9, w: 76, h: 18 }, strip);
          mark.dataset.land = String(land.land_id);
          mark.className = land.unlocked ? 'btn' : '';
          mark.setAttribute('role', 'button');
          mark.setAttribute('aria-label', land.name);
          Object.assign(mark.style, {
            background: land.unlocked ? 'rgba(20,16,8,0.82)' : 'rgba(20,16,8,0.5)', border: `1px solid ${land.isNew ? '#ffe060' : '#8c7a4a'}`,
            borderRadius: '9px', boxSizing: 'border-box', filter: land.unlocked ? '' : 'grayscale(1)',
          });
          textLabel(mark, { x: 0, y: 3, w: 76, h: 12 }, land.name, { size: 8, align: 'center', color: land.cleared ? '#9fe6ff' : undefined }).el.style.pointerEvents = 'none';
          if (land.isNew) textLabel(mark, { x: 52, y: -9, w: 28, h: 10 }, 'NEW', { size: 7, align: 'right', color: '#ffe060' }).el.style.pointerEvents = 'none';
          if (land.unlocked) mark.onclick = () => openLand(router, land.land_id);
        }
      };
      draw();
      onDispose(store.subscribe('clearMissions', draw));
      // Open scrolled to the first land the player has reached.
      const first = worldNow(tables, store).lands.find(l => l.unlocked);
      const pin = first && tables.pins.find(p => p.land_id === first.land_id);
      if (pin) scroller.scrollLeft = Math.max(0, Math.min(320, pin.x / 2 - 160));
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  };
}
