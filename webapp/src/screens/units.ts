// Unit list: the player's units with name, rarity, element, level and stats.
import { el } from '../ui/stage.ts';
import { unitView } from '../ui/unitView.ts';
import { type Screen } from '../ui/router.ts';
import { session, type UserUnit } from '../game/session.ts';
import { loadTable } from '../data/tables.ts';
import { header, footer } from './home.ts';

interface UnitMstRow { id: number; unit_name: string; rarity: number; element?: string | number; max_lv?: number }
// Element ids as used by the tables and the server (1 fire … 6 dark).
export const ELEMENTS: Record<string, [string, string]> = {
  1: ['Fire', '#e64a2e'], 2: ['Water', '#2e8be6'], 3: ['Earth', '#4caf3a'],
  4: ['Thunder', '#e6c22e'], 5: ['Light', '#f5f0c8'], 6: ['Dark', '#a66be6'],
};

const stat = (u: UserUnit, s: 'hp' | 'atk' | 'def' | 'rec') =>
  (u[`base_${s}`] ?? 0) + (u[`add_${s}`] ?? 0) + (u[`ext_${s}`] ?? 0);

export const unitListScreen = (): Screen => ({
  async mount(root) {
    const mst = new Map((await loadTable<UnitMstRow>('F_UNIT_MST', 'UnitMst')).map((u) => [u.id, u]));
    const list = el('div', { x: 0, y: 46, w: 320, h: 466, overflowY: 'auto' }, root);
    const title = el('div', { x: 8, y: 4, fontSize: '13px' }, list);
    title.className = 'label';
    title.textContent = `Units ${session.units.length}/${session.team?.add_unit_count ?? 0}`;
    session.units.forEach((u, i) => {
      const m = mst.get(u.unit_id);
      const row = el('div', { x: 6, y: 24 + i * 86, w: 308, h: 80, borderRadius: '6px', background: 'rgba(40,32,60,0.9)', border: '1px solid #6b5a2e' }, list);
      const v = unitView(u.unit_id, { w: 80, h: 76, scale: 0.6 });
      v.style.position = 'absolute';
      v.style.left = '2px';
      row.appendChild(v);
      const [elName, elColor] = ELEMENTS[String(m?.element ?? '')] ?? [String(m?.element ?? '?'), '#ccc'];
      const info = el('div', { x: 88, y: 6, w: 216, fontSize: '11px', lineHeight: '16px' }, row);
      info.className = 'label';
      info.innerHTML =
        `${m?.unit_name ?? `Unit ${u.unit_id}`} <span style="color:#ffd76a">${'★'.repeat(m?.rarity ?? 0)}</span><br>` +
        `<span style="color:${elColor}">${elName}</span> · Lv ${u.unit_lvl}/${m?.max_lv ?? '?'}<br>` +
        `HP ${stat(u, 'hp')}  ATK ${stat(u, 'atk')}<br>DEF ${stat(u, 'def')}  REC ${stat(u, 'rec')}`;
    });
    header(root);
    await footer(root);
  },
});
