// Guild: Recommended / Search / Detail / Create (guildless) and the Guild Town hall (roster with member actions, Board, Requests, Invite, Ranking,
// Settings, Leave / Disband). Rules live in screens/guild/viewModel.ts, requests in game/services/guild.ts. Art: content/guild (city base, insignia).
import { music } from '../../audio/catalog.ts';
import type { GuildInfo, GuildInfoResp } from '../../api/generated.ts';
import type { GuildService } from '../../game/services/guild.ts';
import type { Store } from '../../game/store.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import { chromeAssets, imageAsset, subHeaderAssets } from '../../ui/chromeAssets.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { img } from '../../ui/img.ts';
import type { Scene } from '../../ui/scene.ts';
import { alertDialog, confirmDialog } from '../../ui/widgets/dialog.ts';
import { unitIcon } from '../../ui/widgets/icon.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { scrollList } from '../../ui/widgets/list.ts';
import { el, STAGE_H } from '../../ui/stage.ts';
import { footerWith } from '../home.ts';
import { guildExchange, guildFoundingState, guildHub, guildInviteCandidates, guildMemberActions, guildPermissions, guildProgress, guildRankLabel, guildRankings, guildRequests, type GuildLevelMaster } from './viewModel.ts';
import { loadTable } from '../../data/tables.ts';

type Mode = 'main' | 'detail' | 'create' | 'board' | 'requests' | 'invite' | 'ranking' | 'settings' | 'exchange';
const crest = (id: number) => `guild/insignia/guild_insignia_${String(Math.max(1, Math.min(99, id))).padStart(2, '0')}.png`;

