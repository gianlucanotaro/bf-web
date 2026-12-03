// Quest selection with the original art:
//  - dungeon list (AnotherDungeonSelectScene, layout_dungeon_select.csv): area image
//    background + dungeon_name_frame_off.png plates with the dungeon_name_frame_light.png
//    highlight on uncleared ones (AnotherDungeonSelectScene::setArea @0x1832d04), clear.png
//    marks, area_name_frame at area_name;
//  - mission list (AnotherMissionSelectScene::setMissionList @0x1893ff4,
//    layout_mission_select2.csv): mission_frame_off.png rows (+ mission_frame_light.png on
//    uncleared) with mission_name / action_point_cap / battle_cnt_cap / mission_desc / clear_img.
import { el } from '../ui/stage.ts';
import { Layout } from '../ui/layout.ts';
import { img, labeledButton } from '../ui/img.ts';
import { subHeader } from '../ui/chrome.ts';
import { go, type Screen } from '../ui/router.ts';
import { session } from '../game/session.ts';
import { loadTable } from '../data/tables.ts';
import { header, footer } from './home.ts';
import { openHome } from './routes.ts';
import { battleScreen } from './battle.ts';

interface MissionMst { id: number; name_key: string; dungeon_id: number; disp_order: number; energy_use: number; battle_count: number; description?: string }
interface DungeonMst { dungeon_id: number; name: string; land_id: number; area_id: number; display_order: number; img: string }
interface AreaMst { area_id: number; name: string; img: string }

const cleared = () => new Set(((session.user?.clearMissionInfo as { mission_id: number }[] | undefined) ?? []).map((c) => Number(c.mission_id)));

export const questScreen = (): Screen => ({
  async mount(root) {
    const [missions, dungeons, areas] = await Promise.all([
      loadTable<MissionMst>('F_MISSION_MST', 'MissionMst'),
      loadTable<DungeonMst>('F_DUNGEON_MST', 'DungeonMst'),
      loadTable<AreaMst>('F_AREA_MST', 'AreaMst'),
    ]);
    const L = await Layout.load('layout_dungeon_select', 'body');
    const done = cleared();
    const story = dungeons.filter((d) => d.land_id === 1 && d.area_id === 100 && missions.some((m) => m.dungeon_id === d.dungeon_id))
      .sort((a, b) => a.display_order - b.display_order);
    const area = areas.find((a) => a.area_id === 100);
    img(root, area?.img ? `area/${area.img.replace(/\.jpg$/, '_iph5.jpg')}` : 'area/area_0001_iph5.jpg', { x: 0, y: 0, w: 320, h: 568 });
    subHeader(root, 'Quest', () => openHome());

    const list = el('div', { x: 0, y: 160, w: 320, h: 300, overflowY: 'auto', scrollbarWidth: 'none' }, root);
    let shown = 0;
    let open = true; // cleared dungeons plus the first uncleared one are listed, as in the original
    story.forEach((d) => {
      if (!open) return;
      const ms = missions.filter((m) => m.dungeon_id === d.dungeon_id);
      const allClear = ms.every((m) => done.has(m.id));
      if (!allClear) open = false;
      const y = shown++ * 32;
      const row = el('div', { x: 28, y, w: 265 / 2 * 2, h: 26.5 }, list);
      row.className = 'btn';
      img(row, 'mission_select/dungeon_name_frame_off.png', { x: 0, y: 0, w: 264, h: 26.5 });
      if (!allClear) img(row, 'mission_select/dungeon_name_frame_light.png', { x: 0, y: 0, w: 264, h: 26.5 }).classList.add('glow');
      const t = el('div', { x: 10, y: 0, w: 200, h: 26.5, lineHeight: '26.5px', fontSize: '11px' }, row);
      t.className = 'label';
      t.textContent = d.name;
      if (allClear) img(row, 'mission_select/clear.png', { x: 198, y: 5, w: 60, h: 13 });
      row.onclick = () => go(missionListScreen(d));
    });
    const an = L.get('area_name');
    img(root, 'mission_select/area_name_frame.png', { x: an.x, y: an.y - 20, w: an.w, h: 29 });
    const at = el('div', { x: an.x, y: an.y - 20, w: an.w, h: 29, lineHeight: '29px', textAlign: 'center', fontSize: '12px' }, root);
    at.className = 'label';
    at.textContent = area?.name || 'Mistral';
    await Promise.all([header(root), footer(root)]);
  },
});

export const missionListScreen = (d: DungeonMst): Screen => ({
  async mount(root) {
    const missions = (await loadTable<MissionMst>('F_MISSION_MST', 'MissionMst')).filter((m) => m.dungeon_id === d.dungeon_id).sort((a, b) => a.disp_order - b.disp_order);
    const L = await Layout.load('layout_mission_select2', 'body');
    const done = cleared();
    img(root, 'common/base.jpg', { x: 0, y: 0, w: 320, h: 568 });
    subHeader(root, d.name, () => go(questScreen()));
    const fr = L.get('mission_frame');
    const rel = (id: string) => { const it = L.get(id); return { x: it.x - fr.x, y: it.y - fr.y, w: it.w, h: it.h, font: it.font }; };
    const nm = rel('mission_name');
    const ap = rel('action_point_cap');
    const bc = rel('battle_cnt_cap');
    const ds = rel('mission_desc');
    const cl = rel('clear_img');
    const list = el('div', { x: 0, y: fr.y, w: 320, h: 470 - fr.y, overflowY: 'auto', scrollbarWidth: 'none' }, root);
    missions.forEach((m, i) => {
      const row = el('div', { x: fr.x, y: i * (fr.h + 4), w: fr.w, h: fr.h }, list);
      row.className = 'btn';
      img(row, 'mission_select/mission_frame_off.png', { x: 0, y: 0, w: fr.w, h: fr.h });
      if (!done.has(m.id)) img(row, 'mission_select/mission_frame_light.png', { x: 0, y: 0, w: fr.w, h: fr.h }).classList.add('glow');
      const text = (b: typeof nm, s: string, color = '#fff', align: 'left' | 'right' = 'left') => {
        const t = el('div', { x: b.x, y: b.y, w: b.w, h: b.h, lineHeight: `${b.h}px`, fontSize: `${Math.max(8, b.font)}px`, color, textAlign: align, overflow: 'hidden', whiteSpace: 'nowrap' }, row);
        t.className = 'label';
        t.textContent = s;
      };
      text(nm, m.name_key);
      text(ap, `Energy ${m.energy_use}`, '#9fe6ff', 'right');
      text(bc, `Battles ${m.battle_count}`, '#ffe08a', 'right');
      text(ds, m.description ?? '', '#ddd');
      const dt = row.lastElementChild as HTMLElement;
      Object.assign(dt.style, { whiteSpace: 'normal', lineHeight: '1.15', display: 'flex', alignItems: 'center' });
      if (done.has(m.id)) img(row, 'mission_select/clear.png', { x: cl.x, y: cl.y, w: cl.w, h: cl.h });
      row.onclick = () => go(battleScreen(m.id, m.name_key, d.img));
    });
    const hb = L.get('home_btn');
    // Drawn over the right end of the sub-header plate, as in the original.
    labeledButton(root, '/apk/sub_s_btn', 'common/button/home_btn_label', { x: hb.x, y: hb.y, w: 94, h: 32 }, () => openHome()).style.zIndex = '11';
    await Promise.all([header(root), footer(root)]);
  },
});
