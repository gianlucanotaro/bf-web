// Frontier result screen: layout_challengeResultScene2.csv / FrontierGateResultScene (640x960 design, halved), art from content/challeng/.
import { music } from '../../audio/catalog.ts';
import { Layout } from '../../ui/layout.ts';
import { img } from '../../ui/img.ts';
import { chromeAssets, imageAsset, layoutAsset } from '../../ui/chromeAssets.ts';
import type { Scene } from '../../ui/scene.ts';
import { artButton, PLATE } from '../../ui/widgets/button.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { el } from '../../ui/stage.ts';
import { gradeLabel, isNewRecord, type FrontierResult } from './resultModel.ts';

const LAYOUT = 'layout_challengeResultScene2';
const art = (n: string) => `challeng/${n}.png`;

export const frontierResultScene = (r: FrontierResult): Scene => ({
  assets: [
    ...chromeAssets, layoutAsset(LAYOUT), imageAsset('common/base.jpg'),
    ...['challeng_title_2', 'challeng_result_base', 'challeng_assess', 'challeng_assess_markS', 'challeng_result_pt', 'challeng_reward'].map(n => imageAsset(art(n))),
    '/apk/zell_thum.png', 'common/karma_thum.png', '/apk/sub_m_btn1.png', '/apk/sub_m_btn2.png', '/apk/ok_btn_label1.png', '/apk/ok_btn_label2.png',
  ].map(a => (typeof a === 'string' ? imageAsset(a) : a)),
  bgm: r.win ? music.clear : undefined,
  async mount({ root, signal, router, onDispose }) {
    const L = await Layout.load(LAYOUT, 'body');
    signal.throwIfAborted();
    img(root, 'common/base.jpg', { x: 0, y: 0, w: 320, h: 568 });
    img(root, art('challeng_result_base'), { x: 0, y: 140, w: 320, h: 330 });
    const t = L.get('title_bg');
    img(root, art('challeng_title_2'), { x: t.x, y: t.y, w: 206, h: 36 });
    textLabel(root, { x: 10, y: t.y + 40, w: 300, h: 16 }, `${r.title} — ${r.win ? 'Complete' : 'Failed'}`, { size: 11, align: 'center', color: r.win ? '#ffd76a' : '#f77' });

    const cap = L.get('assess_cap');
    img(root, art('challeng_assess'), { x: cap.x, y: cap.y, w: 61, h: 21 });
    if (r.grade) {
      const m = L.get('assess_mark');
      img(root, art('challeng_assess_markS'), { x: m.x - 26, y: m.y, w: 21, h: 21 });
      textLabel(root, { x: m.x - 26, y: m.y + 3, w: 21, h: 14 }, gradeLabel(r.grade), { size: 10, align: 'center', color: '#222' });
    }
    const pt = L.get('assess_pt');
    textLabel(root, { x: pt.x, y: pt.y + 4, w: pt.w, h: 18 }, r.score, { size: 14, align: 'right', color: '#fff' });
    if (isNewRecord(r)) {
      const n = L.get('new_record');
      textLabel(root, { x: n.x, y: n.y + 2, w: n.w, h: 16 }, 'NEW RECORD!', { size: 11, align: 'right', color: '#ff7' });
    }
    let y = pt.y + 28;
    if (r.floors) { textLabel(root, { x: 20, y, w: 280, h: 16 }, `Floors cleared: ${r.floors.cleared}/${r.floors.total}`, { size: 11 }); y += 20; }
    if (r.service !== undefined) { textLabel(root, { x: 20, y, w: 280, h: 16 }, `Frontier Service +${r.service}`, { size: 11, color: '#9fe6ff' }); y += 20; }

    for (const [icon, label, num, art_, val] of [['get_zel_icon', 'get_zel_label', 'get_zel_num', '/apk/zell_thum.png', r.zel], ['get_karma_icon', 'get_karma_label', 'get_karma_num', 'common/karma_thum.png', r.karma]] as const) {
      const i = L.get(icon), l = L.get(label), n = L.get(num);
      img(root, art_, { x: i.x, y: i.y, w: i.w, h: i.h });
      textLabel(root, { x: l.x, y: l.y + 4, w: l.w, h: l.h }, label === 'get_zel_label' ? 'Zel' : 'Karma', { size: 12 });
      textLabel(root, { x: n.x, y: n.y + 4, w: n.w, h: n.h }, String(val), { size: 12, align: 'right', color: '#ffe080' });
    }
    const rb = { y: L.get('get_karma_icon').y + 34 };
    if (r.rewards.length) {
      img(root, art('challeng_reward'), { x: 6, y: rb.y, w: 64, h: 18 });
      const list = el('div', { x: 20, y: rb.y + 22, w: 280, h: 490 - (rb.y + 22) }, root);
      Object.assign(list.style, { overflowY: 'auto' });
      r.rewards.forEach((line, i) => textLabel(list, { x: 0, y: i * 16, w: 280, h: 14 }, line, { size: 10 }));
    }
    const ok = artButton(root, { x: 109, y: 505, ...PLATE.subM }, { base: '/apk/sub_m_btn', label: '/apk/ok_btn_label', text: 'OK' }, () => void router.back());
    onDispose(() => { ok.el.onclick = null; });
  },
});
