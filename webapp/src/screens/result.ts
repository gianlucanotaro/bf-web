// Quest results (MissionResultScene, layout_mission_result_top.csv): common/base.jpg,
// mission_result_get_cap_frame.png label plates, zell_thum / karma_thum / experience_point
// icons, num32 bitmap numbers, dl_bar exp bar, composite OK button.
import { el } from '../ui/stage.ts';
import { Layout } from '../ui/layout.ts';
import { img, windowFrame, labeledButton } from '../ui/img.ts';
import { bmText } from '../ui/bmfont.ts';
import { go, type Screen } from '../ui/router.ts';
import type { BattleResult } from '../battle/engine.ts';
import type { Row } from '../data/schema.ts';
import { questScreen } from './quest.ts';

interface Reward { zel?: number; karma?: number; inc_exp?: number; lvlup_flag?: number; before_level?: number }

export const resultScreen = (title: string, res: BattleResult, end: Row & { reward_info?: Row[] }): Screen => ({
  async mount(root) {
    const L = await Layout.load('layout_mission_result_top', 'body');
    const r = (end.reward_info?.[0] ?? {}) as Reward;
    img(root, 'common/base.jpg', { x: 0, y: 0, w: 320, h: 568 });
    windowFrame(root, { x: 10, y: 160, w: 300, h: 282 }); // encloses quest_name .. lvup_text
    const q = L.get('quest_name');
    const qt = el('div', { x: q.x, y: q.y, w: q.w, h: q.h, lineHeight: `${q.h}px`, textAlign: 'center', fontSize: '15px', color: res.win ? '#ffd76a' : '#f77' }, root);
    qt.className = 'label';
    qt.textContent = res.win ? `${title} — Clear` : `${title} — Failed`;

    const rows: [string, string, string, string, number][] = [
      ['get_zel_icon', 'get_zel_label', 'get_zel_num', '/apk/zell_thum.png', r.zel ?? 0],
      ['get_karma_icon', 'get_karma_label', 'get_karma_num', 'common/karma_thum.png', r.karma ?? 0],
    ];
    const names: Record<string, string> = { get_zel_label: 'Zel', get_karma_label: 'Karma' };
    for (const [ic, lb, nu, icon, val] of rows) {
      const i = L.get(ic);
      const l = L.get(lb);
      const n = L.get(nu);
      img(root, 'mission_result/mission_result_get_cap_frame.png', { x: l.x - 4, y: l.y, w: 120, h: l.h });
      img(root, icon, { x: i.x, y: i.y, w: i.w, h: i.h });
      const t = el('div', { x: l.x + 4, y: l.y, w: l.w, h: l.h, lineHeight: `${l.h}px`, fontSize: '12px' }, root);
      t.className = 'label';
      t.textContent = names[lb] ?? '';
      bmText(root, 'num32_font', String(val), n, 'right');
    }
    const el_ = L.get('get_exp_label');
    const en = L.get('get_exp_num');
    img(root, 'common/experience_point.png', { x: el_.x, y: el_.y + 2, w: 68, h: 15 });
    bmText(root, 'num32_font', String(r.inc_exp ?? 0), en, 'right');
    const bar = L.get('exp_bar');
    img(root, '/apk/dl_bar_frame.png', { x: bar.x, y: bar.y, w: bar.w, h: bar.h });
    img(root, '/apk/dl_bar.png', { x: bar.x, y: bar.y, w: bar.w * (r.lvlup_flag ? 1 : 0.35), h: bar.h });
    if (r.lvlup_flag) {
      const lv = L.get('lvup_text');
      const t = el('div', { x: lv.x, y: lv.y, w: lv.w, h: lv.h, lineHeight: `${lv.h}px`, textAlign: 'center', fontSize: '16px', color: '#7fd3ff' }, root);
      t.className = 'label';
      t.textContent = 'LEVEL UP!';
    }
    labeledButton(root, '/apk/sub_m_btn', '/apk/ok_btn_label', { x: 109, y: 452, w: 102, h: 42 }, () => go(questScreen())); // below lvup_text (y 412..436)
  },
});
