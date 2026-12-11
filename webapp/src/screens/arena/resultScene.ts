// Arena result in the original's three steps (layout_arena_battle_end2.csv, layout_arena_result_reward.csv, layout_arena_result_bonus.csv;
// art in content/arena_result and arena_top; 640x960 design halved): the two squads side by side with WIN / LOSE, HP left and damage dealt,
// then points, Karma and the progress bar (with a rank change), then the rank rewards.
import { music } from '../../audio/catalog.ts';
import type { ArenaBattleEndResp, ArenaRankMst } from '../../api/generated.ts';
import { chromeAssets, imageAsset } from '../../ui/chromeAssets.ts';
import { img } from '../../ui/img.ts';
import type { Scene } from '../../ui/scene.ts';
import { artButton, PLATE } from '../../ui/widgets/button.ts';
import { unitIcon } from '../../ui/widgets/icon.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { el } from '../../ui/stage.ts';
import { arenaRankLabel, arenaRewardLines } from './viewModel.ts';

export interface ArenaResultSide {
  name: string; rank: string; leaderUnitId: number; level?: number;
  units: { unitId: number; element?: number }[];
  /** Remaining HP of the squad, percent of its total. */
  hpPct: number;
  damage: number;
}
export interface ArenaResultView { end: ArenaBattleEndResp; player: ArenaResultSide; rival: ArenaResultSide }

const res = (n: string) => `arena_result/${n}.png`;
const top = (n: string) => `arena_top/${n}.png`;
const h = (n: number) => n / 2;

