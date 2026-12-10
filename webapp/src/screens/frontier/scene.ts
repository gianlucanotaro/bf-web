// Frontier hub: Frontier Gate (the gates and your best floor / score) and the Frontier Hunter Survey Office (the week's survey, Randall's
// line, Hunter Rank and orbs, the weekly ranking). Starting a gate run or a scored Hunter run is not built yet (work/re/FRONTIER_SPEC.md).
import { enterHunter } from './hunter.ts';
import { loadMissions } from '../../game/services/quest.ts';
import { alertDialog } from '../../ui/widgets/dialog.ts';
import type { Router } from '../../ui/scene.ts';
import { music } from '../../audio/catalog.ts';
import { loadTable } from '../../data/tables.ts';
import type { ChallengeMisMst, ChallengeMst, ChallengeRankingEntry, ChallengeUserInfo, ChallengeUserTeam, FrontierGateInfo } from '../../api/generated.ts';
import type { FrontierService } from '../../game/services/frontier.ts';
import type { Store } from '../../game/store.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import { chromeAssets, imageAsset, subHeaderAssets } from '../../ui/chromeAssets.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { img } from '../../ui/img.ts';
import type { Scene } from '../../ui/scene.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { scrollList } from '../../ui/widgets/list.ts';
import { el, STAGE_H } from '../../ui/stage.ts';
import { footerWith } from '../home.ts';
import { currentEvent, floorText, receiptLine, gateOpen, orderedGates, phaseText, type GateMst } from './viewModel.ts';

type Tab = 'gate' | 'hunter';
const view: { tab: Tab } = { tab: 'gate' };

