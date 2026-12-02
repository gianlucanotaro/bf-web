// Quest results: win/lose, rewards the server granted, then back to the quest list.
import { el } from '../ui/stage.ts';
import { go, type Screen } from '../ui/router.ts';
import type { BattleResult } from '../battle/engine.ts';
import type { Row } from '../data/schema.ts';
import { questScreen } from './quest.ts';

interface Reward { zel?: number; karma?: number; inc_exp?: number; lvlup_flag?: number; before_level?: number }

export const resultScreen = (title: string, res: BattleResult, end: Row & { reward_info?: Row[] }): Screen => ({
  mount(root) {
    const r = (end.reward_info?.[0] ?? {}) as Reward;
    const box = el('div', { x: 20, y: 100, w: 280, h: 300, borderRadius: '10px', background: 'rgba(30,24,50,0.95)', border: '2px solid #b89b52' }, root);
    const h = el('div', { x: 0, y: 16, w: 280, textAlign: 'center', fontSize: '22px', color: res.win ? '#ffd76a' : '#f77' }, box);
    h.className = 'label';
    h.textContent = res.win ? 'QUEST CLEAR' : 'QUEST FAILED';
    const t = el('div', { x: 0, y: 50, w: 280, textAlign: 'center', fontSize: '12px' }, box);
    t.className = 'label';
    t.textContent = title;
    const lines = el('div', { x: 30, y: 84, w: 220, fontSize: '13px', lineHeight: '24px' }, box);
    lines.className = 'label';
    lines.innerHTML = [
      `Turns <b style="float:right">${res.turns}</b>`,
      `EXP <b style="float:right">+${r.inc_exp ?? 0}</b>`,
      `Zel <b style="float:right;color:#ffd76a">+${(r.zel ?? 0).toLocaleString()}</b>`,
      `Karma <b style="float:right;color:#9eff8a">+${(r.karma ?? 0).toLocaleString()}</b>`,
      `Brave Crystals <b style="float:right">${res.bcCollected}</b>`,
      r.lvlup_flag ? `<span style="color:#7fd3ff">LEVEL UP!</span>` : '',
    ].join('<br>');
    const ok = el('div', { x: 70, y: 244, w: 140, h: 38, lineHeight: '38px', textAlign: 'center', fontSize: '15px', borderRadius: '8px', background: 'linear-gradient(#d9a441,#8a5a12)', border: '1px solid #f3d27a' }, box);
    ok.className = 'btn label';
    ok.textContent = 'OK';
    ok.onclick = () => go(questScreen());
  },
});
