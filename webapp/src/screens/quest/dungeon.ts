import { music } from '../../audio/catalog.ts';
import { loadTable } from '../../data/tables.ts';
import type { Slices, Store } from '../../game/store.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { img } from '../../ui/img.ts';
import { Layout } from '../../ui/layout.ts';
import type { Scene } from '../../ui/scene.ts';
import { el } from '../../ui/stage.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { scrollList } from '../../ui/widgets/list.ts';
import { footerWith } from '../home.ts';
import { openMissions } from '../routes.ts';
import { areaFrame, clearMark, dungeonAssets, dungeonFrame, dungeonLayout, dungeonLight } from './assets.ts';
import { loadMissions } from '../../game/services/quest.ts';

interface DungeonMst {
  dungeon_id: number;
  name: string;
  land_id: number;
  area_id: number;
  display_order: number;
  img: string;
}
interface AreaMst { area_id: number; name: string; img: string }

const areaId = 100;

export function dungeonScene(store: Store, progression: HeaderProgression): () => Scene {
  let selectedDungeon: number | undefined;
  return () => ({
    assets: dungeonAssets,
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal, onDispose } = ctx;
      const [layout, missions, dungeons, areas] = await Promise.all([
        Layout.load(dungeonLayout, 'body'),
        loadMissions(),
        loadTable<DungeonMst>('F_DUNGEON_MST', 'DungeonMst'),
        loadTable<AreaMst>('F_AREA_MST', 'AreaMst'),
      ]);
      signal.throwIfAborted();
      const story = dungeons.filter(d => d.land_id === 1 && d.area_id === areaId)
        .sort((a, b) => a.display_order - b.display_order)
        .map(dungeon => ({ dungeon, missions: missions.filter(m => m.dungeon_id === dungeon.dungeon_id) }))
        .filter(entry => entry.missions.length);
      const area = areas.find(a => a.area_id === areaId);
      const background = area?.img ? `area/${area.img.replace(/\.jpg$/, '_iph5.jpg')}` : 'area/area_0001_iph5.jpg';
      img(root, background, { x: 0, y: 0, w: 320, h: 568 });
      subHeader(root, 'Quest', () => void router.back());

      const visibleDungeons = (done: Slices['clearMissions']) => {
        const rows = [];
        for (const { dungeon, missions } of story) {
          const allClear = missions.every(m => done.has(m.id));
          rows.push({ dungeon, allClear });
          if (!allClear) break;
        }
        return rows;
      };
      // The original layout has no list rectangle. Keep the existing clip and pitch.
      const list = scrollList(root, { x: 0, y: 160, w: 320, h: 300 }, visibleDungeons(store.get('clearMissions')),
        ({ dungeon, allClear }, _, box) => {
          const row = el('button', { ...box, padding: '0', border: '0', background: 'transparent' });
          row.className = 'btn';
          row.type = 'button';
          row.toggleAttribute('data-selected', selectedDungeon === dungeon.dungeon_id);
          const plate = { ...box, w: 264 };
          img(row, dungeonFrame, plate);
          if (!allClear) img(row, dungeonLight, plate).classList.add('glow');
          textLabel(row, { x: 10, y: 0, w: 200, h: box.h }, dungeon.name);
          if (allClear) img(row, clearMark, { x: 198, y: 5, w: 60, h: 13 });
          row.onclick = () => {
            list.el.querySelector('[data-selected]')?.removeAttribute('data-selected');
            row.setAttribute('data-selected', '');
            selectedDungeon = dungeon.dungeon_id;
            void openMissions(router, dungeon);
          };
          return row;
        }, { x0: 28, pitchY: 32, cellW: 265, cellH: 26.5 });
      onDispose(store.subscribe('clearMissions', done => list.update(visibleDungeons(done))));

      const { x, y, w } = layout.get('area_name');
      const nameBox = { x, y: y - 20, w, h: 29 };
      img(root, areaFrame, nameBox);
      textLabel(root, nameBox, area?.name || 'Mistral', { size: 12, align: 'center' });
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  });
}
