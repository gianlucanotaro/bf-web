// Quest list: story missions grouped by dungeon, in the original order, with energy cost and clear marks.
import { el } from '../ui/stage.ts';
import { go, type Screen } from '../ui/router.ts';
import { session } from '../game/session.ts';
import { loadTable } from '../data/tables.ts';
import { header, footer } from './home.ts';
import { battleScreen } from './battle.ts';

interface MissionMst { id: number; name_key: string; land_id: number; area_id: number; dungeon_id: number; disp_order: number; energy_use: number; battle_count: number }
interface DungeonMst { dungeon_id: number; name: string; land_id: number; area_id: number; display_order: number; img: string }

export const questScreen = (): Screen => ({
  async mount(root) {
    const [missions, dungeons] = await Promise.all([
      loadTable<MissionMst>('F_MISSION_MST', 'MissionMst'),
      loadTable<DungeonMst>('F_DUNGEON_MST', 'DungeonMst'),
    ]);
    const cleared = new Set(((session.user?.clearMissionInfo as { mission_id: number }[] | undefined) ?? []).map((c) => Number(c.mission_id)));
    // Story = land 1.. in dungeon display order; show the first dungeons up to the next uncleared one + 2.
    const story = dungeons.filter((d) => d.land_id === 1 && d.dungeon_id < 1000).sort((a, b) => a.area_id - b.area_id || a.display_order - b.display_order);
    const list = el('div', { x: 0, y: 46, w: 320, h: 466, overflowY: 'auto' }, root);
    let y = 6;
    let shownLocked = 0;
    for (const d of story) {
      const ms = missions.filter((m) => m.dungeon_id === d.dungeon_id).sort((a, b) => a.disp_order - b.disp_order);
      if (!ms.length) continue;
      const allCleared = ms.every((m) => cleared.has(m.id));
      if (!allCleared && shownLocked++ > 2) break;
      const h = el('div', { x: 8, y, w: 304, fontSize: '13px', color: '#ffd76a' }, list);
      h.className = 'label';
      h.textContent = d.name;
      y += 20;
      for (const m of ms) {
        const row = el('div', { x: 6, y, w: 308, h: 40, borderRadius: '6px', background: 'rgba(40,32,60,0.92)', border: '1px solid #6b5a2e' }, list);
        row.className = 'btn';
        const t = el('div', { x: 10, y: 5, w: 220, fontSize: '12px', lineHeight: '15px' }, row);
        t.className = 'label';
        t.innerHTML = `${m.name_key}<br><span style="font-size:10px;color:#9fd">Energy ${m.energy_use} · ${m.battle_count} battles</span>`;
        const badge = el('div', { x: 240, y: 12, w: 60, textAlign: 'right', fontSize: '11px', color: cleared.has(m.id) ? '#9eff8a' : '#ccc' }, row);
        badge.className = 'label';
        badge.textContent = cleared.has(m.id) ? 'CLEAR' : 'NEW';
        row.onclick = () => go(battleScreen(m.id, m.name_key, d.img));
        y += 44;
      }
      y += 6;
    }
    header(root);
    await footer(root);
  },
});
