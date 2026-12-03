// Unit list (UnitListBaseScene, layout_unit_list.csv): thumbnail grid of unit_ills_thum
// in rarity frames (common/item_frame_<rarity>.png), element mark, level, unit count,
// sort button (sub_square2_btn + sub_square2_btn_sort_label).
import { el } from '../ui/stage.ts';
import { Layout } from '../ui/layout.ts';
import { img, elementMark, labeledButton } from '../ui/img.ts';
import { bmText } from '../ui/bmfont.ts';
import { subHeader } from '../ui/chrome.ts';
import { go, type Screen } from '../ui/router.ts';
import { session } from '../game/session.ts';
import { loadTable } from '../data/tables.ts';
import { header, footer, homeScreen } from './home.ts';

interface UnitMstRow { id: number; unit_name: string; rarity: number; element?: number; max_lv?: number }

// Element ids as used by the tables and the server (1 fire … 6 dark).
export const ELEMENTS: Record<string, [string, string]> = {
  1: ['Fire', '#e64a2e'], 2: ['Water', '#2e8be6'], 3: ['Earth', '#4caf3a'],
  4: ['Thunder', '#e6c22e'], 5: ['Light', '#f5f0c8'], 6: ['Dark', '#a66be6'],
};

export const unitListScreen = (): Screen => ({
  async mount(root) {
    const L = await Layout.load('layout_unit_list', 'body');
    const mst = new Map((await loadTable<UnitMstRow>('F_UNIT_MST', 'UnitMst')).map((u) => [u.id, u]));
    img(root, 'common/base.jpg', { x: 0, y: 0, w: 320, h: 568 });
    subHeader(root, 'Units', () => go(homeScreen()));
    const num = L.get('unit_num');
    bmText(root, 'num16_font', `${session.units.length}/${session.team?.add_unit_count ?? 0}`, num, 'right');

    const cell = L.get('unit_thum');
    // The list clip starts a little above unit_thum so the element marks (which overhang the
    // frame's top-left corner) are not cut off.
    const scroll = el('div', { x: 0, y: cell.y - 4, w: 320, h: 470 - cell.y, overflowY: 'auto', scrollbarWidth: 'none' }, root);
    const pitch = 60; // 5 per row across 300px, as in the original grid
    session.units.forEach((u, i) => {
      const m = mst.get(u.unit_id);
      const x = cell.x + (i % 5) * pitch;
      const y = 4 + Math.floor(i / 5) * (cell.h + 12);
      const c = el('div', { x, y, w: cell.w, h: cell.h + 8 }, scroll);
      img(c, `unit/img/unit_ills_thum_${u.unit_id}.png`, { x: 0, y: 0, w: cell.w, h: cell.h });
      img(c, `common/item_frame_${Math.min(7, Math.max(0, (m?.rarity ?? 1) - 1))}.png`, { x: 0, y: 0, w: cell.w, h: cell.h });
      elementMark(c, Number(m?.element ?? 1), { x: -2, y: -2, w: 14, h: 14 });
      bmText(c, 'num16_s_font', `${u.unit_lvl}`, { x: 0, y: cell.h - 2, w: cell.w, h: 10 }, 'center');
      c.title = m?.unit_name ?? '';
    });

    const sb = L.get('sort_btn');
    labeledButton(root, '/apk/sub_square2_btn', 'common/button/sub_square2_btn_sort_label', { x: sb.x + (sb.w - 52.5) / 2, y: sb.y + (sb.h - 41.5) / 2, w: 52.5, h: 41.5 }, () => {});
    await Promise.all([header(root), footer(root)]);
  },
});
