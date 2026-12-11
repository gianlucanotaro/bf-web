// Raid hub: terms, then the permitted quests, each with "Solo quick start" (a private room started right away). Room browsing, creation,
// lobby and co-op invites are the next step (the service already has them: game/services/raid.ts).
import { music } from '../../audio/catalog.ts';
import type { RaidUserInfoResp } from '../../api/generated.ts';
import type { RaidService } from '../../game/services/raid.ts';
import type { Store } from '../../game/store.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import { chromeAssets, imageAsset, subHeaderAssets } from '../../ui/chromeAssets.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { img } from '../../ui/img.ts';
import type { Router, Scene } from '../../ui/scene.ts';
import { alertDialog, confirmDialog } from '../../ui/widgets/dialog.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { scrollList } from '../../ui/widgets/list.ts';
import { el, STAGE_H } from '../../ui/stage.ts';
import { footerWith } from '../home.ts';
import { raidRun } from './run.ts';
import { loadRaidMasters, parseRaidRoomCode, raidEntry, raidMissions, raidWorlds } from './viewModel.ts';

export function raidScene(store: Store, progression: HeaderProgression, raid: RaidService, enter: (router: Router, missionId: string, title: string) => Promise<void>, resume: (router: Router) => Promise<void>,
  rooms: { open(router: Router, ref: { worldId: string; roomId: string }): Promise<void> } = { open: async () => undefined }): Scene {
  return {
    assets: [...chromeAssets, ...subHeaderAssets, imageAsset('common/base.jpg')],
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal } = ctx;
      img(root, 'common/base.jpg', { x: 0, y: 0, w: 320, h: STAGE_H });
      const body = el('div', { x: 0, y: 0, w: 320, h: STAGE_H }, root);
      subHeader(root, 'Raid', () => void router.pop());
      const fail = (e: unknown) => alertDialog(root, e instanceof Error ? e.message : String(e), { signal });
      const masters = await loadRaidMasters().catch(() => undefined);
      signal.throwIfAborted();
      let info: RaidUserInfoResp | undefined;

      const button = (x: number, y: number, w: number, h: number, label: string, on: () => void | Promise<unknown>, tone = 'linear-gradient(#35c,#127)') => {
        const b = el('div', { x, y, w, h }, body);
        Object.assign(b.style, { background: tone, border: '1px solid #f0c070', borderRadius: '4px', boxSizing: 'border-box', cursor: 'pointer' });
        b.setAttribute('role', 'button'); b.setAttribute('aria-label', label);
        textLabel(b, { x: 0, y: (h - 14) / 2, w, h: 14 }, label, { size: 11, align: 'center' }).el.style.pointerEvents = 'none';
        b.onclick = () => void Promise.resolve(on()).catch(fail);
        return b;
      };

      async function load(): Promise<void> {
        info = await raid.info();
        // A run started earlier (another tab, a reload): rebuild its reference from the room the server says we are in.
        const entry = raidEntry(info.user[0]);
        if (entry.kind === 'room' && !raidRun.get()) {
          const room = await raid.pollRoom(entry.ref).catch(() => undefined);
          const row = room?.rooms[0];
          const mine = room?.members.find(m => m.user_id === (store.get('user').user_id ?? ''));
          if (row && mine && mine.current_room_mission_id > 0 && row.mission_start_flg === 1) {
            const name = masters?.missions.find(m => String(m.id) === row.mission_id)?.name ?? `Quest ${row.mission_id}`;
            raidRun.set({ ref: { ...entry.ref, runId: String(mine.current_room_mission_id) }, missionId: row.mission_id, masterId: row.master_user_id, quick: row.quick_start_flg === 1, title: name });
          }
        }
        render();
      }
      function render(): void {
        body.replaceChildren();
        el('div', { x: 0, y: 156, w: 320, h: STAGE_H - 156 - 78, background: 'rgba(0,0,0,0.6)' }, body);
        if (!info || !masters) return void textLabel(body, { x: 10, y: 260, w: 300, h: 16 }, 'Loading…', { size: 12, align: 'center' });
        const entry = raidEntry(info.user[0]);
        if (entry.kind === 'terms') {
          textLabel(body, { x: 20, y: 190, w: 280, h: 60 }, 'Raid Battle is a co-op mode: you explore a map, fight bosses, and share the boss\'s HP with other players. Accept the terms to continue.', { size: 11, wrap: true });
          return void button(80, 280, 160, 34, 'Accept', async () => { await raid.acceptTerms(); await load(); });
        }
        if (entry.kind === 'closed') return void textLabel(body, { x: 20, y: 250, w: 280, h: 30 }, 'Raid Battle is not open right now.', { size: 12, align: 'center' });
        const saved = raidRun.get();
        if (saved) {
          textLabel(body, { x: 20, y: 180, w: 280, h: 30 }, `A raid is in progress: ${saved.title}.`, { size: 12, align: 'center', color: '#ffe9b0' });
          button(80, 230, 160, 34, 'Resume raid', () => resume(router));
          return void button(80, 276, 160, 28, 'Give up this raid', async () => {
            if (!await confirmDialog(root, 'Give up the raid in progress? You get no rewards.', { signal })) return;
            await raid.retire({ ...saved.ref, quick: saved.quick }).catch(() => undefined);
            raidRun.set(undefined); await load();
          }, 'linear-gradient(#d33,#811)');
        }
        if (entry.kind === 'room') {
          textLabel(body, { x: 20, y: 170, w: 280, h: 30 }, 'You are in a raid room.', { size: 12, align: 'center', color: '#ffe9b0' });
          button(80, 214, 160, 34, 'Open the room', () => rooms.open(router, entry.ref));
          return void button(80, 260, 160, 28, 'Leave room', async () => { await raid.leaveRoom(entry.ref); await load(); }, 'linear-gradient(#d33,#811)');
        }
        const missions = raidMissions(info, masters.missions);
        const joinCode = async (code: string, password?: string) => {
          const ref = parseRaidRoomCode(code);
          if (!ref) throw new Error('Enter a room code like 1:123.');
          await raid.joinRoom({ ...ref, ...(password ? { password } : {}) });
          await rooms.open(router, ref);
        };
        button(8, 160, 96, 22, 'Create room', async () => {
          const world = (await raid.worlds()).worlds.find(w => w.open_flg === 1);
          if (!world) throw new Error('No raid world is open right now.');
          const made = await raid.createRoom(world.world_id, { allowKick: true });
          await rooms.open(router, { worldId: world.world_id, roomId: made.rooms[0]!.room_id });
        }, 'linear-gradient(#35c,#127)');
        button(112, 160, 96, 22, 'Find rooms', async () => {
          const world = (await raid.worlds()).worlds.find(w => w.open_flg === 1);
          if (!world) throw new Error('No raid world is open right now.');
          const found = await raid.searchRooms({ world_id: world.world_id });
          if (!found.length) return void await alertDialog(root, 'No open rooms right now. Create one!', { signal });
          const pick = found[0]!;
          if (!await confirmDialog(root, `Join ${pick.master_user_name}'s room${pick.password_flg === 1 ? ' (password protected: use a room code)' : ''}?`, { signal })) return;
          if (pick.password_flg === 1) return void await alertDialog(root, 'This room needs a password. Ask the host for the code and password.', { signal });
          await raid.joinRoom({ worldId: pick.world_id, roomId: pick.room_id });
          await rooms.open(router, { worldId: pick.world_id, roomId: pick.room_id });
        }, 'linear-gradient(#35c,#127)');
        button(216, 160, 96, 22, 'Room code', async () => {
          const code = window.prompt('Room code (world:room)');
          if (code) await joinCode(code, window.prompt('Password (leave empty if none)') || undefined);
        }, 'linear-gradient(#35c,#127)');
        const orbs = info.user[0].aube ?? 0;
        textLabel(body, { x: 10, y: 188, w: 300, h: 12 }, `Raid orbs ${orbs} · RC ${info.user[0].rc} · Solo quick start:`, { size: 10, align: 'center', color: '#ffe9b0' });
        if (!missions.length) return void textLabel(body, { x: 20, y: 250, w: 280, h: 14 }, 'No raid quests are available yet.', { size: 11, align: 'center' });
        scrollList(body, { x: 0, y: 204, w: 320, h: STAGE_H - 78 - 204 }, missions, (m, _i, box) => {
          const c = el('div', { x: box.x, y: box.y, w: 320, h: 62 });
          c.setAttribute('role', 'button'); c.setAttribute('aria-label', m.master?.name ?? `Quest ${m.id}`);
          Object.assign(c.style, { cursor: 'pointer' });
          img(c, '/apk/list_frame0.png', { x: 6, y: 2, w: 308, h: 58 });
          textLabel(c, { x: 16, y: 8, w: 220, h: 14 }, m.master?.name ?? `Quest ${m.id}`, { size: 12, color: '#ffe9b0' });
          textLabel(c, { x: 16, y: 28, w: 280, h: 12 }, (m.master?.description ?? '').split(/<br\s*\/?>/i)[0]!.replace(/<[^>]+>|"/g, '').trim(), { size: 8, color: '#cdbb8a' });
          textLabel(c, { x: 16, y: 42, w: 280, h: 12 }, `Time limit ${Math.round((m.timeLimit ?? 0) / 60)} min`, { size: 8, color: '#9fe6ff' });
          if (m.cleared) textLabel(c, { x: 240, y: 8, w: 66, h: 12 }, 'Cleared', { size: 9, align: 'right', color: '#9fe6ff' });
          c.onclick = () => void (async () => {
            if (!await confirmDialog(root, `Start ${m.master?.name ?? 'this raid'} solo? It uses one raid orb.`, { signal })) return;
            await enter(router, m.id, m.master?.name ?? `Quest ${m.id}`);
          })().catch(fail);
          return c;
        }, { pitchY: 64, cellH: 64 });
      }
      render();
      void load().catch(fail);
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  };
}
