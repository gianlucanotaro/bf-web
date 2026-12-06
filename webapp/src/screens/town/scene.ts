// My Town (MyTownTopScene): the town picture with its buildings and four resource tiles. Tap a building to open what it does
// (Synthesis -> Item Mix, Spheres -> Sphere Mix, Music -> Music House, Items -> Items menu, Upgrades -> karma injection).
// Sparkling tiles (taps remaining) are harvested one tap at a time: the loot is pre-rolled by the server, shown here and
// committed with TownUpdate. A strip of shortcuts opens the karma-injection screen.
import { music } from '../../audio/catalog.ts';
import { loadTable } from '../../data/tables.ts';
import type { TownLocationMst } from '../../api/generated.ts';
import type { Store } from '../../game/store.ts';
import type { TownService } from '../../game/services/town.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { img } from '../../ui/img.ts';
import type { Router, Scene } from '../../ui/scene.ts';
import { artButton } from '../../ui/widgets/button.ts';
import { alertDialog } from '../../ui/widgets/dialog.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { el, STAGE_H } from '../../ui/stage.ts';
import { footerWith } from '../home.ts';
import { townAssets, townBackground } from './assets.ts';
import { dropText, nextDrop, tappable } from './harvest.ts';
import { maxLevel, minLevel, type FacilityMst, type LevelLike, type LevelMst } from './viewModel.ts';

export interface TownTargets {
  items(r: Router): void; itemMix(r: Router): void; sphereMix(r: Router): void; musicHouse(r: Router): void; bazaar(r: Router): void; upgrades(r: Router, select?: { kind: 'facility' | 'location'; id: number }): void;
}
interface Data { facilities: () => readonly FacilityMst[]; levels: () => readonly LevelMst[]; locations: () => readonly TownLocationMst[]; locationLevels: () => readonly LevelLike[] }
/** TownFacilityMst id -> what the building opens (1001 Event Bazaar). */
const OPENS: Record<number, keyof TownTargets | 'bazaar'> = { 1: 'sphereMix', 2: 'itemMix', 3: 'upgrades', 4: 'musicHouse', 5: 'items', 6: 'sphereMix', 1001: 'bazaar' };
/** Hotspot positions are screen coordinates of the original town view; its picture sits 112 design px higher, so they shift down by 56 here. */
const HOTSPOT_DY = 56;
interface PlacedFacility extends FacilityMst { pos_x: number; pos_y: number; width: number; height: number }

