// Colosseum result: the match verdict (WIN / LOSE art from arena_result), the two fights (Attack, Defence), CBP before -> after.
import { music } from '../../audio/catalog.ts';
import type { ColosseumBattleEndResp } from '../../api/generated.ts';
import { chromeAssets, imageAsset } from '../../ui/chromeAssets.ts';
import { img } from '../../ui/img.ts';
import type { Scene } from '../../ui/scene.ts';
import { artButton, PLATE } from '../../ui/widgets/button.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { colosseumResult } from './viewModel.ts';

export const colosseumResultScene = (end: ColosseumBattleEndResp, className: string): Scene => {
  const r = colosseumResult(end.results);
  return {
    assets: [...chromeAssets, imageAsset('arena_top/arena_base.jpg'), imageAsset('arena_result/arena_window_result.png'), imageAsset('arena_result/arena_result_win.png'), imageAsset('arena_result/arena_result_lose.png'),
      imageAsset('/apk/sub_m_btn1.png'), imageAsset('/apk/sub_m_btn2.png'), imageAsset('/apk/ok_btn_label1.png'), imageAsset('/apk/ok_btn_label2.png')],
    bgm: r.won ? music.clear : undefined,
    async mount({ root, router, onDispose }) {
      img(root, 'arena_top/arena_base.jpg', { x: 0, y: 0, w: 320, h: 568 });
      img(root, 'arena_result/arena_window_result.png', { x: 0, y: 124, w: 320, h: 356 });
      if (r.won) img(root, 'arena_result/arena_result_win.png', { x: 100, y: 130, w: 120, h: 40 });
      else img(root, 'arena_result/arena_result_lose.png', { x: 122, y: 138, w: 76, h: 24 });
      textLabel(root, { x: 0, y: 214, w: 320, h: 16 }, className, { size: 12, align: 'center', color: '#ffe9b0' });
      if (r.doubleWin) textLabel(root, { x: 0, y: 232, w: 320, h: 16 }, 'DOUBLE WIN', { size: 13, align: 'center', color: '#ffd76a' });
      [['Attack', r.attack], ['Defence', r.defence]].forEach(([label, fight], i) => {
        const f = fight as typeof r.attack;
        textLabel(root, { x: 60, y: 268 + i * 26, w: 100, h: 16 }, String(label), { size: 13, color: '#ffe9b0' });
        textLabel(root, { x: 170, y: 268 + i * 26, w: 90, h: 16 }, f.result === 1 ? 'WIN' : 'LOSE', { size: 13, align: 'right', color: f.result === 1 ? '#ffd76a' : '#f77' });
      });
      textLabel(root, { x: 60, y: 336, w: 100, h: 16 }, 'CBP', { size: 13, color: '#ffe9b0' });
      textLabel(root, { x: 150, y: 336, w: 110, h: 16 }, `${r.summary.before_cbp} → ${r.summary.after_cbp} (+${r.earnedCbp})`, { size: 12, align: 'right' });
      if (r.summary.bonus_point) textLabel(root, { x: 60, y: 360, w: 200, h: 14 }, `Bonus +${r.summary.bonus_point}`, { size: 11, align: 'right', color: '#9fe6ff' });
      const ok = artButton(root, { x: 109, y: 505, ...PLATE.subM }, { base: '/apk/sub_m_btn', label: '/apk/ok_btn_label', text: 'OK' }, () => void router.back());
      onDispose(() => { ok.el.onclick = null; });
    },
  };
};
