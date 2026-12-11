// Raid room lobby: the members (host first) with their readiness, the quest, the room code to share, and the action the player can take
// (select a quest, ready up, start, join a running quest, collect). Polls the room every few seconds. Chat and the helper picker are not here yet.
import { music } from '../../audio/catalog.ts';
import type { RaidRoomResp } from '../../api/generated.ts';
import type { RaidService } from '../../game/services/raid.ts';
import type { Store } from '../../game/store.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import { chromeAssets, imageAsset, subHeaderAssets } from '../../ui/chromeAssets.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { img } from '../../ui/img.ts';
import type { Router, Scene } from '../../ui/scene.ts';
import { alertDialog, confirmDialog } from '../../ui/widgets/dialog.ts';
import { unitIcon } from '../../ui/widgets/icon.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { scrollList } from '../../ui/widgets/list.ts';
import { el, STAGE_H } from '../../ui/stage.ts';
import { footerWith } from '../home.ts';
import { loadRaidMasters, RAID_POLL_MS, raidLobby, raidMissions, raidRoomCode } from './viewModel.ts';
import { raidRoom, raidRun } from './run.ts';

export function raidLobbyScene(
  store: Store, progression: HeaderProgression, raid: RaidService,
  actions: { enterField(router: Router): Promise<void>; collect(router: Router, runId: string, title: string, roomRef: { worldId: string; roomId: string }): Promise<void> },
): Scene {
  return {
    assets: [...chromeAssets, ...subHeaderAssets, imageAsset('common/base.jpg')],
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal, onDispose } = ctx;
      const ref = raidRoom.ref;
      if (!ref) { void router.back(); return; }
      const masters = await loadRaidMasters();
      signal.throwIfAborted();
      img(root, 'common/base.jpg', { x: 0, y: 0, w: 320, h: STAGE_H });
      const body = el('div', { x: 0, y: 0, w: 320, h: STAGE_H }, root);
      subHeader(root, 'Raid Room', () => void leave());
      const userId = () => store.get('user').user_id ?? '';
      const fail = (e: unknown) => alertDialog(root, e instanceof Error ? e.message : String(e), { signal });
      let reply: RaidRoomResp | undefined;
      let busy = false;
      const missionName = (id: string) => masters.missions.find(m => String(m.id) === id)?.name ?? `Quest ${id}`;

      const button = (x: number, y: number, w: number, h: number, label: string, on: () => void | Promise<unknown>, tone = 'linear-gradient(#35c,#127)') => {
        const b = el('div', { x, y, w, h }, body);
        Object.assign(b.style, { background: tone, border: '1px solid #f0c070', borderRadius: '4px', boxSizing: 'border-box', cursor: 'pointer' });
        b.setAttribute('role', 'button'); b.setAttribute('aria-label', label);
        textLabel(b, { x: 0, y: (h - 14) / 2, w, h: 14 }, label, { size: 11, align: 'center' }).el.style.pointerEvents = 'none';
        b.onclick = () => { if (busy) return; busy = true; void Promise.resolve(on()).catch(fail).finally(() => { busy = false; }); };
        return b;
      };
      async function leave(): Promise<void> {
        const lobby = reply && raidLobby(reply, userId());
        if (lobby?.kind === 'room') {
          if (!await confirmDialog(root, lobby.isHost ? 'Dissolve this room?' : 'Leave this room?', { signal })) return;
          await (lobby.isHost ? raid.dissolveRoom(ref!) : raid.leaveRoom(ref!)).catch(fail);
        }
        raidRoom.ref = undefined;
        await router.back();
      }
      async function poll(): Promise<void> {
        reply = await raid.pollRoom(ref!);
        render();
      }
      async function sortie(lobby: Extract<ReturnType<typeof raidLobby>, { kind: 'room' }>): Promise<void> {
        const field = await raid.start({ ...ref!, masterId: lobby.room.master_user_id });
        const runId = String(field.members.find(m => m.user_id === userId())?.current_room_mission_id ?? '');
        if (!runId) throw new Error('The raid did not start.');
        raidRun.set({ ref: { ...ref!, runId }, missionId: lobby.room.mission_id, masterId: lobby.room.master_user_id, quick: false, title: missionName(lobby.room.mission_id) });
        await actions.enterField(router);
      }
      async function pickMission(): Promise<void> {
        const info = await raid.info();
        const list = raidMissions(info, masters.missions);
        const shade = el('div', { x: 0, y: 0, w: 320, h: STAGE_H, zIndex: '60', background: 'rgba(0,0,0,0.88)' }, root);
        textLabel(shade, { x: 10, y: 14, w: 300, h: 16 }, 'Choose a quest', { size: 13, align: 'center', color: '#ffe080' });
        const box = el('div', { x: 6, y: 40, w: 308, h: STAGE_H - 40 - 60 }, shade);
        Object.assign(box.style, { overflowY: 'auto' });
        list.forEach((m, i) => {
          const r = el('div', { x: 0, y: i * 40, w: 300, h: 36 }, box);
          r.setAttribute('role', 'button'); r.setAttribute('aria-label', m.master?.name ?? `Quest ${m.id}`);
          Object.assign(r.style, { background: 'rgba(30,60,120,0.9)', border: '1px solid #c9a44a', borderRadius: '3px', boxSizing: 'border-box', cursor: 'pointer' });
          textLabel(r, { x: 8, y: 9, w: 280, h: 14 }, m.master?.name ?? `Quest ${m.id}`, { size: 12 }).el.style.pointerEvents = 'none';
          r.onclick = () => { shade.remove(); void raid.selectMission({ ...ref!, missionId: m.id, masterId: userId() }).then(poll).catch(fail); };
        });
        const close = el('div', { x: 110, y: STAGE_H - 48, w: 100, h: 30 }, shade);
        Object.assign(close.style, { background: 'linear-gradient(#555,#222)', border: '1px solid #c9a44a', borderRadius: '4px', cursor: 'pointer', color: '#fff', textAlign: 'center', lineHeight: '28px', fontSize: '12px', boxSizing: 'border-box' });
        close.textContent = 'Close'; close.setAttribute('role', 'button'); close.setAttribute('aria-label', 'Close quest list');
        close.onclick = () => shade.remove();
      }

      function render(): void {
        body.replaceChildren();
        el('div', { x: 0, y: 156, w: 320, h: STAGE_H - 156 - 78, background: 'rgba(0,0,0,0.6)' }, body);
        if (!reply) return void textLabel(body, { x: 10, y: 260, w: 300, h: 16 }, 'Loading…', { size: 12, align: 'center' });
        const lobby = raidLobby(reply, userId());
        if (lobby.kind === 'gone' || lobby.kind === 'kicked') {
          textLabel(body, { x: 20, y: 240, w: 280, h: 30 }, lobby.kind === 'kicked' ? 'You were removed from the room.' : 'The room is gone.', { size: 13, align: 'center' });
          return void button(80, 290, 160, 32, 'Back', async () => { if (lobby.kind === 'kicked') await raid.leaveRoom(ref!).catch(() => undefined); raidRoom.ref = undefined; await router.back(); });
        }
        const room = lobby.room;
        const code = raidRoomCode(room);
        textLabel(body, { x: 10, y: 160, w: 300, h: 16 }, room.mission_id && room.mission_id !== '0' ? missionName(room.mission_id) : 'No quest chosen yet', { size: 13, align: 'center', color: '#ffe9b0' });
        textLabel(body, { x: 10, y: 178, w: 300, h: 12 }, code ? `Room code ${code}${room.password_flg === 1 ? ' · needs the password' : ''}` : 'Solo room', { size: 9, align: 'center', color: '#9fe6ff' });
        scrollList(body, { x: 0, y: 196, w: 320, h: 150 }, [...lobby.members], (m, _i, box) => {
          const c = el('div', { x: box.x, y: box.y, w: 320, h: 44 });
          unitIcon(c, { x: 8, y: 2, w: 40, h: 40 }, { unitId: Number(m.leader_unit_id) });
          textLabel(c, { x: 56, y: 6, w: 150, h: 14 }, `${m.user_name}${m.user_id === room.master_user_id ? ' (host)' : ''}`, { size: 11 });
          textLabel(c, { x: 56, y: 24, w: 150, h: 12 }, `Lv ${m.user_lv} · RC ${m.rc}`, { size: 9, color: '#cdbb8a' });
          const state = m.mission_status >= 2 ? 'Done' : m.mission_status === 1 ? 'On sortie' : m.ready === 1 ? 'Ready' : m.user_id === room.master_user_id ? '' : 'Waiting';
          textLabel(c, { x: 216, y: 14, w: 90, h: 14 }, state, { size: 10, align: 'right', color: state === 'Ready' ? '#9f9' : '#ccc' });
          if (lobby.isHost && m.user_id !== room.master_user_id && room.kick_flg === 1) {
            const k = el('div', { x: 150, y: 10, w: 44, h: 22 }, c);
            Object.assign(k.style, { background: 'linear-gradient(#555,#222)', border: '1px solid #c9a44a', borderRadius: '3px', boxSizing: 'border-box', cursor: 'pointer' });
            k.setAttribute('role', 'button'); k.setAttribute('aria-label', `Kick ${m.user_name}`);
            textLabel(k, { x: 0, y: 4, w: 44, h: 12 }, 'Kick', { size: 9, align: 'center' }).el.style.pointerEvents = 'none';
            k.onclick = () => void raid.kick({ ref: ref!, targetId: m.user_id }).then(poll).catch(fail);
          }
          el('div', { x: 12, y: 42, w: 296, h: 1, background: 'rgba(201,164,74,0.4)' }, c);
          return c;
        }, { pitchY: 45, cellH: 45 });
        const y = 360;
        switch (lobby.action) {
          case 'select-mission': button(60, y, 200, 36, 'Choose a quest', pickMission); break;
          case 'start': {
            button(10, y, 120, 36, 'Change quest', pickMission);
            button(140, y, 170, 36, 'Start the raid', () => sortie(lobby), 'linear-gradient(#d33,#811)');
            break;
          }
          case 'ready': button(60, y, 200, 36, 'Ready', async () => { await raid.setReady({ ref: ref!, ready: 1 }); await poll(); }, 'linear-gradient(#d33,#811)'); break;
          case 'unready': button(60, y, 200, 36, 'Cancel ready', async () => { await raid.setReady({ ref: ref!, ready: 0 }); await poll(); }, 'linear-gradient(#555,#222)'); break;
          case 'sortie': button(60, y, 200, 36, 'Go to the field', () => sortie(lobby), 'linear-gradient(#d33,#811)'); break;
          case 'join-midway': button(60, y, 200, 36, 'Join the raid', async () => { await raid.setReady({ ref: ref!, ready: 2 }); await sortie(lobby); }, 'linear-gradient(#d33,#811)'); break;
          case 'results': button(60, y, 200, 36, 'Collect rewards', () => actions.collect(router, lobby.run.runId, missionName(room.mission_id), ref!), 'linear-gradient(#d33,#811)'); break;
          case 'refill': textLabel(body, { x: 20, y, w: 280, h: 30 }, 'No raid orbs left. Wait for one to recover.', { size: 11, align: 'center', color: '#f88' }); break;
          default: textLabel(body, { x: 20, y, w: 280, h: 30 }, 'The raid is under way. You can join if the window is still open.', { size: 11, align: 'center' });
        }
        // The host starts for everyone: guests who readied then go to the field themselves (their action becomes "Go to the field").
      }

      render();
      void poll().catch(fail);
      const timer = window.setInterval(() => { if (!busy) void poll().catch(() => undefined); }, RAID_POLL_MS);
      onDispose(() => clearInterval(timer));
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  };
}