export function guildScene(store: Store, progression: HeaderProgression, guild: GuildService): Scene {
  return {
    assets: [...chromeAssets, ...subHeaderAssets, imageAsset('guild/guild_city_base.jpg'), imageAsset('/apk/list_frame0.png')],
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal } = ctx;
      const levels = await loadTable<GuildLevelMaster>('F_GUILD_INFO_MST', 'GuildInfoMst').catch(() => [] as GuildLevelMaster[]);
      signal.throwIfAborted();
      img(root, 'guild/guild_city_base.jpg', { x: 0, y: 0, w: 320, h: STAGE_H });
      const body = el('div', { x: 0, y: 0, w: 320, h: STAGE_H }, root);
      const headerHost = el('div', { x: 0, y: 0, w: 320, h: STAGE_H }, root);
      let mode: Mode = 'main';
      let hub: GuildInfoResp | undefined;
      let detail: GuildInfo | undefined;
      let keyword = '';
      let found: readonly GuildInfo[] | undefined;
      const userId = () => store.get('user').user_id ?? '';
      const fail = (e: unknown) => alertDialog(root, e instanceof Error ? e.message : String(e), { signal });

      subHeader(headerHost, 'Guild', () => { if (mode !== 'main') { mode = 'main'; detail = undefined; render(); } else void router.pop(); });
      headerHost.style.pointerEvents = 'none';
      for (const child of headerHost.querySelectorAll<HTMLElement>('*')) child.style.pointerEvents = 'auto';

      const button = (x: number, y: number, w: number, h: number, label: string, on: () => void | Promise<unknown>, tone = 'linear-gradient(#35c,#127)') => {
        const b = el('div', { x, y, w, h }, body);
        Object.assign(b.style, { background: tone, border: '1px solid #f0c070', borderRadius: '4px', boxSizing: 'border-box', cursor: 'pointer' });
        b.setAttribute('role', 'button'); b.setAttribute('aria-label', label);
        textLabel(b, { x: 0, y: (h - 14) / 2, w, h: 14 }, label, { size: 10, align: 'center' }).el.style.pointerEvents = 'none';
        b.onclick = () => void Promise.resolve(on()).catch(fail);
        return b;
      };
      const input = (x: number, y: number, w: number, value: string, placeholder: string, max: number, onInput: (v: string) => void) => {
        const i = document.createElement('input');
        Object.assign(i.style, { position: 'absolute', left: `${x}px`, top: `${y}px`, width: `${w}px`, height: '24px', fontSize: '12px', background: 'rgba(0,0,0,0.75)', color: '#fff', border: '1px solid #c9a44a', borderRadius: '3px', boxSizing: 'border-box', padding: '0 6px' });
        i.value = value; i.placeholder = placeholder; i.maxLength = max;
        i.setAttribute('aria-label', placeholder);
        i.oninput = () => onInput(i.value);
        body.appendChild(i);
        return i;
      };
      const panel = (y = 156) => el('div', { x: 0, y, w: 320, h: STAGE_H - y - 78, background: 'rgba(0,0,0,0.68)' }, body);

      async function load(): Promise<void> {
        hub = await guild.info();
        render();
      }
      function render(): void {
        body.replaceChildren();
        panel();
        if (!hub) return void textLabel(body, { x: 10, y: 260, w: 300, h: 16 }, 'Loading…', { size: 12, align: 'center' });
        const h = guildHub(hub, userId());
        if (mode === 'detail' && detail) return detailView(detail, h.kind === 'town');
        if (mode === 'create') return createView(h.kind === 'discovery' ? h.fee : undefined);
        if (h.kind === 'discovery') return discovery(h);
        if (mode === 'board') return void boardView();
        if (mode === 'requests') return void requestsView(h);
        if (mode === 'invite') return void inviteView();
        if (mode === 'ranking') return void rankingView(h.guild.id);
        if (mode === 'settings') return settingsView(h);
        if (mode === 'exchange') return exchangeView(h);
        town(h);
      }

      // ---------- guildless ----------
      function discovery(h: Extract<ReturnType<typeof guildHub>, { kind: 'discovery' }>): void {
        textLabel(body, { x: 10, y: 160, w: 300, h: 16 }, 'Join a guild or start your own', { size: 12, align: 'center', color: '#ffe9b0' });
        input(10, 182, 190, keyword, 'Guild name or ID', 40, v => { keyword = v; });
        button(206, 182, 50, 24, 'Search', async () => { found = await guild.search(keyword); if (!found.length) await alertDialog(root, 'No guild matches that.', { signal }); render(); });
        button(260, 182, 50, 24, 'Create', () => { mode = 'create'; render(); }, 'linear-gradient(#d33,#811)');
        const rows = found?.length ? found : h.recommended;
        textLabel(body, { x: 10, y: 212, w: 300, h: 12 }, found?.length ? 'Search results' : 'Recommended guilds', { size: 10, color: '#d9c48a' });
        guildList(rows, 228, g => { detail = g; mode = 'detail'; render(); });
      }
      function guildList(rows: readonly GuildInfo[], top: number, tap: (g: GuildInfo) => void): void {
        if (!rows.length) return void textLabel(body, { x: 10, y: top + 30, w: 300, h: 14 }, 'No guilds yet.', { size: 11, align: 'center' });
        scrollList(body, { x: 0, y: top, w: 320, h: STAGE_H - 78 - top }, [...rows], (g, _i, box) => {
          const c = el('div', { x: box.x, y: box.y, w: 320, h: 54 });
          c.setAttribute('role', 'button'); c.setAttribute('aria-label', g.name);
          Object.assign(c.style, { cursor: 'pointer' });
          img(c, crest(g.guild_art_id), { x: 8, y: 4, w: 46, h: 46 });
          textLabel(c, { x: 62, y: 6, w: 170, h: 14 }, g.name, { size: 12 });
          textLabel(c, { x: 62, y: 24, w: 170, h: 12 }, `Lv ${g.level} · ${g.members_count}/${g.max_members ?? '?'} members`, { size: 9, color: '#cdbb8a' });
          textLabel(c, { x: 62, y: 38, w: 170, h: 12 }, g.description, { size: 8, color: '#bbb' });
          textLabel(c, { x: 236, y: 12, w: 76, h: 12 }, 'Prestige', { size: 8, align: 'right', color: '#d9c48a' });
          textLabel(c, { x: 236, y: 24, w: 76, h: 16 }, String(g.prestige_point), { size: 12, align: 'right' });
          el('div', { x: 12, y: 52, w: 296, h: 1, background: 'rgba(201,164,74,0.5)' }, c);
          c.onclick = () => tap(g);
          return c;
        }, { pitchY: 55, cellH: 55 });
      }
      function detailView(g: GuildInfo, member: boolean): void {
        img(body, crest(g.guild_art_id), { x: 124, y: 166, w: 72, h: 72 });
        textLabel(body, { x: 10, y: 244, w: 300, h: 18 }, g.name, { size: 15, align: 'center', color: '#ffe9b0' });
        textLabel(body, { x: 10, y: 266, w: 300, h: 14 }, `Lv ${g.level} · ${g.members_count}/${g.max_members ?? '?'} members · Master ${g.master_name}`, { size: 10, align: 'center' });
        textLabel(body, { x: 20, y: 290, w: 280, h: 70 }, g.description || 'No description.', { size: 11, wrap: true });
        if (!member) button(80, 380, 160, 34, 'Apply to join', async () => {
          await guild.apply(g.id);
          await alertDialog(root, 'Application sent. The guild will review it.', { signal });
          mode = 'main'; detail = undefined; await load();
        }, 'linear-gradient(#d33,#811)');
      }
      function createView(fee: { currency_type: number; required_amount: number } | undefined): void {
        let name = '', description = '', art = 1;
        const state = guildFoundingState(fee as never, store.get('team'));
        textLabel(body, { x: 10, y: 162, w: 300, h: 16 }, 'Found a guild', { size: 14, align: 'center', color: '#ffe9b0' });
        input(20, 186, 280, name, 'Guild name', 40, v => { name = v; });
        input(20, 216, 280, description, 'Description', 150, v => { description = v; });
        textLabel(body, { x: 20, y: 250, w: 280, h: 12 }, 'Crest', { size: 10, color: '#d9c48a' });
        const picks = el('div', { x: 20, y: 266, w: 280, h: 110 }, body);
        Object.assign(picks.style, { overflowY: 'auto' });
        const draw = () => {
          picks.replaceChildren();
          for (let i = 1; i <= 19; i++) {
            const t = el('div', { x: ((i - 1) % 5) * 56, y: Math.floor((i - 1) / 5) * 54, w: 50, h: 50 }, picks);
            t.setAttribute('role', 'button'); t.setAttribute('aria-label', `Crest ${i}`);
            Object.assign(t.style, { border: art === i ? '2px solid #ffd76a' : '1px solid #555', borderRadius: '4px', boxSizing: 'border-box', cursor: 'pointer' });
            img(t, crest(i), { x: 2, y: 2, w: 44, h: 44 });
            t.onclick = () => { art = i; draw(); };
          }
        };
        draw();
        textLabel(body, { x: 20, y: 384, w: 280, h: 12 }, state.kind === 'unavailable' ? 'Founding fee unavailable' : `Founding fee ${state.cost.toLocaleString()} Zel`, { size: 10, align: 'center', color: state.kind === 'zel-shortage' ? '#f88' : '#ffb050' });
        button(80, 404, 160, 32, 'Create guild', async () => {
          if (state.kind === 'zel-shortage') return void await alertDialog(root, `You need ${state.missing.toLocaleString()} more Zel.`, { signal });
          if (state.kind !== 'ready') return void await alertDialog(root, 'The founding fee is not available.', { signal });
          await guild.create({ name, description, emblemId: art });
          mode = 'main'; await load();
        }, 'linear-gradient(#d33,#811)');
      }

      // ---------- member ----------
      function town(h: Extract<ReturnType<typeof guildHub>, { kind: 'town' }>): void {
        const g = h.guild;
        const perms = guildPermissions(h.self, h.members);
        const prog = guildProgress(g, levels);
        img(body, crest(g.guild_art_id), { x: 10, y: 160, w: 52, h: 52 });
        textLabel(body, { x: 70, y: 160, w: 240, h: 18 }, g.name, { size: 14, color: '#ffe9b0' });
        textLabel(body, { x: 70, y: 180, w: 240, h: 12 }, `Lv ${g.level} · ${prog.members}/${prog.capacity ?? '?'} members · Prestige ${g.prestige_point}`, { size: 9, color: '#cdbb8a' });
        textLabel(body, { x: 70, y: 194, w: 240, h: 12 }, g.description, { size: 8, color: '#bbb' });
        if (prog.progress !== undefined) {
          el('div', { x: 70, y: 208, w: 150, h: 5, background: '#1b1b1b', border: '1px solid #777', boxSizing: 'border-box' }, body);
          el('div', { x: 71, y: 209, w: Math.round(148 * prog.progress), h: 3, background: 'linear-gradient(#bbf,#66d)' }, body);
          textLabel(body, { x: 226, y: 204, w: 90, h: 10 }, `${(prog.experienceToNextLevel ?? 0).toLocaleString()} EXP to next`, { size: 7, color: '#cde' });
        }
        const bw = 70;
        button(8, 218, bw, 22, g.board_flag ? 'Board •' : 'Board', () => { mode = 'board'; render(); });
        button(8 + bw + 4, 218, bw, 22, 'Requests', () => { mode = 'requests'; render(); });
        button(8 + (bw + 4) * 2, 218, bw, 22, 'Invite', () => { mode = 'invite'; render(); });
        button(8 + (bw + 4) * 3, 218, bw, 22, 'Ranking', () => { mode = 'ranking'; render(); });
        button(8, 244, 72, 22, 'Exchange', () => { mode = 'exchange'; render(); });
        button(84, 244, 72, 22, 'Research', () => alertDialog(root, 'Guild research is not available on this server yet.', { signal }));
        if (perms.editSettings) button(160, 244, 72, 22, 'Settings', () => { mode = 'settings'; render(); });
        if (perms.leave) button(236, 244, 76, 22, 'Leave', async () => {
          if (!await confirmDialog(root, `Leave ${g.name}?`, { signal })) return;
          await guild.leave(g.id); await load();
        }, 'linear-gradient(#d33,#811)');
        scrollList(body, { x: 0, y: 272, w: 320, h: STAGE_H - 78 - 272 }, [...h.members], (m, _i, box) => {
          const c = el('div', { x: box.x, y: box.y, w: 320, h: 50 });
          unitIcon(c, { x: 8, y: 3, w: 44, h: 44 }, { unitId: m.unit_id || 0 });
          textLabel(c, { x: 58, y: 6, w: 150, h: 14 }, m.handle_name, { size: 11 });
          textLabel(c, { x: 58, y: 22, w: 150, h: 12 }, `${guildRankLabel(m.member_type)} · Lv ${m.team_lv}`, { size: 9, color: '#ffb050' });
          if (h.self) {
            const acts = guildMemberActions(h.self, m, h.members);
            let ax = 312;
            const act = (label: string, run: () => Promise<unknown>) => {
              ax -= 44;
              const b = el('div', { x: ax, y: 12, w: 42, h: 22 }, c);
              Object.assign(b.style, { background: 'linear-gradient(#555,#222)', border: '1px solid #c9a44a', borderRadius: '3px', boxSizing: 'border-box', cursor: 'pointer' });
              b.setAttribute('role', 'button'); b.setAttribute('aria-label', `${label} ${m.handle_name}`);
              textLabel(b, { x: 0, y: 4, w: 42, h: 12 }, label, { size: 8, align: 'center' }).el.style.pointerEvents = 'none';
              b.onclick = () => void run().then(load).catch(fail);
            };
            if (acts.kick) act('Kick', async () => { if (await confirmDialog(root, `Remove ${m.handle_name}?`, { signal })) await guild.kick(g.id, m.user_id); });
            if (acts.demote) act('Demote', () => guild.setRank(g.id, m.user_id, (m.member_type + 1) as 2 | 3 | 4));
            if (acts.promote) act('Promote', () => guild.setRank(g.id, m.user_id, (m.member_type - 1) as 1 | 2 | 3));
          }
          el('div', { x: 12, y: 48, w: 296, h: 1, background: 'rgba(201,164,74,0.4)' }, c);
          return c;
        }, { pitchY: 51, cellH: 51 });
      }
      function settingsView(h: Extract<ReturnType<typeof guildHub>, { kind: 'town' }>): void {
        let description = h.guild.description, art = h.guild.guild_art_id || 1;
        textLabel(body, { x: 10, y: 162, w: 300, h: 16 }, 'Guild settings', { size: 14, align: 'center', color: '#ffe9b0' });
        input(20, 186, 280, description, 'Description', 150, v => { description = v; });
        const picks = el('div', { x: 20, y: 222, w: 280, h: 160 }, body);
        const draw = () => {
          picks.replaceChildren();
          for (let i = 1; i <= 19; i++) {
            const t = el('div', { x: ((i - 1) % 5) * 56, y: Math.floor((i - 1) / 5) * 54, w: 50, h: 50 }, picks);
            Object.assign(t.style, { border: art === i ? '2px solid #ffd76a' : '1px solid #555', borderRadius: '4px', boxSizing: 'border-box', cursor: 'pointer' });
            t.setAttribute('role', 'button'); t.setAttribute('aria-label', `Crest ${i}`);
            img(t, crest(i), { x: 2, y: 2, w: 44, h: 44 });
            t.onclick = () => { art = i; draw(); };
          }
        };
        draw();
        button(20, 392, 130, 30, 'Save', async () => { await guild.saveSettings(h.guild.id, { description, emblemId: art }); mode = 'main'; await load(); });
        button(170, 392, 130, 30, 'Disband', async () => {
          if (!await confirmDialog(root, 'Disband the guild? Members, requests and the board are removed.', { signal })) return;
          await guild.disband(h.guild.id); mode = 'main'; await load();
        }, 'linear-gradient(#d33,#811)');
      }
      function exchangeView(h: Extract<ReturnType<typeof guildHub>, { kind: 'town' }>): void {
        const tokens = h.self?.tokens ?? 0;
        const offers = guildExchange(hub?.exchange_mst ?? [], hub?.exchange_stock ?? [], tokens);
        textLabel(body, { x: 10, y: 162, w: 300, h: 16 }, `Guild Tokens ${tokens.toLocaleString()}`, { size: 13, align: 'center', color: '#ffb050' });
        if (!offers.length) return void textLabel(body, { x: 10, y: 250, w: 300, h: 14 }, 'Nothing is on offer right now.', { size: 11, align: 'center' });
        scrollList(body, { x: 0, y: 186, w: 320, h: STAGE_H - 78 - 186 }, offers, (o, _i, box) => {
          const c = el('div', { x: box.x, y: box.y, w: 320, h: 62 });
          textLabel(c, { x: 12, y: 6, w: 200, h: 14 }, o.offer.name, { size: 11, color: o.maxQuantity > 0 ? '#fff' : '#888' });
          textLabel(c, { x: 12, y: 22, w: 200, h: 24 }, o.offer.description, { size: 8, wrap: true, color: '#cdbb8a' });
          textLabel(c, { x: 12, y: 48, w: 200, h: 12 }, `${o.offer.price} tokens · ${o.remaining} left`, { size: 9, color: '#ffb050' });
          const can = o.maxQuantity > 0;
          const b = el('div', { x: 232, y: 18, w: 76, h: 26 }, c);
          Object.assign(b.style, { background: can ? 'linear-gradient(#d33,#811)' : 'linear-gradient(#444,#222)', border: '1px solid #c9a44a', borderRadius: '4px', boxSizing: 'border-box', cursor: can ? 'pointer' : 'default' });
          b.setAttribute('role', 'button'); b.setAttribute('aria-label', `Exchange ${o.offer.name}`);
          textLabel(b, { x: 0, y: 6, w: 76, h: 12 }, o.stock.time_left === 0 ? 'Ended' : can ? 'Exchange' : 'Not enough', { size: 9, align: 'center' }).el.style.pointerEvents = 'none';
          if (can) b.onclick = () => void guild.trade({ offerId: o.offer.id, count: 1 }).then(load).catch(fail);
          el('div', { x: 12, y: 60, w: 296, h: 1, background: 'rgba(201,164,74,0.4)' }, c);
          return c;
        }, { pitchY: 63, cellH: 63 });
      }
      async function boardView(): Promise<void> {
        const posts = await guild.board();
        if (mode !== 'board') return;
        let message = '';
        input(10, 162, 232, message, 'Write a post (160 chars)', 160, v => { message = v; });
        button(248, 162, 62, 24, 'Post', async () => { await guild.post(message); await load(); });
        if (!posts.length) return void textLabel(body, { x: 10, y: 240, w: 300, h: 14 }, 'No posts yet.', { size: 11, align: 'center' });
        scrollList(body, { x: 0, y: 194, w: 320, h: STAGE_H - 78 - 194 }, [...posts], (p, _i, box) => {
          const mine = p.user_id === userId();
          const c = el('div', { x: box.x, y: box.y, w: 320, h: 58 });
          unitIcon(c, { x: mine ? 268 : 6, y: 4, w: 44, h: 44 }, { unitId: Number(p.unit_id) > 1 ? Number(p.unit_id) : 0 });
          const tx = mine ? 10 : 56;
          textLabel(c, { x: tx, y: 4, w: 200, h: 12 }, `${p.handle_name} · ${p.created}`, { size: 8, color: '#d9c48a', align: mine ? 'right' : 'left' });
          textLabel(c, { x: tx, y: 18, w: 250, h: 36 }, p.message, { size: 10, wrap: true, align: mine ? 'right' : 'left' });
          return c;
        }, { pitchY: 60, cellH: 60 });
      }
      async function requestsView(h: Extract<ReturnType<typeof guildHub>, { kind: 'town' }>): Promise<void> {
        const rows = guildRequests(await guild.requests());
        if (mode !== 'requests') return;
        const perms = guildPermissions(h.self, h.members);
        const list = [...rows.applications.map(r => ({ r, kind: 'app' as const })), ...rows.sentInvites.map(r => ({ r, kind: 'sent' as const }))];
        if (!list.length) return void textLabel(body, { x: 10, y: 240, w: 300, h: 14 }, 'No open applications or invitations.', { size: 11, align: 'center' });
        scrollList(body, { x: 0, y: 164, w: 320, h: STAGE_H - 78 - 164 }, list, ({ r, kind }, _i, box) => {
          const c = el('div', { x: box.x, y: box.y, w: 320, h: 54 });
          unitIcon(c, { x: 8, y: 4, w: 44, h: 44 }, { unitId: Number(r.unit_id) });
          textLabel(c, { x: 58, y: 6, w: 140, h: 14 }, r.handle_name, { size: 11 });
          textLabel(c, { x: 58, y: 22, w: 140, h: 12 }, `${kind === 'app' ? 'Applied' : 'Invited'} · Lv ${r.team_lv}`, { size: 9, color: '#cdbb8a' });
          const act = (x: number, label: string, accept: boolean) => {
            const b = el('div', { x, y: 14, w: 52, h: 24 }, c);
            Object.assign(b.style, { background: accept ? 'linear-gradient(#d33,#811)' : 'linear-gradient(#555,#222)', border: '1px solid #c9a44a', borderRadius: '3px', boxSizing: 'border-box', cursor: 'pointer' });
            b.setAttribute('role', 'button'); b.setAttribute('aria-label', `${label} ${r.handle_name}`);
            textLabel(b, { x: 0, y: 5, w: 52, h: 12 }, label, { size: 9, align: 'center' }).el.style.pointerEvents = 'none';
            b.onclick = () => void guild.decideRequests([{ requestId: r.invite_id, accept }]).then(load).catch(fail);
          };
          if (perms.recruit) {
            if (kind === 'app') { act(204, 'Accept', true); act(258, 'Decline', false); } else act(258, 'Cancel', false);
          }
          el('div', { x: 12, y: 52, w: 296, h: 1, background: 'rgba(201,164,74,0.4)' }, c);
          return c;
        }, { pitchY: 55, cellH: 55 });
      }
      async function inviteView(): Promise<void> {
        const cand = guildInviteCandidates(await guild.inviteCandidates());
        if (mode !== 'invite' || !hub) return;
        const gid = guildHub(hub, userId());
        if (gid.kind !== 'town') return;
        if (!cand.length) return void textLabel(body, { x: 10, y: 240, w: 300, h: 14 }, 'No one to invite right now.', { size: 11, align: 'center' });
        scrollList(body, { x: 0, y: 164, w: 320, h: STAGE_H - 78 - 164 }, cand, ({ profile }, _i, box) => {
          const c = el('div', { x: box.x, y: box.y, w: 320, h: 54 });
          unitIcon(c, { x: 8, y: 4, w: 44, h: 44 }, { unitId: Number(profile.unit_id) });
          textLabel(c, { x: 58, y: 6, w: 150, h: 14 }, profile.handle_name, { size: 11 });
          textLabel(c, { x: 58, y: 22, w: 150, h: 12 }, `Lv ${profile.team_lv}`, { size: 9, color: '#cdbb8a' });
          const b = el('div', { x: 250, y: 14, w: 58, h: 24 }, c);
          Object.assign(b.style, { background: 'linear-gradient(#d33,#811)', border: '1px solid #c9a44a', borderRadius: '3px', boxSizing: 'border-box', cursor: 'pointer' });
          b.setAttribute('role', 'button'); b.setAttribute('aria-label', `Invite ${profile.handle_name}`);
          textLabel(b, { x: 0, y: 5, w: 58, h: 12 }, 'Invite', { size: 9, align: 'center' }).el.style.pointerEvents = 'none';
          b.onclick = () => void guild.invite(gid.guild.id, profile.user_id).then(() => alertDialog(root, 'Invitation sent.', { signal })).catch(fail);
          el('div', { x: 12, y: 52, w: 296, h: 1, background: 'rgba(201,164,74,0.4)' }, c);
          return c;
        }, { pitchY: 55, cellH: 55 });
      }
      async function rankingView(ownId: number): Promise<void> {
        const reply = await guild.ranking({ rankingType: 1, seasonId: 1 });
        if (mode !== 'ranking') return;
        const r = guildRankings(reply.ranking);
        textLabel(body, { x: 10, y: 160, w: 220, h: 14 }, r.own ? `Your guild: #${r.own.ranking}` : 'Guild ranking', { size: 11, align: 'center', color: '#ffe9b0' });
        button(236, 162, 76, 20, 'Past seasons', () => alertDialog(root, 'Past rankings are not available on this server yet.', { signal }));
        scrollList(body, { x: 0, y: 188, w: 320, h: STAGE_H - 78 - 188 }, [...r.leaderboard], (row, _i, box) => {
          const c = el('div', { x: box.x, y: box.y, w: 320, h: 50 });
          textLabel(c, { x: 4, y: 16, w: 34, h: 16 }, String(row.ranking), { size: 13, align: 'center', color: '#ffe9b0' });
          img(c, crest(row.guild_art_id), { x: 42, y: 3, w: 44, h: 44 });
          textLabel(c, { x: 94, y: 8, w: 140, h: 14 }, row.name, { size: 11, color: row.guild_id === ownId ? '#ffd76a' : '#fff' });
          textLabel(c, { x: 94, y: 26, w: 140, h: 12 }, `Lv ${row.guild_level}`, { size: 9, color: '#cdbb8a' });
          textLabel(c, { x: 236, y: 12, w: 76, h: 12 }, 'Prestige', { size: 8, align: 'right', color: '#d9c48a' });
          textLabel(c, { x: 236, y: 24, w: 76, h: 16 }, String(row.prestige_points), { size: 12, align: 'right' });
          el('div', { x: 12, y: 48, w: 296, h: 1, background: 'rgba(201,164,74,0.4)' }, c);
          return c;
        }, { pitchY: 51, cellH: 51 });
      }

      render();
      void load().catch(fail);
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  };
}
