// Colosseum: class select, the class lobby (Attack / Defence squads with formation and support, ticket stake, Match). The two fights reuse the Arena
// battle scene (main.ts), then colosseumResultScene shows the verdict and CBP. Art: content/colosseum, content/arena_top.
import { music } from '../../audio/catalog.ts';
import type { ColosseumClassInfo, ColosseumUserInfo } from '../../api/generated.ts';
import type { ColosseumService, ColosseumSquad } from '../../game/services/colosseum.ts';
import type { Store } from '../../game/store.ts';
import { loadTable } from '../../data/tables.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import { chromeAssets, imageAsset, subHeaderAssets } from '../../ui/chromeAssets.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { img } from '../../ui/img.ts';
import type { Router, Scene } from '../../ui/scene.ts';
import { alertDialog, confirmDialog } from '../../ui/widgets/dialog.ts';
import { presentName } from '../gifts/viewModel.ts';
import { unitIcon } from '../../ui/widgets/icon.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { scrollList } from '../../ui/widgets/list.ts';
import { el, STAGE_H } from '../../ui/stage.ts';
import { footerWith } from '../home.ts';
import { readDeck, SLOTS } from '../squad/viewModel.ts';
import { colosseumClasses, colosseumDecks, colosseumEntryState, colosseumExchange, colosseumRankings, nextColosseumRewardStage, type ColosseumClassMaster } from './viewModel.ts';

type Named = { id: number; name: string; description?: string };
const view: { classId?: number; mode: 'classes' | 'ranking' | 'rewards'; tab: 'everyone' | 'friends'; season: 'current' | 'all'; stage?: number } = { mode: 'classes', tab: 'everyone', season: 'current' };