export const arenaResultScene = (view: ArenaResultView, ranks: readonly ArenaRankMst[], itemName: (id: number) => string | undefined): Scene => {
  const r = view.end.result[0];
  const won = r?.result === '1';
  return {
    assets: [
      ...chromeAssets, imageAsset('arena_top/arena_base.jpg'), imageAsset('/apk/sub_m_btn1.png'), imageAsset('/apk/sub_m_btn2.png'), imageAsset('/apk/ok_btn_label1.png'), imageAsset('/apk/ok_btn_label2.png'),
      ...['arena_window_result', 'arena_result_win', 'arena_result_lose', 'arena_result_frame_a0', 'arena_result_frame_a1', 'arena_result_frame_a2', 'arena_result_frame_b0', 'arena_result_frame_b1', 'arena_result_line', 'arena_result_hp', 'arena_result_damage', 'arena_result_crown'].map(n => imageAsset(res(n))),
      imageAsset(top('arena_bar_frame')), imageAsset(top('arena_bar')),
    ],
    bgm: won ? music.clear : undefined,
    async mount({ root, router, onDispose }) {
      img(root, 'arena_top/arena_base.jpg', { x: 0, y: 0, w: 320, h: 568 });
      const page = el('div', { x: 0, y: 0, w: 320, h: 568 }, root);
      let step = 0;
      const pages: (() => void)[] = [compare, points, ...(arenaRewardLines(view.end.rewards).length ? [rewards] : [])];

      function nextButton(): void {
        const ok = artButton(page, { x: 109, y: 505, ...PLATE.subM }, { base: '/apk/sub_m_btn', label: '/apk/ok_btn_label', text: 'OK' }, () => {
          step += 1;
          if (step >= pages.length) void router.back(); else show();
        });
        onDispose(() => { ok.el.onclick = null; });
      }
      function show(): void { page.replaceChildren(); pages[step]!(); nextButton(); }

      function compare(): void {
        img(page, res('arena_window_result'), { x: 0, y: 124, w: 320, h: 356 });
        const side = (s: ArenaResultSide, left: boolean, win: boolean) => {
          const fx = left ? 0 : 174;
          img(page, res(win ? 'arena_result_frame_a1' : 'arena_result_frame_a2'), { x: fx, y: 148, w: 146, h: 72 });
          unitIcon(page, { x: left ? 48 : 222, y: 158, w: 51, h: 51 }, { unitId: s.leaderUnitId });
          const wx = left ? 12 : 188;
          if (win) img(page, res('arena_result_win'), { x: wx, y: 124, w: 120, h: 40 });
          else img(page, res('arena_result_lose'), { x: left ? 36 : 212, y: 132, w: 76, h: 24 });
          const tx = left ? 12 : 196;
          textLabel(page, { x: tx, y: 216, w: 122, h: 15 }, s.name, { size: 12, align: 'center' });
          textLabel(page, { x: tx, y: 232, w: 122, h: 13 }, s.level ? `Lv ${s.level}` : '', { size: 10, align: 'center', color: '#ffe9b0' });
          textLabel(page, { x: tx, y: 244, w: 122, h: 13 }, s.rank, { size: 10, align: 'center', color: '#ffb050' });
          img(page, res(left ? 'arena_result_frame_b0' : 'arena_result_frame_b1'), { x: left ? 8 : 244, y: 256, w: 68, h: 218 });
          s.units.slice(0, 4).forEach((u, i) => unitIcon(page, { x: left ? 16 : 252, y: 263 + i * 51, w: 51, h: 51 }, { unitId: u.unitId, element: u.element }));
        };
        side(view.rival, true, !won); side(view.player, false, won);
        const row = (y: number, label: string, art: string, a: string, b: string, aWins: boolean, bWins: boolean) => {
          img(page, res('arena_result_line'), { x: 70, y, w: 180, h: 16 });
          img(page, res(art), { x: 108, y: y - 16, w: 104, h: 15 });
          textLabel(page, { x: 76, y: y + 1, w: 77, h: 14 }, a, { size: 11, align: 'right' });
          textLabel(page, { x: 166, y: y + 1, w: 77, h: 14 }, b, { size: 11, align: 'right' });
          if (aWins) img(page, res('arena_result_crown'), { x: 77, y: y - 24, w: 32, h: 24 });
          if (bWins) img(page, res('arena_result_crown'), { x: 211, y: y - 24, w: 32, h: 24 });
          void label;
        };
        const R = view.rival, P = view.player;
        row(328, 'hp', 'arena_result_hp', `${Math.round(R.hpPct)}%`, `${Math.round(P.hpPct)}%`, R.hpPct > P.hpPct, P.hpPct > R.hpPct);
        row(388, 'damage', 'arena_result_damage', R.damage.toLocaleString(), P.damage.toLocaleString(), R.damage > P.damage, P.damage > R.damage);
      }

      function points(): void {
        img(page, res('arena_window_result'), { x: 0, y: 124, w: 320, h: 356 });
        textLabel(page, { x: 10, y: 140, w: 300, h: 28 }, won ? 'VICTORY' : 'DEFEAT', { size: 22, align: 'center', color: won ? '#ffd76a' : '#f77' });
        if (!r) return;
        textLabel(page, { x: 60, y: 200, w: 100, h: 20 }, 'Karma', { size: 14, color: '#ffe9b0' });
        textLabel(page, { x: 170, y: 198, w: 90, h: 22 }, `+${r.karma}`, { size: 16, align: 'right' });
        textLabel(page, { x: 60, y: 230, w: 100, h: 20 }, 'Points', { size: 14, color: '#ffe9b0' });
        textLabel(page, { x: 170, y: 228, w: 90, h: 22 }, `${r.after_point >= r.before_point ? '+' : ''}${r.after_point - r.before_point}`, { size: 16, align: 'right', color: '#ffd76a' });
        const next = ranks.find(k => k.id === Number(r.after_rank_id) + 1);
        const cur = ranks.find(k => k.id === Number(r.after_rank_id));
        img(page, top('arena_bar_frame'), { x: 25, y: 266, w: 270, h: 14 });
        if (next && cur) {
          const frac = Math.min(1, Math.max(0, (r.after_point - cur.rank_point_start) / Math.max(1, next.rank_point_start - cur.rank_point_start)));
          img(page, top('arena_bar'), { x: 28, y: 268, w: Math.round(264 * frac), h: 10 });
          textLabel(page, { x: 20, y: 286, w: 280, h: 16 }, `${Math.max(0, next.rank_point_start - r.after_point)} points to ${arenaRankLabel(next.id, ranks)}`, { size: 11, align: 'center' });
        }
        textLabel(page, { x: 20, y: 310, w: 280, h: 16 }, `${r.after_point} pts`, { size: 12, align: 'center' });
        if (r.before_rank_id !== r.after_rank_id) {
          textLabel(page, { x: 0, y: 336, w: 320, h: 18 }, `${arenaRankLabel(r.before_rank_id, ranks)} → ${arenaRankLabel(r.after_rank_id, ranks)}`, { size: 14, align: 'center', color: '#ffd76a' });
        }
        if (r.bonus_point) textLabel(page, { x: 20, y: 362, w: 280, h: 14 }, `Bonus +${r.bonus_point}`, { size: 11, align: 'center', color: '#9fe6ff' });
      }

      function rewards(): void {
        img(page, res('arena_window_result'), { x: 0, y: 124, w: 320, h: 356 });
        textLabel(page, { x: 0, y: 140, w: 320, h: 24 }, 'Rank rewards', { size: 16, align: 'center', color: '#ffd76a' });
        const list = el('div', { x: 30, y: 290, w: 260, h: 170 }, page);
        Object.assign(list.style, { overflowY: 'auto' });
        arenaRewardLines(view.end.rewards).forEach((l, i) => textLabel(list, { x: 0, y: i * 20, w: 260, h: 16 }, l.kind === 'gems' ? `${l.quantity} Gems` : `${itemName(l.itemId) ?? `Item #${l.itemId}`} x${l.quantity}`, { size: 12 }));
        textLabel(page, { x: 0, y: 470, w: 320, h: 14 }, 'Sent to the present box', { size: 9, align: 'center', color: '#ccc' });
      }

      show();
    },
  };
};
