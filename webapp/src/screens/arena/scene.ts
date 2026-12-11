// Arena hub (layout_arena_top.csv, layout_arena_suggest_enemy.csv, layout_arena_rank.csv; art in content/arena_top): your rank and Arena
// points, Fight (opponent offer, Search Again, Battle) and the Total / Friends rankings. The battle itself is a separate scene.
import { music } from '../../audio/catalog.ts';
import type { ArenaRankMst, ArenaSuggestEnemy, FriendUserArenaInfo, UserArenaInfo } from '../../api/generated.ts';
import type { ArenaService } from '../../game/services/arena.ts';
import type { Store } from '../../game/store.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import { chromeAssets, imageAsset, layoutAsset, subHeaderAssets } from '../../ui/chromeAssets.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { img } from '../../ui/img.ts';
import type { Scene } from '../../ui/scene.ts';
import { artButton } from '../../ui/widgets/button.ts';
import { alertDialog, confirmDialog } from '../../ui/widgets/dialog.ts';
import { unitIcon } from '../../ui/widgets/icon.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { scrollList } from '../../ui/widgets/list.ts';
import { el, STAGE_H } from '../../ui/stage.ts';
import { arenaParty } from '../../game/party.ts';
import { Layout } from '../../ui/layout.ts';
import { openArenaDeck, openColosseum } from '../routes.ts';
import { footerWith } from '../home.ts';
import { arenaEntryState, arenaRankLabel, orderArenaRanking } from './viewModel.ts';

const art = (n: string) => `arena_top/${n}.png`;
type Mode = 'top' | 'ranking';
const view: { mode: Mode; tab: 'total' | 'friends' } = { mode: 'top', tab: 'total' };

