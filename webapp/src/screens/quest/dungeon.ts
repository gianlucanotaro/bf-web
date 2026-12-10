import { music } from '../../audio/catalog.ts';
import type { Slices, Store } from '../../game/store.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { artUrl, img } from '../../ui/img.ts';
import { Layout } from '../../ui/layout.ts';
import type { Scene } from '../../ui/scene.ts';
import { el } from '../../ui/stage.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { scrollList } from '../../ui/widgets/list.ts';
import { footerWith } from '../home.ts';
import { openKeys, openMissions, openStory } from '../routes.ts';
import { unseenStory } from '../../story/entry.ts';
import type { DungeonKeyMst } from '../../api/generated.ts';
import type { Router } from '../../ui/scene.ts';
import { alertDialog } from '../../ui/widgets/dialog.ts';
import { loadTables, worldNow } from '../worldmap/data.ts';
import { areaFrame, arrowLeft, arrowRight, clearMark, dungeonAssets, dungeonFrame, dungeonLayout, dungeonLight } from './assets.ts';

/**
 * Dungeon select (DungeonSelectScene2, layout_dungeon_select.csv): the areas of one land, paged with the left and
 * right arrows; each area shows its own map with its dungeons. Which lands, areas and dungeons are reachable comes
 * from the world model (worldmap/viewModel.ts, work/re/WORLDMAP_SPEC.md).
 */
export function dungeonScene(
  store: Store, progression: HeaderProgression, keys: () => readonly DungeonKeyMst[], landId = 1,
): () => Scene {
  let selectedDungeon: number | undefined;
  let areaIndex: number | undefined;
  return () => ({
    assets: dungeonAssets,
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal, onDispose } = ctx;
      const [layout, tables] = await Promise.all([Layout.load(dungeonLayout, 'body'), loadTables(keys())]);
      signal.throwIfAborted();
      const areaImg = (id: number) => {
        const row = tables.areas.find(a => a.area_id === id);
        return row?.img ? `area/${row.img.replace(/\.jpg$/, '_iph5.jpg')}` : 'area/area_0001_iph5.jpg';
      };
      const view = layer(root);
      subHeaderOnce(root, router);

      const draw = () => {
        view.replaceChildren();
        const land = worldNow(tables, store).lands.find(l => l.land_id === landId);
        // Areas the player can see that hold at least one dungeon with missions.
        const areas = (land?.areas ?? []).filter(a => a.visible && a.dungeons.some(d => d.visible && d.missions.length));
        if (!areas.length) {
          textLabel(view, { x: 20, y: 220, w: 280, h: 40 }, 'There is nothing to explore here yet.', { size: 11, align: 'center' });
          return;
        }
        areaIndex = Math.min(areaIndex ?? 0, areas.length - 1);
        const area = areas[areaIndex]!;
        const bg = img(view, areaImg(area.area_id), { x: 0, y: 0, w: 320, h: 568 });
        // Some areas (the Vortex's area_sp.jpg) ship without an _iph5 variant: fall back to the plain picture.
        bg.addEventListener('error', () => {
          const plain = areaImg(area.area_id).replace('_iph5.jpg', '.jpg');
          if (!bg.src.endsWith(plain)) { bg.src = artUrl(plain); bg.style.objectFit = 'cover'; }
        }, { once: true });

        const rows = area.dungeons.filter(d => d.visible && d.missions.length).map(d => ({ dungeon: d, allClear: d.cleared }));
        const list = scrollList(view, { x: 0, y: 160, w: 320, h: 300 }, rows,
          ({ dungeon, allClear }, _, box) => {
            const row = el('button', { ...box, padding: '0', border: '0', background: 'transparent' });
            row.className = 'btn';
            row.type = 'button';
            row.toggleAttribute('data-selected', selectedDungeon === dungeon.dungeon_id);
            const plate = { ...box, w: 264 };
            img(row, dungeonFrame, plate);
            if (!allClear && dungeon.unlocked) img(row, dungeonLight, plate).classList.add('glow');
            if (!dungeon.unlocked) row.style.filter = 'grayscale(1) brightness(0.7)';
            textLabel(row, { x: 10, y: 0, w: 190, h: box.h }, dungeon.name);
            // A running parade or limited-time dungeon counts down from when the permit snapshot arrived.
            const left = dungeon.timeLimit - (Date.now() - store.get('permits').at) / 1000;
            if (dungeon.timeLimit > 0 && left > 0) textLabel(row, { x: 130, y: 0, w: 70, h: box.h }, `Open ${Math.ceil(left / 60)}m`, { size: 8, align: 'right', color: '#9fe6a0' });
            else if (dungeon.key.needsKey) textLabel(row, { x: 130, y: 0, w: 70, h: box.h }, `Key x${dungeon.key.count}`, { size: 8, align: 'right', color: '#ffe060' });
            if (allClear) img(row, clearMark, { x: 198, y: 5, w: 60, h: 13 });
            row.onclick = () => {
              if (!dungeon.unlocked) {
                if (dungeon.key.needsKey) void openKeys(router);
                else void alertDialog(root, 'This dungeon is not open yet.', { signal });
                return;
              }
              selectedDungeon = dungeon.dungeon_id;
              // The first visit plays the dungeon's story scene, then the missions open (replacing the story, so Back returns here).
              void unseenStory(dungeon.scenario_info, store.get('scenarios')).then(story => {
                if (story) void openStory(router, story.file, story.id, r => openMissions(r, dungeon as never, true));
                else void openMissions(router, dungeon as never);
              });
            };
            return row;
          }, { x0: 28, pitchY: 32, cellW: 265, cellH: 26.5 });
        void list;

        const { x, y, w } = layout.get('area_name');
        const nameBox = { x, y: y - 20, w, h: 29 };
        img(view, areaFrame, nameBox);
        textLabel(view, nameBox, area.name || land?.name || '', { size: 12, align: 'center' });

        // Left / right arrows between areas.
        const arrow = (id: string, art: string, delta: number) => {
          if (areas.length < 2) return;
          const b = layout.get(id);
          const a = img(view, art, { x: b.x, y: b.y - 20, w: b.w, h: b.h });
          a.className = 'btn';
          a.setAttribute('role', 'button');
          a.setAttribute('aria-label', delta < 0 ? 'Previous area' : 'Next area');
          a.onclick = () => { areaIndex = (areaIndex! + delta + areas.length) % areas.length; draw(); };
        };
        arrow('arrow_left', arrowLeft, -1);
        arrow('arrow_right', arrowRight, 1);
      };
      draw();
      onDispose(store.subscribe('clearMissions', draw));
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  });
}

function layer(root: HTMLElement): HTMLElement {
  return el('div', { x: 0, y: 0, w: 320, h: 568 }, root);
}

function subHeaderOnce(root: HTMLElement, router: Router): void {
  subHeader(root, 'Quest', () => void router.back());
}
