import { music } from '../../audio/catalog.ts';
import { loadMissions } from '../../game/services/quest.ts';
import type { Slices, Store } from '../../game/store.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { img } from '../../ui/img.ts';
import { Layout } from '../../ui/layout.ts';
import type { Scene } from '../../ui/scene.ts';
import { el, STAGE_H } from '../../ui/stage.ts';
import { artButton, PLATE } from '../../ui/widgets/button.ts';
import { relativeTo } from '../../ui/widgets/geometry.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { scrollList } from '../../ui/widgets/list.ts';
import { footerWith } from '../home.ts';
import { openHelperSelect, openHome, openStrategyParty, openTrialParty, type DungeonSelection } from '../routes.ts';
import { clearMark, homeLabel, homePlate, missionAssets, missionBackground, missionFrame, missionLayout, missionLight } from './assets.ts';

export function missionScene(store: Store, progression: HeaderProgression, dungeon: DungeonSelection): () => Scene {
  let selectedMission: number | undefined;
  return () => ({
    assets: missionAssets,
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal, onDispose } = ctx;
      const [layout, rows] = await Promise.all([Layout.load(missionLayout, 'fit'), loadMissions()]);
      signal.throwIfAborted();
      const missions = rows.filter(m => m.dungeon_id === dungeon.dungeon_id).sort((a, b) => a.disp_order - b.disp_order);
      const vortex = dungeon.land_id === 99;
      if (vortex) {
        const bg = img(root, 'common/sp_quest_bg.jpg', { x: 0, y: 0, w: 320, h: STAGE_H });
        bg.style.objectFit = 'cover';
      } else img(root, missionBackground, { x: 0, y: 0, w: 320, h: 568 });
      subHeader(root, dungeon.name, () => void router.back());

      const frame = layout.get('mission_frame');
      // Offsets inside a mission plate, from layout_mission_select2.csv in design px (halved). They are NOT taken from the 'fit'
      // anchored layout items: that anchor shifts rows above and below y=250 by different amounts, which pushed the text out of its plate.
      const rel = (x: number, y: number, w: number, h: number, font = 20) => ({ x: x / 2, y: y / 2, w: w / 2, h: h / 2, font: font / 2 });
      const name = rel(45, 23, 376, 58, 22);
      const energy = rel(449, 29, 128, 28);
      const battles = rel(449, 53, 128, 28);
      const description = rel(45, 78, 532, 63, 18);
      const clear = rel(45, 6, 128, 32);
      const missionRows = (done: Slices['clearMissions']) => missions.map(mission => ({
        mission, cleared: done.has(mission.id),
      }));
      // The clip ends above the footer, at the existing selection screen cutoff.
      const list = scrollList(root, { x: 0, y: frame.y, w: 320, h: 470 - frame.y }, missionRows(store.get('clearMissions')),
        ({ mission, cleared }, _, box) => {
          const row = el('button', { ...box, padding: '0', border: '0', background: 'transparent' });
          row.className = 'btn';
          row.type = 'button';
          row.toggleAttribute('data-selected', selectedMission === mission.id);
          img(row, missionFrame, box);
          if (!cleared) img(row, missionLight, box).classList.add('glow');

          const text = (rect: typeof name, value: string, color = '#fff', align: 'left' | 'right' = 'left') => {
            const label = textLabel(row, rect, value, { size: Math.max(9, rect.font), color, align }).el;
            Object.assign(label.style, { overflow: 'hidden', whiteSpace: 'nowrap' });
            return label;
          };
          text(name, mission.name_key);
          text(energy, `Energy ${mission.energy_use}`, '#9fe6ff', 'right');
          text(battles, `Battles ${mission.battle_count}`, '#ffe08a', 'right');
          const details = text(description, mission.description ?? '', '#ddd');
          Object.assign(details.style, { whiteSpace: 'normal', lineHeight: '1.15', display: 'flex', alignItems: 'center' });
          if (cleared) img(row, clearMark, clear);
          row.onclick = () => {
            list.el.querySelector('[data-selected]')?.removeAttribute('data-selected');
            row.setAttribute('data-selected', '');
            selectedMission = mission.id;
            if (dungeon.dungeon_type === 8) void openStrategyParty(router, { id: mission.id, title: mission.name_key, background: dungeon.img });
            else if (dungeon.dungeon_type === 2) void openTrialParty(router, { id: mission.id, title: mission.name_key, background: dungeon.img });
            else void openHelperSelect(router, mission.id, mission.name_key, dungeon.img);
          };
          return row;
        }, { x0: frame.x, pitchY: frame.h + 4, cellW: frame.w, cellH: frame.h });
      onDispose(store.subscribe('clearMissions', done => list.update(missionRows(done))));

      // Draw the Home button over the right end of the sub-header plate.
      const { x, y } = layout.get('home_btn');
      const home = artButton(root, { x, y, ...PLATE.subS }, { base: homePlate, label: homeLabel, text: 'Home' }, () => openHome(router));
      home.el.style.zIndex = '11';
      onDispose(() => { home.el.onclick = null; });
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  });
}