/** `battle` starts the fight against the accepted offer (the battle scene is built separately). */
export function arenaScene(
  store: Store, progression: HeaderProgression, arena: ArenaService, ranks: () => readonly ArenaRankMst[], refillCost: () => number | undefined,
  battle?: (router: import('../../ui/scene.ts').Router, enemy: ArenaSuggestEnemy) => Promise<void>,
): Scene {
  return {
    assets: [
      ...chromeAssets, ...subHeaderAssets, imageAsset('arena_top/arena_base.jpg'), imageAsset('/apk/list_frame0.png'), ...['total_ranking_btn_label1','total_ranking_btn_label2','friend_ranking_btn_label1','friend_ranking_btn_label2'].map(n => imageAsset(`arena/${n}.png`)), ...['arena_ranking_total_caption','arena_ranking_friend_caption','arena_rank_crown_1','arena_rank_crown_2','arena_rank_crown_3'].map(n => imageAsset(art(n))), layoutAsset('layout_arena_top'),
      ...['arena_window_vs', 'arena_window', 'arena_header', 'arena_footer', 'arena_rank', 'arena_point', 'arena_bar_frame', 'arena_bar', 'arena_red_btn1', 'arena_red_btn2', 'arena_red_btn1_entry', 'arena_red_btn1_battle', 'arena_btn_ranking1', 'arena_btn_ranking2', 'arena_btn_record1', 'arena_btn_record2', 'arena_btn_unit_designation1', 'arena_btn_unit_designation2']
        .map(n => imageAsset(art(n))),
    ],
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal } = ctx;
      img(root, 'arena_top/arena_base.jpg', { x: 0, y: 0, w: 320, h: STAGE_H });
      const body = el('div', { x: 0, y: 0, w: 320, h: STAGE_H }, root);
      const headerHost = el('div', { x: 0, y: 0, w: 320, h: STAGE_H }, root);
      subHeader(headerHost, 'Arena', () => { if (view.mode === 'ranking') { view.mode = 'top'; render(); } else void router.pop(); });
      // The host spans the stage so the sub-header can be placed in stage coordinates; only its own controls take clicks.
      headerHost.style.pointerEvents = 'none';
      for (const child of headerHost.querySelectorAll<HTMLElement>('*')) child.style.pointerEvents = 'auto';
      let offer: ArenaSuggestEnemy | undefined;
      const L = await Layout.load('layout_arena_top', 'body');
      signal.throwIfAborted();

      const standing = (): UserArenaInfo | undefined => store.get('arena').standing;
      async function refresh(): Promise<void> {
        await arena.start().catch(error => console.warn('arena start', error));
        render();
      }
      const chip = (x: number, w: number, label: string, on: () => void, active = false) => {
        const b = el('div', { x, y: 158, w, h: 24 }, body);
        Object.assign(b.style, { background: active ? 'rgba(60,110,200,0.9)' : 'rgba(20,16,8,0.85)', border: '1px solid #c9a44a', borderRadius: '3px', boxSizing: 'border-box', cursor: 'pointer' });
        b.setAttribute('role', 'button'); b.setAttribute('aria-label', label);
        textLabel(b, { x: 0, y: 5, w, h: 14 }, label, { size: 10, align: 'center' }).el.style.pointerEvents = 'none';
        b.onclick = on;
      };
      const button = (x: number, y: number, w: number, h: number, label: string, on: () => void | Promise<unknown>) => {
        const b = el('div', { x, y, w, h }, body);
        Object.assign(b.style, { background: 'linear-gradient(#d33,#811)', border: '1px solid #f0c070', borderRadius: '4px', boxSizing: 'border-box', cursor: 'pointer' });
        b.setAttribute('role', 'button'); b.setAttribute('aria-label', label);
        textLabel(b, { x: 0, y: (h - 16) / 2, w, h: 16 }, label, { size: 13, align: 'center' }).el.style.pointerEvents = 'none';
        b.onclick = () => void Promise.resolve(on()).catch(e => alertDialog(root, e instanceof Error ? e.message : String(e), { signal }));
        return b;
      };

      function render(): void {
        body.replaceChildren();
        headerHost.style.display = offer || view.mode === 'top' ? 'none' : '';
        if (offer) return void renderOffer(offer);
        if (view.mode === 'ranking') return void renderRanking();
        renderTop();
      }

      function renderTop(): void {
        const s = standing();
        const rankId = Number(s?.arena_rank_id ?? 0);
        const list = ranks();
        const current = list.find(r => r.id === rankId);
        const next = list.find(r => r.id === rankId + 1);
        const at = (name: string) => L.get(name);
        const put = (name: string, file: string, scale = 1) => { const b = at(name); return img(body, art(file), { x: b.x, y: b.y, w: b.w * scale, h: b.h * scale }); };
        const win = at('arena_window');
        const band = img(body, art('arena_window'), { x: win.x, y: win.y, w: win.w, h: win.h });
        band.style.opacity = '0.85';
        put('arena_header', 'arena_header');
        put('arena_footer', 'arena_footer');
        const cap = at('arena_rank_cap');
        img(body, art('arena_rank'), { x: cap.x, y: cap.y + 2, w: 77, h: 14 });
        const nm = at('arena_rank_name');
        textLabel(body, { x: nm.x, y: nm.y, w: nm.w, h: nm.h }, arenaRankLabel(rankId, list), { size: 15, align: 'center', color: '#ffe9b0' });
        const tc = at('total_result_cap'), tr = at('total_result');
        img(body, art('arena_point'), { x: tc.x - 8, y: tc.y + 4, w: 75, h: 13 });
        textLabel(body, { x: tr.x + 18, y: tr.y + 2, w: tr.w, h: tr.h }, `${(s?.ranking_point ?? 0).toLocaleString()}`, { size: 14, align: 'left', color: '#ffb050' });
        const frame = at('arena_bar_frame');
        img(body, art('arena_bar_frame'), { x: frame.x, y: frame.y, w: frame.w, h: frame.h });
        if (next && current) {
          const have = (s?.ranking_point ?? 0) - current.rank_point_start;
          const frac = Math.min(1, Math.max(0, have / Math.max(1, next.rank_point_start - current.rank_point_start)));
          const bar = at('rank_point_bar');
          img(body, art('arena_bar'), { x: frame.x + 4, y: frame.y + 3, w: Math.round((frame.w - 8) * frac), h: frame.h - 7 });
          void bar;
          const need = at('next_rank_point_cap'), np = at('next_rank_point');
          textLabel(body, { x: need.x, y: need.y + 6, w: need.w, h: 14 }, 'To next rank', { size: 9, color: '#d9c48a' });
          textLabel(body, { x: np.x - 14, y: np.y + 4, w: np.w, h: np.h }, `${Math.max(0, next.rank_point_start - (s?.ranking_point ?? 0))} pts`, { size: 11, align: 'right' });
        }
        const rp = at('rank_point');
        textLabel(body, { x: rp.x - 14, y: rp.y + 2, w: rp.w, h: rp.h }, `Wins ${s?.win_cnt ?? 0} / ${s?.battle_cnt ?? 0}`, { size: 10, align: 'right' });

        const team = store.get('team');
        const entry = arenaEntryState(team, refillCost());
        const eb = at('arena_entry_btn');
        const go = el('div', { x: eb.x, y: eb.y, w: eb.w, h: eb.h }, body);
        go.className = 'btn';
        go.setAttribute('role', 'button'); go.setAttribute('aria-label', 'Fight');
        const plate = img(go, art('arena_red_btn1'), { x: 0, y: 0, w: eb.w, h: eb.h });
        img(go, art('arena_red_btn1_entry'), { x: 0, y: 0, w: eb.w, h: eb.h });
        go.onpointerdown = () => { plate.src = plate.src.replace('btn1.png', 'btn2.png'); };
        go.onpointerup = go.onpointerleave = () => { plate.src = plate.src.replace('btn2.png', 'btn1.png'); };
        textLabel(body, { x: eb.x, y: eb.y + eb.h - 12, w: eb.w, h: 12 }, `Arena Orbs ${team.fight_point ?? 0}/${team.max_fight_point ?? 0}`, { size: 9, align: 'center', color: '#9fe6ff' });
        go.onclick = () => void (async () => {
          if (entry.kind !== 'fight') {
            if (entry.kind === 'refill' && await confirmDialog(root, `Refill your Arena Orbs for ${entry.cost} gems?`, { signal })) { await arena.refillOrbs(entry.cost); await refresh(); return; }
            if (entry.kind === 'brave-coin-shortage') return void await alertDialog(root, `You need ${entry.missing} more gems to refill your Arena Orbs.`, { signal });
            return void await alertDialog(root, 'You have no Arena Orbs left.', { signal });
          }
          offer = (await arena.matching()).enemy[0];
          render();
        })().catch(e => alertDialog(root, e instanceof Error ? e.message : String(e), { signal }));

        const tile = (name: string, file: string, label: string, on: () => void) => {
          const b = at(name);
          const t = artButton(body, { x: b.x - 6, y: b.y, w: 94, h: 32 }, { base: '/apk/sub_s_btn', label: `arena_top/${file}`, size: { w: 94, h: 32 } }, on);
          t.el.setAttribute('aria-label', label);
        };
        const back = at('back_btn');
        artButton(body, { x: back.x + 4, y: Math.max(back.y, 108), w: 64, h: 40 }, { base: '/apk/header_back_btn' }, () => void router.pop()).el.setAttribute('aria-label', 'Back');
        const colo = artButton(body, { x: 113, y: at('ranking_btn').y + 40, w: 94, h: 32 }, { base: '/apk/sub_s_btn', size: { w: 94, h: 32 }, text: 'Colosseum' }, () => void openColosseum(router));
        colo.el.setAttribute('aria-label', 'Colosseum');
        tile('ranking_btn', 'arena_btn_ranking', 'Ranking', () => { view.mode = 'ranking'; render(); });
        tile('unit_edit_btn', 'arena_btn_unit_designation', 'Arena squad', () => void openArenaDeck(router));
        tile('unit_archive_btn', 'arena_btn_record', 'Records', () => void alertDialog(root, `Fights ${s?.battle_cnt ?? 0}, wins ${s?.win_cnt ?? 0}. Defense: ${s?.battle_cnt_accept ?? 0} entries, ${s?.win_cnt_accept ?? 0} wins.`, { signal }));
      }

      function renderOffer(o: ArenaSuggestEnemy): void {
        // Drawn over the hub chrome: a second sub-header (Arena Battle, Back returns to the hub) with the Refresh plate beside it.
        body.replaceChildren();
        subHeader(body, 'Arena Battle', () => { offer = undefined; render(); });
        const refreshBtn = el('div', { x: 232, y: 118, w: 82, h: 30, zIndex: '5' }, body);
        refreshBtn.className = 'btn';
        Object.assign(refreshBtn.style, { background: 'linear-gradient(#35c,#127)', border: '2px solid #d9b25a', borderRadius: '5px', boxSizing: 'border-box', cursor: 'pointer' });
        refreshBtn.setAttribute('role', 'button'); refreshBtn.setAttribute('aria-label', 'Refresh');
        textLabel(refreshBtn, { x: 0, y: 6, w: 82, h: 16 }, 'Refresh', { size: 13, align: 'center' }).el.style.pointerEvents = 'none';
        refreshBtn.onclick = () => void arena.matching().then(r => { offer = r.enemy[0]; render(); }).catch(e => alertDialog(root, e instanceof Error ? e.message : String(e), { signal }));

        img(body, art('arena_window_vs'), { x: 0, y: 160, w: 320, h: 188 });
        const me = standing();
        const lead = arenaParty(store).units[0]?.unit_id;
        const side = (x: number, unit: number, name: string, rank: string, points: number, wins: number, losses: number) => {
          unitIcon(body, { x: x + 36, y: 176, w: 52, h: 52 }, { unitId: unit });
          textLabel(body, { x, y: 232, w: 124, h: 16 }, name, { size: 13, align: 'center' });
          textLabel(body, { x, y: 249, w: 124, h: 14 }, rank, { size: 11, align: 'center', color: '#ffe9b0' });
          textLabel(body, { x, y: 264, w: 124, h: 14 }, `${points.toLocaleString()}pt`, { size: 11, align: 'center', color: '#ffb050' });
          textLabel(body, { x, y: 284, w: 124, h: 14 }, 'Battle Record', { size: 10, align: 'center', color: '#d9c48a' });
          textLabel(body, { x, y: 298, w: 124, h: 16 }, `W: ${wins} L: ${losses}`, { size: 12, align: 'center' });
        };
        side(10, Number(o.unit_id), o.handle_name, arenaRankLabel(o.arena_rank_id, ranks()), o.ranking_point, o.win_cnt, Math.max(0, o.battle_cnt - o.win_cnt));
        side(186, Number(lead ?? 0), store.get('user').handle_name ?? 'You', arenaRankLabel(me?.arena_rank_id ?? 0, ranks()), me?.ranking_point ?? 0, me?.win_cnt ?? 0, Math.max(0, (me?.battle_cnt ?? 0) - (me?.win_cnt ?? 0)));

        const go = el('div', { x: 0, y: 354, w: 320, h: 96 }, body);
        go.className = 'btn';
        go.setAttribute('role', 'button'); go.setAttribute('aria-label', 'Battle!!');
        const plate = img(go, art('arena_red_btn1'), { x: 0, y: 0, w: 320, h: 96 });
        img(go, art('arena_red_btn1_battle'), { x: 0, y: 0, w: 320, h: 96 });
        go.onpointerdown = () => { plate.src = plate.src.replace('btn1.png', 'btn2.png'); };
        go.onpointerup = go.onpointerleave = () => { plate.src = plate.src.replace('btn2.png', 'btn1.png'); };
        go.onclick = () => void (async () => {
          if (!battle) return void await alertDialog(root, 'Arena battles are not available yet.', { signal });
          await battle(router, o);
        })().catch(e => alertDialog(root, e instanceof Error ? e.message : String(e), { signal }));

        const tip = el('div', { x: 0, y: STAGE_H - 82, w: 320, h: 22, background: 'rgba(0,0,0,0.78)' }, body);
        textLabel(tip, { x: 4, y: 4, w: 312, h: 14 }, 'Tap Battle!! to fight this opponent, or Refresh to find another.', { size: 9 });
      }

      async function renderRanking(): Promise<void> {
        const win = img(body, art('arena_window'), { x: 0, y: 152, w: 320, h: STAGE_H - 152 - 52 });
        win.style.opacity = '0.9';
        const tab = (x: number, file: string, label: string, t: 'total' | 'friends') => {
          const b = artButton(body, { x, y: 156, w: 94, h: 32 }, { base: '/apk/sub_s_btn', label: `arena/${file}`, size: { w: 94, h: 32 } }, () => { view.tab = t; render(); });
          b.el.setAttribute('aria-label', label);
          if (view.tab !== t) b.el.style.opacity = '0.6';
        };
        tab(20, 'total_ranking_btn_label', 'Total ranking', 'total');
        tab(126, 'friend_ranking_btn_label', 'Friends ranking', 'friends');
        const top = 194, h = STAGE_H - 52 - top;
        const rows = orderArenaRanking(view.tab === 'total' ? await arena.ranking() : await arena.friends());
        if (view.mode !== 'ranking') return;
        scrollList(body, { x: 0, y: top, w: 320, h }, rows as FriendUserArenaInfo[], (r, _i, box) => {
          const c = el('div', { x: box.x, y: box.y, w: 320, h: 56 });
          if (r.position >= 1 && r.position <= 3) img(c, art(`arena_rank_crown_${r.position}`), { x: 4, y: 14, w: 32, h: 24 });
          else textLabel(c, { x: 2, y: 18, w: 38, h: 16 }, `${r.position}`, { size: 13, align: 'center', color: '#ffe9b0' });
          unitIcon(c, { x: 44, y: 3, w: 46, h: 46 }, { unitId: Number(r.unit_id) });
          textLabel(c, { x: 98, y: 6, w: 130, h: 16 }, r.handle_name, { size: 12 });
          textLabel(c, { x: 98, y: 24, w: 130, h: 14 }, arenaRankLabel(r.arena_rank_id, ranks()), { size: 10, color: '#ffb050' });
          textLabel(c, { x: 98, y: 38, w: 130, h: 12 }, `W ${r.win_cnt} / ${r.battle_cnt}`, { size: 8, color: '#cdbb8a' });
          textLabel(c, { x: 228, y: 10, w: 84, h: 14 }, 'Arena Points', { size: 8, align: 'right', color: '#d9c48a' });
          textLabel(c, { x: 228, y: 24, w: 84, h: 18 }, r.ranking_point.toLocaleString(), { size: 14, align: 'right' });
          el('div', { x: 14, y: 54, w: 292, h: 1, background: 'linear-gradient(90deg,transparent,#c9a44a,transparent)' }, c);
          return c;
        }, { pitchY: 57, cellH: 57 });
      }

      render();
      void refresh();
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  };
}