export function frontierScene(store: Store, progression: HeaderProgression, frontier: FrontierService, events: () => readonly { id?: number; frohun_id?: number }[], startGate?: (router: Router, host: HTMLElement, gate: { id: number; name: string; dungeonId?: number; supportIds?: readonly number[] }) => Promise<void>, hunterData?: () => { missions: readonly ChallengeMisMst[]; events: readonly ChallengeMst[] }): Scene {
  return {
    assets: [...chromeAssets, ...subHeaderAssets, imageAsset('common/base.jpg'), imageAsset('/apk/list_frame0.png')],
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal } = ctx;
      const names = new Map((await loadTable<GateMst>('F_FROGATE_MST', 'FrontierGateMst').catch(() => [])).map(g => [Number(g.id), g]));
      signal.throwIfAborted();
      img(root, 'common/base.jpg', { x: 0, y: 0, w: 320, h: 568 });
      const body = el('div', { x: 0, y: 0, w: 320, h: 568 }, root);
      subHeader(root, 'Frontier', () => void router.pop());
      let gates: readonly FrontierGateInfo[] | undefined;
      let hunter: { info: ChallengeUserInfo; team: ChallengeUserTeam; ranking: readonly ChallengeRankingEntry[] } | undefined;
      const event = currentEvent(events());
      const quests = await (async () => {
        const data = hunterData?.();
        const dungeon = data?.events.find(e => e.id === event)?.dungeon_id;
        if (!data || !dungeon) return [];
        const missions = (await loadMissions().catch(() => [])).filter(m => m.dungeon_id === dungeon);
        return data.missions.flatMap(s => { const m = missions.find(x => x.id === s.mission_id); return m ? [{ scoring: s, name: m.name_key, order: m.disp_order }] : []; }).sort((a, b) => a.order - b.order);
      })();
      signal.throwIfAborted();

      async function load(): Promise<void> {
        const [g, h] = await Promise.allSettled([frontier.gates(), event ? frontier.hunter(event) : Promise.reject(new Error('no event'))]);
        if (g.status === 'fulfilled') gates = g.value.gates;
        if (h.status === 'fulfilled') {
          const ranking = await frontier.ranking(event).then(r => r.ranking).catch(() => []);
          hunter = { info: h.value.challenge_user, team: h.value.user_team, ranking };
        }
        render();
      }
      function chip(x: number, w: number, t: Tab, label: string) {
        const b = el('div', { x, y: 158, w, h: 24 }, body);
        Object.assign(b.style, { background: view.tab === t ? 'rgba(60,110,200,0.9)' : 'rgba(20,16,8,0.85)', border: '1px solid #c9a44a', borderRadius: '3px', boxSizing: 'border-box', cursor: 'pointer' });
        b.setAttribute('role', 'button');
        b.setAttribute('aria-label', label);
        textLabel(b, { x: 0, y: 5, w, h: 14 }, label, { size: 10, align: 'center' }).el.style.pointerEvents = 'none';
        b.onclick = () => { view.tab = t; render(); };
      }
      function render(): void {
        body.replaceChildren();
        chip(14, 140, 'gate', 'Frontier Gate'); chip(166, 140, 'hunter', 'Frontier Hunter');
        const top = 192, h = STAGE_H - 57 - top;
        if (view.tab === 'gate') {
          if (!gates) { textLabel(body, { x: 20, y: 240, w: 280, h: 20 }, 'Loading…', { size: 12, align: 'center' }); return; }
          scrollList(body, { x: 0, y: top, w: 320, h }, orderedGates(gates as never), (g, _i, box) => {
            const mst = names.get(g.frogate_id);
            const open = gateOpen(g);
            const c = el('div', { x: box.x, y: box.y, w: 320, h: 80 });
            img(c, '/apk/list_frame0.png', { x: 0, y: 0, w: 320, h: 75 });
            textLabel(c, { x: 16, y: 8, w: 210, h: 16 }, mst?.name ?? `Gate ${g.frogate_id}`, { size: 12, color: open ? '#fff' : '#9a8a6a' });
            textLabel(c, { x: 16, y: 28, w: 230, h: 28 }, (mst?.description ?? '').replace(/<[^>]+>/g, ' '), { size: 8, wrap: true });
            textLabel(c, { x: 214, y: 8, w: 92, h: 14 }, floorText(g), { size: 10, align: 'right', color: '#ffe080' });
            textLabel(c, { x: 214, y: 24, w: 92, h: 14 }, g.score ? `Best ${g.score}` : '', { size: 9, align: 'right' });
            textLabel(c, { x: 214, y: 56, w: 92, h: 12 }, open ? '' : 'Closed', { size: 9, align: 'right', color: '#c08080' });
            if (open && startGate) {
              c.setAttribute('role', 'button'); c.setAttribute('aria-label', mst?.name ?? `Gate ${g.frogate_id}`); c.style.cursor = 'pointer';
              c.onclick = () => void startGate(router, root, { id: g.frogate_id, name: mst?.name ?? `Gate ${g.frogate_id}`, dungeonId: mst?.dungeon_id, supportIds: g.support_id_list }).catch(e => alertDialog(root, e instanceof Error ? e.message : String(e)));
            }
            return c;
          }, { pitchY: 82, cellH: 82 });
        } else {
          if (!hunter) { textLabel(body, { x: 20, y: 240, w: 280, h: 40 }, event ? 'Loading…' : 'The Survey Office is closed.', { size: 12, align: 'center' }); return; }
          const { info, team } = hunter;
          textLabel(body, { x: 14, y: top, w: 292, h: 16 }, phaseText(info.frohun_stat), { size: 13, align: 'center', color: '#ffe080' });
          textLabel(body, { x: 14, y: top + 20, w: 292, h: 14 }, info.frohun_term, { size: 10, align: 'center' });
          textLabel(body, { x: 14, y: top + 40, w: 292, h: 14 }, `Hunter Rank ${team.hr_id} · Orbs ${team.aube}`, { size: 11, align: 'center' });
          textLabel(body, { x: 20, y: top + 62, w: 280, h: info.frohun_stat === 3 ? 34 : 56 }, info.comment, { size: 10, wrap: true });
          const claimable = info.frohun_stat === 3;
          if (claimable) {
            const b = el('div', { x: 14, y: top + 98, w: 292, h: 22 }, body);
            Object.assign(b.style, { background: 'rgba(60,110,200,0.95)', border: '1px solid #c9a44a', borderRadius: '3px', boxSizing: 'border-box', cursor: 'pointer' });
            b.setAttribute('role', 'button'); b.setAttribute('aria-label', 'Claim rewards');
            textLabel(b, { x: 0, y: 4, w: 292, h: 14 }, 'Claim rewards', { size: 11, align: 'center' }).el.style.pointerEvents = 'none';
            b.onclick = () => void frontier.claim(event).then(async reply => {
              const cards = reply.cards ?? [];
              await alertDialog(root, cards.length ? cards.map(receiptLine).join('\n') : 'Nothing to claim.');
              await load();
            }).catch(e => alertDialog(root, e instanceof Error ? e.message : String(e)));
          }
          const open = info.frohun_stat === 1 && team.aube > 0;
          quests.forEach((q, i) => {
            const row = el('div', { x: 14, y: top + 124 + i * 26, w: 292, h: 24 }, body);
            Object.assign(row.style, { background: open ? 'rgba(60,110,200,0.85)' : 'rgba(40,40,40,0.8)', border: '1px solid #c9a44a', borderRadius: '3px', boxSizing: 'border-box', cursor: open ? 'pointer' : 'default' });
            row.setAttribute('role', 'button'); row.setAttribute('aria-label', `Enter ${q.name}`);
            textLabel(row, { x: 8, y: 5, w: 200, h: 14 }, q.name, { size: 10 }).el.style.pointerEvents = 'none';
            textLabel(row, { x: 212, y: 5, w: 72, h: 14 }, open ? 'Entry (1 orb)' : team.aube > 0 ? 'Closed' : 'No orbs', { size: 9, align: 'right', color: '#ffe080' }).el.style.pointerEvents = 'none';
            if (open) row.onclick = () => void enterHunter(router, event, q.scoring, q.name, '').catch(e => alertDialog(root, e instanceof Error ? e.message : String(e)));
          });
          const rankTop = top + 128 + quests.length * 26;
          textLabel(body, { x: 14, y: rankTop, w: 292, h: 14 }, `Weekly ranking${hunter.ranking.length ? '' : ': nobody has scored yet'}`, { size: 10, color: '#ffe080' });
          scrollList(body, { x: 0, y: rankTop + 18, w: 320, h: h - (rankTop + 18 - top) }, [...hunter.ranking], (r, _i, box) => {
            const c = el('div', { x: box.x, y: box.y, w: 320, h: 28 });
            textLabel(c, { x: 14, y: 6, w: 36, h: 14 }, `#${r.rank_order}`, { size: 10 });
            textLabel(c, { x: 54, y: 6, w: 150, h: 14 }, r.handle_name, { size: 10 });
            textLabel(c, { x: 208, y: 6, w: 98, h: 14 }, String(r.point1), { size: 10, align: 'right', color: '#ffe080' });
            return c;
          }, { pitchY: 28, cellH: 28 });
        }
      }
      render();
      void load();
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  };
}
