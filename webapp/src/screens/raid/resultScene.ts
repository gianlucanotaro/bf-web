// Raid result: outcome, first clear, RC up and the rewards (wallet vs present box).
import { music } from '../../audio/catalog.ts';
import type { RaidMissionEndResp } from '../../api/generated.ts';
import { chromeAssets, imageAsset } from '../../ui/chromeAssets.ts';
import { img } from '../../ui/img.ts';
import type { Scene } from '../../ui/scene.ts';
import { artButton, PLATE } from '../../ui/widgets/button.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { el } from '../../ui/stage.ts';
import { presentName } from '../gifts/viewModel.ts';
import { raidResult } from './viewModel.ts';

export const raidResultScene = (reply: RaidMissionEndResp, title: string, names: { item?: (id: number) => string | undefined; unit?: (id: number) => string | undefined }): Scene => {
  const r = raidResult(reply);
  const won = r.outcome === 2;
  return {
    assets: [...chromeAssets, imageAsset('common/base.jpg'), imageAsset('/apk/sub_m_btn1.png'), imageAsset('/apk/sub_m_btn2.png'), imageAsset('/apk/ok_btn_label1.png'), imageAsset('/apk/ok_btn_label2.png')],
    bgm: won ? music.clear : undefined,
    async mount({ root, router, onDispose }) {
      img(root, 'common/base.jpg', { x: 0, y: 0, w: 320, h: 568 });
      el('div', { x: 10, y: 120, w: 300, h: 360, background: 'rgba(0,0,0,0.72)', border: '1px solid #c9a44a', borderRadius: '4px', boxSizing: 'border-box' }, root);
      textLabel(root, { x: 10, y: 132, w: 300, h: 26 }, won ? 'QUEST CLEARED' : 'QUEST OVER', { size: 20, align: 'center', color: won ? '#ffd76a' : '#f77' });
      textLabel(root, { x: 10, y: 162, w: 300, h: 14 }, title, { size: 11, align: 'center', color: '#ffe9b0' });
      let y = 186;
      if (r.firstClear) { textLabel(root, { x: 10, y, w: 300, h: 14 }, 'First clear!', { size: 11, align: 'center', color: '#9fe6ff' }); y += 18; }
      if (r.newClass) { textLabel(root, { x: 10, y, w: 300, h: 14 }, `Raid class up: RC ${r.newClass}`, { size: 11, align: 'center', color: '#ffd76a' }); y += 18; }
      const list = el('div', { x: 24, y: y + 6, w: 272, h: 480 - y - 60 }, root);
      Object.assign(list.style, { overflowY: 'auto' });
      if (!r.rewards.length) textLabel(list, { x: 0, y: 0, w: 272, h: 14 }, won ? 'No rewards this time.' : 'No rewards for a lost run.', { size: 10, color: '#aaa' });
      r.rewards.forEach((rw, i) => {
        const name = presentName({ present_type: rw.present_type, target_id: String(rw.target_id), target_cnt: rw.target_cnt }, names);
        textLabel(list, { x: 0, y: i * 18, w: 190, h: 14 }, name, { size: 11 });
        textLabel(list, { x: 190, y: i * 18, w: 82, h: 14 }, rw.destination === 'wallet' ? 'added' : 'present box', { size: 8, align: 'right', color: '#cdbb8a' });
      });
      const ok = artButton(root, { x: 109, y: 490, ...PLATE.subM }, { base: '/apk/sub_m_btn', label: '/apk/ok_btn_label', text: 'OK' }, () => void router.back());
      onDispose(() => { ok.el.onclick = null; });
    },
  };
};