export function colosseumScene(
  store: Store, progression: HeaderProgression, colosseum: ColosseumService,
  startMatch: (router: Router, classId: number, tickets: number) => Promise<void>,
  shop: () => { ticketsPerGem: number; capacity: number } = () => ({ ticketsPerGem: 5, capacity: 99 }),
): Scene {
  return {
    assets: [...chromeAssets, ...subHeaderAssets, imageAsset('arena_top/arena_base.jpg'), imageAsset('/apk/list_frame0.png')],
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal } = ctx;
      const [classMst, formations, supports] = await Promise.all([
        loadTable<{ id: number; name: string; max_cost: number; description: string }>('F_COLOSSEUM_CLASS_MST', 'ColosseumClassMst').catch(() => []),
        loadTable<Named & { deck_type: number }>('F_COLOSSEUM_FORMATION_MST', 'ColosseumFormationMst').catch(() => []),
        loadTable<Named>('F_COLOSSEUM_SUPPORT_MST', 'ColosseumSupportMst').catch(() => []),
      ]);
      signal.throwIfAborted();
      img(root, 'arena_top/arena_base.jpg', { x: 0, y: 0, w: 320, h: STAGE_H });
      const body = el('div', { x: 0, y: 0, w: 320, h: STAGE_H }, root);
      const headerHost = el('div', { x: 0, y: 0, w: 320, h: STAGE_H }, root);
      subHeader(headerHost, 'Colosseum', () => { if (view.mode !== 'classes') { view.mode = 'classes'; render(); } else if (view.classId !== undefined) { view.classId = undefined; render(); } else void router.pop(); });
      headerHost.style.pointerEvents = 'none';
      for (const child of headerHost.querySelectorAll<HTMLElement>('*')) child.style.pointerEvents = 'auto';

      let classes: readonly ColosseumClassInfo[] = [];
      let user: ColosseumUserInfo | undefined;
      let tickets = 1;
      const nameOf = (list: readonly Named[], id: number) => list.find(x => x.id === id)?.name ?? `#${id}`;
      const fail = (e: unknown) => alertDialog(root, e instanceof Error ? e.message : String(e), { signal });

      async function load(): Promise<void> {
        const hub = await colosseum.info();
        classes = hub.classes; user = hub.user_info[0];
        render();
      }
      const button = (x: number, y: number, w: number, h: number, label: string, on: () => void | Promise<unknown>, tone = 'linear-gradient(#d33,#811)') => {
        const b = el('div', { x, y, w, h }, body);
        Object.assign(b.style, { background: tone, border: '1px solid #f0c070', borderRadius: '4px', boxSizing: 'border-box', cursor: 'pointer' });
        b.setAttribute('role', 'button'); b.setAttribute('aria-label', label);
        textLabel(b, { x: 0, y: (h - 16) / 2, w, h: 16 }, label, { size: 12, align: 'center' }).el.style.pointerEvents = 'none';
        b.onclick = () => void Promise.resolve(on()).catch(fail);
        return b;
      };

      function render(): void {
        body.replaceChildren();
        const shade = el('div', { x: 0, y: 156, w: 320, h: STAGE_H - 156 - 78, background: 'rgba(0,0,0,0.65)' }, body);
        void shade;
        if (view.mode === 'ranking') return void ranking();
        if (view.mode === 'rewards') return void rewards();
        if (view.classId === undefined) return classSelect();
        lobby(classes.find(c => c.class_id === view.classId));
      }

      function classSelect(): void {
        textLabel(body, { x: 10, y: 162, w: 300, h: 16 }, `Spendable CBP ${user?.cbp ?? 0}  ·  Tickets ${store.get('team').colosseum_ticket ?? 0}`, { size: 11, align: 'center', color: '#ffe9b0' });
        const rows = colosseumClasses(classes, classMst as ColosseumClassMaster[]);
        button(10, 184, 148, 26, 'Ranking', () => { view.mode = 'ranking'; render(); }, 'linear-gradient(#35c,#127)');
        button(162, 184, 148, 26, 'Rewards', () => { view.mode = 'rewards'; render(); }, 'linear-gradient(#35c,#127)');
        scrollList(body, { x: 0, y: 216, w: 320, h: STAGE_H - 78 - 216 }, rows, (r, _i, box) => {
          const c = el('div', { x: box.x, y: box.y, w: 320, h: 70 });
          c.setAttribute('role', 'button'); c.setAttribute('aria-label', r.name);
          Object.assign(c.style, { borderBottom: '1px solid #6a5a2a', cursor: 'pointer' });
          img(c, '/apk/list_frame0.png', { x: 6, y: 2, w: 308, h: 64 });
          textLabel(c, { x: 18, y: 10, w: 200, h: 16 }, r.name, { size: 13, color: '#ffe9b0' });
          textLabel(c, { x: 18, y: 30, w: 200, h: 12 }, r.maxCost === undefined ? '' : `Unit Cost limit ${r.maxCost >= 999 ? 'none' : r.maxCost}`, { size: 9 });
          textLabel(c, { x: 18, y: 44, w: 200, h: 12 }, `Fights ${r.row.battle_cnt} · Wins ${r.row.win_cnt}`, { size: 9, color: '#cde' });
          textLabel(c, { x: 210, y: 12, w: 94, h: 14 }, `${r.row.total_cbp} CBP`, { size: 11, align: 'right', color: '#ffb050' });
          textLabel(c, { x: 210, y: 30, w: 94, h: 12 }, r.row.position ? `Rank #${r.row.position}` : '', { size: 9, align: 'right' });
          c.onclick = () => { view.classId = r.row.class_id; render(); };
          return c;
        }, { pitchY: 72, cellH: 72 });
      }

      async function ranking(): Promise<void> {
        const classId = view.classId ?? classes[0]?.class_id ?? 1;
        const chip = (x: number, w: number, label: string, on: boolean, tap: () => void) => {
          button(x, 182, w, 22, label, tap, on ? 'linear-gradient(#35c,#127)' : 'linear-gradient(#333,#111)');
        };
        chip(10, 74, 'Everyone', view.tab === 'everyone', () => { view.tab = 'everyone'; render(); });
        chip(88, 74, 'Friends', view.tab === 'friends', () => { view.tab = 'friends'; render(); });
        chip(166, 70, 'This season', view.season === 'current', () => { view.season = 'current'; render(); });
        chip(240, 70, 'All time', view.season === 'all', () => { view.season = 'all'; render(); });
        const reply = await colosseum.rankings({ classId, seasonId: view.season === 'all' ? '0' : undefined });
        if (view.mode !== 'ranking') return;
        const r = colosseumRankings(reply, store.get('user').user_id ?? '');
        const rows = view.tab === 'everyone' ? r.everyone : r.friends;
        textLabel(body, { x: 10, y: 208, w: 300, h: 14 }, `${classMst.find(c => c.id === classId)?.name ?? `Class ${classId}`}${r.self ? `  ·  You: #${r.self.position}` : ''}`, { size: 10, align: 'center', color: '#ffe9b0' });
        if (!rows.length) return void textLabel(body, { x: 10, y: 260, w: 300, h: 16 }, 'Nobody has scored yet.', { size: 11, align: 'center' });
        scrollList(body, { x: 0, y: 226, w: 320, h: STAGE_H - 78 - 226 }, [...rows], (row, _i, box) => {
          const c = el('div', { x: box.x, y: box.y, w: 320, h: 52 });
          if (row.position >= 1 && row.position <= 3) img(c, `arena_top/arena_rank_crown_${row.position}.png`, { x: 4, y: 14, w: 32, h: 24 });
          else textLabel(c, { x: 2, y: 18, w: 38, h: 16 }, String(row.position), { size: 13, align: 'center', color: '#ffe9b0' });
          unitIcon(c, { x: 44, y: 3, w: 44, h: 44 }, { unitId: Number(row.unit_id) });
          textLabel(c, { x: 96, y: 8, w: 130, h: 16 }, row.handle_name, { size: 12 });
          textLabel(c, { x: 96, y: 28, w: 130, h: 12 }, `Lv ${row.lv}  ·  W ${row.win_cnt}/${row.battle_cnt}`, { size: 9, color: '#cdbb8a' });
          textLabel(c, { x: 226, y: 10, w: 86, h: 12 }, 'CBP', { size: 8, align: 'right', color: '#d9c48a' });
          textLabel(c, { x: 226, y: 22, w: 86, h: 18 }, row.ranking_point.toLocaleString(), { size: 14, align: 'right' });
          el('div', { x: 14, y: 50, w: 292, h: 1, background: 'linear-gradient(90deg,transparent,#c9a44a,transparent)' }, c);
          return c;
        }, { pitchY: 53, cellH: 53 });
      }

      async function rewards(): Promise<void> {
        const reply = await colosseum.rewards(view.stage);
        if (view.mode !== 'rewards') return;
        const cbp = reply.user_info[0]?.cbp ?? user?.cbp ?? 0;
        const stageId = view.stage ?? reply.stages[0]?.stage_id;
        const stage = reply.stages.find(s => s.stage_id === stageId) ?? reply.stages[0];
        const ex = colosseumExchange(reply.rewards, cbp);
        const [itemRows, unitRows] = await Promise.all([
          loadTable<{ id: number; name: string }>('F_ITEM_MST', 'ItemMst').catch(() => []),
          loadTable<{ id: number; unit_name: string }>('F_UNIT_MST', 'UnitMst').catch(() => []),
        ]);
        const items = new Map(itemRows.map(i => [i.id, i.name]));
        const units = new Map(unitRows.map(u => [u.id, u.unit_name]));
        if (view.mode !== 'rewards') return;
        textLabel(body, { x: 10, y: 160, w: 300, h: 16 }, stage?.stage_name ?? 'CBP Exchange', { size: 13, align: 'center', color: '#ffd76a' });
        textLabel(body, { x: 10, y: 178, w: 300, h: 12 }, `Spendable CBP ${cbp.toLocaleString()}`, { size: 10, align: 'center', color: '#ffb050' });
        const bottom = STAGE_H - 78;
        scrollList(body, { x: 0, y: 196, w: 320, h: bottom - 196 - 34 }, [...reply.rewards], (rw, _i, box) => {
          const c = el('div', { x: box.x, y: box.y, w: 320, h: 48 });
          const taken = rw.receive_status === 2;
          const name = presentName({ present_type: rw.present_type, target_id: rw.target_id, target_cnt: rw.target_cnt }, { item: id => items.get(id), unit: id => units.get(id) });
          textLabel(c, { x: 12, y: 8, w: 190, h: 14 }, name, { size: 11, color: taken ? '#888' : '#fff' });
          textLabel(c, { x: 12, y: 26, w: 190, h: 12 }, `${rw.need_cbp.toLocaleString()} CBP`, { size: 9, color: cbp >= rw.need_cbp ? '#ffb050' : '#c66' });
          if (taken) textLabel(c, { x: 220, y: 16, w: 88, h: 14 }, 'Exchanged', { size: 10, align: 'right', color: '#888' });
          else {
            const b = el('div', { x: 232, y: 10, w: 76, h: 28 }, c);
            const can = cbp >= rw.need_cbp;
            Object.assign(b.style, { background: can ? 'linear-gradient(#d33,#811)' : 'linear-gradient(#444,#222)', border: '1px solid #f0c070', borderRadius: '4px', boxSizing: 'border-box', cursor: can ? 'pointer' : 'default' });
            b.setAttribute('role', 'button'); b.setAttribute('aria-label', `Exchange ${name}`);
            textLabel(b, { x: 0, y: 6, w: 76, h: 14 }, 'Exchange', { size: 10, align: 'center' }).el.style.pointerEvents = 'none';
            if (can) b.onclick = () => void colosseum.exchangeRewards([rw]).then(() => load()).catch(fail);
          }
          el('div', { x: 12, y: 46, w: 296, h: 1, background: 'rgba(201,164,74,0.5)' }, c);
          return c;
        }, { pitchY: 49, cellH: 49 });
        button(10, bottom - 30, 148, 26, 'Exchange all', async () => {
          if (!ex.canExchangeAll) return void await alertDialog(root, 'Not enough CBP for every reward on this stage.', { signal });
          await colosseum.exchangeRewards(ex.available); await load();
        }, ex.canExchangeAll ? 'linear-gradient(#d33,#811)' : 'linear-gradient(#444,#222)');
        const next = nextColosseumRewardStage(reply.stages, stageId ?? 0);
        button(162, bottom - 30, 148, 26, next ? `Next: ${next.stage_name}` : 'Last stage', async () => {
          if (!next) return;
          if (!await confirmDialog(root, 'Move to the next stage? Unclaimed rewards on this stage are forfeited.', { signal })) return;
          view.stage = next.stage_id; render();
        }, next ? 'linear-gradient(#35c,#127)' : 'linear-gradient(#444,#222)');
      }

      /** The unit ids of one of your ten saved decks, as a Colosseum squad. */
      const squadFromDeck = (deckNum: number, formationId: number, supportId: number): ColosseumSquad => {
        const deck = readDeck([...store.get('decks').values()], deckNum);
        return {
          formationId, supportId,
          members: deck.slots.flatMap((id, slot) => (id ? [{ unitId: id, slot, leader: slot === deck.leader }] : [])),
        };
      };

      function lobby(row?: ColosseumClassInfo): void {
        if (!row) return void (view.classId = undefined, render());
        const decks = colosseumDecks(row);
        const mst = classMst.find(c => c.id === row.class_id);
        textLabel(body, { x: 10, y: 162, w: 300, h: 16 }, mst?.name ?? `Class ${row.class_id}`, { size: 13, align: 'center', color: '#ffe9b0' });
        const sides = [['Attack', decks.attack, 1], ['Defence', decks.defence, 2]] as const;
        sides.forEach(([label, squad, type], i) => {
          const y = 186 + i * 96;
          img(body, '/apk/list_frame0.png', { x: 6, y, w: 308, h: 90 });
          textLabel(body, { x: 14, y: y + 6, w: 80, h: 14 }, label, { size: 12, color: '#ffd76a' });
          squad.members.filter(m => m.slot < SLOTS).forEach((m, k) => {
            const unit = store.get('units').get(m.unitId);
            if (unit) unitIcon(body, { x: 14 + k * 58, y: y + 24, w: 52, h: 52 }, { unitId: unit.unit_id });
          });
          if (!squad.members.length) textLabel(body, { x: 14, y: y + 40, w: 292, h: 14 }, 'No squad set', { size: 10, color: '#aaa' });
          textLabel(body, { x: 120, y: y + 6, w: 190, h: 12 }, `${nameOf(formations.filter(f => f.deck_type === type), squad.formationId)} / ${nameOf(supports, squad.supportId)}`, { size: 8, align: 'right', color: '#cde' });
        });
        // Set both squads from your saved decks: Attack from the active squad, Defence from the Arena squad.
        button(10, 384, 148, 30, 'Use my squads', async () => {
          const team = store.get('team');
          const attack = squadFromDeck(team.active_deck ?? 0, decks.attack.formationId, decks.attack.supportId);
          const defence = squadFromDeck(team.arena_deck_num ?? team.active_deck ?? 0, decks.defence.formationId, decks.defence.supportId);
          await colosseum.saveDecks({ classId: row.class_id, attack, defence });
          await load();
        }, 'linear-gradient(#35c,#127)');
        button(162, 384, 148, 30, 'Formations…', () => formationPicker(row, decks.attack, decks.defence), 'linear-gradient(#35c,#127)');
        const team = store.get('team');
        textLabel(body, { x: 10, y: 424, w: 150, h: 14 }, `Tickets ${team.colosseum_ticket ?? 0}  ·  Stake`, { size: 10 });
        button(160, 420, 28, 24, '-', () => { tickets = Math.max(1, tickets - 1); render(); }, 'linear-gradient(#555,#222)');
        textLabel(body, { x: 190, y: 424, w: 30, h: 14 }, String(tickets), { size: 12, align: 'center' });
        button(222, 420, 28, 24, '+', () => { tickets = Math.min(99, tickets + 1); render(); }, 'linear-gradient(#555,#222)');
        const pack = shop().ticketsPerGem;
        button(10, 498, 148, 24, `Buy ${pack} tickets`, async () => {
          const { ticketsPerGem, capacity } = shop();
          if (!await confirmDialog(root, `Buy ${ticketsPerGem} Colosseum tickets for 1 gem?`, { signal })) return;
          await colosseum.buyTickets({ tickets: ticketsPerGem, ticketsPerGem, capacity });
          await load();
        }, 'linear-gradient(#555,#222)');
        button(60, 452, 200, 40, 'Match', async () => {
          if (!decks.attack.members.length || !decks.defence.members.length) return void await alertDialog(root, 'Set both squads first.', { signal });
          const entry = colosseumEntryState(team, tickets);
          if (entry.kind === 'ticket-shortage') return void await alertDialog(root, `You need ${entry.missing} more ticket${entry.missing > 1 ? 's' : ''}.`, { signal });
          if (entry.kind !== 'fight') return void await alertDialog(root, 'Tickets are not available.', { signal });
          await startMatch(router, row.class_id, tickets);
        });
      }

      /** Choose the Attack and Defence formation and support (cycling through the masters). */
      async function formationPicker(row: ColosseumClassInfo, attack: ColosseumSquad, defence: ColosseumSquad): Promise<void> {
        const next = (list: readonly Named[], cur: number) => list[(Math.max(0, list.findIndex(x => x.id === cur)) + 1) % Math.max(1, list.length)]?.id ?? cur;
        const af = formations.filter(f => f.deck_type === 1), df = formations.filter(f => f.deck_type === 2);
        const a = { ...attack, formationId: next(af, attack.formationId) };
        const d = { ...defence, formationId: next(df, defence.formationId), supportId: next(supports, defence.supportId) };
        await colosseum.saveDecks({ classId: row.class_id, attack: a, defence: d });
        await load();
      }

      render();
      void load().catch(fail);
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  };
}
