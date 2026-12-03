import { music } from '../../audio/catalog.ts';
// Quest results (MissionResultScene, layout_mission_result_top.csv): common/base.jpg,
// mission_result_get_cap_frame.png label plates, zell_thum / karma_thum / experience_point
// icons, num32 bitmap numbers, dl_bar exp bar, composite OK button.
import { el } from '../../ui/stage.ts';
import { Layout } from '../../ui/layout.ts';
import { img, windowFrame } from '../../ui/img.ts';
import type { Scene } from '../../ui/scene.ts';
import { artButton, PLATE } from '../../ui/widgets/button.ts';
import { bitmapLabel } from '../../ui/widgets/label.ts';
import { resultAssets, resultLayout } from './assets.ts';
import type { MissionRewardInfo } from '../../api/generated.ts';

export const resultScene = (title: string, win: boolean, reward: MissionRewardInfo): Scene => ({
  assets: resultAssets,
  bgm: win ? music.clear : undefined,
  async mount({ root, signal, router, onDispose }) {
    const L = await Layout.load(resultLayout, 'body');
    signal.throwIfAborted();
    img(root, 'common/base.jpg', { x: 0, y: 0, w: 320, h: 568 });
    windowFrame(root, { x: 10, y: 160, w: 300, h: 282 }); // encloses quest_name .. lvup_text
    const q = L.get('quest_name');
    const qt = el('div', { x: q.x, y: q.y, w: q.w, h: q.h, lineHeight: `${q.h}px`, textAlign: 'center', fontSize: '15px', color: win ? '#ffd76a' : '#f77' }, root);
    qt.className = 'label';
    qt.textContent = win ? `${title} — Clear` : `${title} — Failed`;

    const rows: [string, string, string, string, number][] = [
      ['get_zel_icon', 'get_zel_label', 'get_zel_num', '/apk/zell_thum.png', reward.zel],
      ['get_karma_icon', 'get_karma_label', 'get_karma_num', 'common/karma_thum.png', reward.karma],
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
      bitmapLabel(root, n, 'num32_font', val);
    }
    const el_ = L.get('get_exp_label');
    const en = L.get('get_exp_num');
    img(root, 'common/experience_point.png', { x: el_.x, y: el_.y + 2, w: 68, h: 15 });
    bitmapLabel(root, en, 'num32_font', reward.inc_exp);
    const bar = L.get('exp_bar');
    img(root, '/apk/dl_bar_frame.png', { x: bar.x, y: bar.y, w: bar.w, h: bar.h });
    img(root, '/apk/dl_bar.png', { x: bar.x, y: bar.y, w: bar.w * (reward.lvlup_flag ? 1 : 0.35), h: bar.h });
    if (reward.lvlup_flag) {
      const lv = L.get('lvup_text');
      const t = el('div', { x: lv.x, y: lv.y, w: lv.w, h: lv.h, lineHeight: `${lv.h}px`, textAlign: 'center', fontSize: '16px', color: '#7fd3ff' }, root);
      t.className = 'label';
      t.textContent = 'LEVEL UP!';
    }
    // The original OK plate sits below lvup_text (y 412..436).
    const ok = artButton(root, { x: 109, y: 452, ...PLATE.subM },
      { base: '/apk/sub_m_btn', label: '/apk/ok_btn_label', text: 'OK' }, () => router.pop());
    onDispose(() => { ok.el.onclick = null; });
  },
});