export function townScene(store: Store, progression: HeaderProgression, data: Data, town: TownService, go: TownTargets): Scene {
  return {
    assets: townAssets,
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal, onDispose } = ctx;
      const items = new Map((await loadTable<{ id: number; name: string }>('F_ITEM_MST', 'ItemMst').catch(() => [])).map(r => [Number(r.id), r.name]));
      signal.throwIfAborted();
      el('div', { x: 0, y: 0, w: 320, h: STAGE_H, background: 'linear-gradient(#3f8be0,#9cd0f0)' }, root);
      // The picture is 640x983 design (320x491.5): bottom-aligned above the footer; on a short screen it scrolls.
      const top = 44, bottom = STAGE_H - 57, areaH = bottom - top, picH = 491.5;
      const scroller = el('div', { x: 0, y: top, w: 320, h: areaH, overflowY: 'auto', scrollbarWidth: 'none' }, root);
      const world = el('div', { x: 0, y: 0, w: 320, h: Math.max(areaH, picH) }, scroller);
      const dy = Math.max(areaH, picH) - picH;
      img(world, townBackground, { x: 0, y: dy, w: 320, h: picH });
      scroller.scrollTop = scroller.scrollHeight;
      const layer = el('div', { x: 0, y: dy, w: 320, h: picH }, world);
      subHeader(root, 'My Town');
      const harvested: Record<number, number> = {};
      let flushing: Promise<void> = Promise.resolve();

      function popup(text: string, x: number, y: number): void {
        const p = el('div', { x: x - 70, y, w: 140, h: 16, pointerEvents: 'none', zIndex: '20' }, layer);
        textLabel(p, { x: 0, y: 0, w: 140, h: 16 }, text, { size: 11, align: 'center', color: '#fff3a0' });
        p.animate([{ transform: 'translateY(0)', opacity: 1 }, { transform: 'translateY(-30px)', opacity: 0 }], { duration: 1100, easing: 'ease-out' }).onfinish = () => p.remove();
      }
      async function tapTile(m: TownLocationMst): Promise<void> {
        const detail = store.get('townDetails').get(m.id);
        const drop = nextDrop(detail);
        if (!drop || !detail) return;
        popup(dropText(drop, id => items.get(id)) || 'Nothing', (m.pos_x + m.width / 2) / 2, (m.pos_y + m.height / 2) / 2 + HOTSPOT_DY);
        // Count the tap locally, then flush (the server owns the loot; GetUserInfo returns the new state).
        harvested[m.id] = (harvested[m.id] ?? 0) + 1;
        flushing = flushing.then(async () => {
          const taps = { ...harvested };
          for (const k of Object.keys(taps)) delete harvested[Number(k)];
          try { await town.report({ taps }); } catch (e) { console.warn('town report', e); }
        });
        await flushing;
      }

      function render(): void {
        layer.replaceChildren();
        const cleared = new Set([...store.get('clearMissions').keys()]);
        const lv = data.levels();
        // Resource tiles: sparkle while taps remain.
        for (const m of data.locations()) {
          const detail = store.get('townDetails').get(m.id);
          const open = m.need_mission_id <= 0 || cleared.has(m.need_mission_id);
          const box = el('div', { x: m.pos_x / 2, y: m.pos_y / 2 + HOTSPOT_DY, w: m.width / 2, h: m.height / 2 }, layer);
          box.className = 'btn';
          box.setAttribute('aria-label', `tile ${m.name}`);
          const live = open && tappable(detail);
          if (live) {
            Object.assign(box.style, { background: 'radial-gradient(ellipse at center, rgba(255,240,150,.55), rgba(255,240,150,0) 70%)', borderRadius: '50%' });
            box.animate([{ opacity: 0.45 }, { opacity: 1 }, { opacity: 0.45 }], { duration: 1400, iterations: Infinity });
            const badge = el('div', { x: m.width / 4 - 14, y: m.height / 4 - 8, w: 28, h: 16, pointerEvents: 'none' }, box);
            textLabel(badge, { x: 0, y: 0, w: 28, h: 16 }, `×${detail!.tap_cnt}`, { size: 11, align: 'center' });
          }
          box.onclick = () => { if (live) void tapTile(m); else if (!open) void alertDialog(root, 'Clear the required quest to unlock this area.', { signal }); else go.upgrades(router, { kind: 'location', id: m.id }); };
        }
        // Buildings (placed from TownFacilityMst).
        for (const f of data.facilities() as readonly PlacedFacility[]) {
          if (maxLevel(lv, f.id) === 0 && !OPENS[f.id]) continue;
          const open = f.need_mission_id <= 0 || cleared.has(f.need_mission_id);
          const own = store.get('townFacilities').get(f.id);
          const b = el('div', { x: f.pos_x / 2, y: f.pos_y / 2 + HOTSPOT_DY, w: f.width / 2, h: f.height / 2 }, layer);
          b.className = 'btn';
          b.setAttribute('aria-label', `facility ${f.id}`);
          Object.assign(b.style, { border: '1px solid rgba(255,230,140,.55)', borderRadius: '6px', background: 'rgba(0,0,0,.18)', filter: open ? '' : 'grayscale(1) brightness(.7)' });
          textLabel(b, { x: -10, y: f.height / 2, w: f.width / 2 + 20, h: 12 }, f.name, { size: 9, align: 'center', color: '#fff' });
          if (maxLevel(lv, f.id) > 0) textLabel(b, { x: 0, y: 2, w: f.width / 2 - 3, h: 12 }, `Lv ${own?.lv ?? minLevel(lv, f.id)}`, { size: 9, align: 'right', color: '#ffe080' });
          b.onclick = () => {
            if (!open) { void alertDialog(root, 'Clear the required quest to unlock this building.', { signal }); return; }
            const what = OPENS[f.id];
            if (what === 'bazaar') go.bazaar(router);
            else if (what === 'upgrades') go.upgrades(router, { kind: 'facility', id: f.id });
            else if (what) go[what](router);
          };
        }
        artButton(layer, { x: 218, y: 8, w: 96, h: 26 }, { text: 'Upgrades' }, () => go.upgrades(router));
      }
      render();
      for (const s of ['townDetails', 'townFacilities', 'townLocations', 'clearMissions'] as const) onDispose(store.subscribe(s, render));
      void data.locationLevels;
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  };
}
