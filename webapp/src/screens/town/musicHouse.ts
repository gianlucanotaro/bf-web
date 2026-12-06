// Music House (MyTownSoundRoomScene, layout_mytown_sound_room.csv): the 108 BGM tracks. Owned tracks play (and can be stopped),
// others show their price in Zel (SoundMst.amount) with a Buy button; tracks tied to a quest stay locked until it is cleared.
// Buying is reported with TownUpdate (the server charges the Zel).
import { music } from '../../audio/catalog.ts';
import { contentUrl } from '../../ui/paths.ts';
import type { Store } from '../../game/store.ts';
import type { TownService } from '../../game/services/town.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { img } from '../../ui/img.ts';
import type { Scene } from '../../ui/scene.ts';
import { artButton } from '../../ui/widgets/button.ts';
import { alertDialog, confirmDialog } from '../../ui/widgets/dialog.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { scrollList } from '../../ui/widgets/list.ts';
import { el, STAGE_H } from '../../ui/stage.ts';
import { footerWith } from '../home.ts';
import { soundAssets } from './assets.ts';
import { canBuy, soundEntries, type SoundEntry, type SoundMst } from './sound.ts';

export function musicHouseScene(store: Store, progression: HeaderProgression, sounds: () => readonly SoundMst[], town: TownService): Scene {
  return {
    assets: soundAssets,
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal, onDispose } = ctx;
      const all = sounds();
      img(root, 'common/base.jpg', { x: 0, y: 0, w: 320, h: 568 });
      const body = el('div', { x: 0, y: 0, w: 320, h: 568 }, root);
      subHeader(root, 'Music House');
      let player: HTMLAudioElement | undefined;
      let playing = 0;
      const stop = () => { player?.pause(); player = undefined; playing = 0; };
      onDispose(stop);
      const play = (s: SoundMst) => {
        if (playing === s.id) { stop(); render(); return; }
        stop();
        player = new Audio(contentUrl(`sound/${s.file}`));
        playing = s.id;
        player.onended = () => { playing = 0; render(); };
        void player.play().catch(e => console.warn('sound', e));
        render();
      };
      async function buy(e: SoundEntry): Promise<void> {
        const zel = Number(store.get('team').zel ?? 0);
        if (!canBuy(e, zel)) { await alertDialog(root, e.locked ? 'Clear the required quest first.' : 'Not enough Zel.', { signal }); return; }
        if (!await confirmDialog(root, `Buy "${e.sound.name}" for ${e.sound.amount} Zel?`, { signal })) return;
        try { await town.report({ soundIds: [e.sound.id] }); } catch (err) { console.warn('sound buy', err); await alertDialog(root, 'The purchase could not be completed.', { signal }); }
      }
      function render(): void {
        body.replaceChildren();
        const owned = new Set(store.get('sounds').keys());
        const cleared = new Set([...store.get('clearMissions').keys()]);
        const entries = soundEntries(all, owned, cleared);
        textLabel(body, { x: 14, y: 134, w: 292, h: 14 }, `Owned ${owned.size}/${all.length} · Zel ${store.get('team').zel ?? 0}`, { size: 10, align: 'right' });
        scrollList(body, { x: 0, y: 152, w: 320, h: STAGE_H - 57 - 152 }, entries, (e, _i, box) => {
          const c = el('div', { x: box.x, y: box.y, w: 320, h: 75 });
          img(c, '/apk/list_frame0.png', { x: 0, y: 0, w: 320, h: 75 });
          img(c, `mytown_sound/sound_icon_${(e.sound.id % 4) + 1}.png`, { x: 12, y: 8, w: 32, h: 32 });
          textLabel(c, { x: 54, y: 8, w: 190, h: 16 }, e.sound.name, { size: 12, color: e.locked ? '#9a8a6a' : '#fff' });
          textLabel(c, { x: 54, y: 28, w: 190, h: 36 }, e.sound.description, { size: 9, wrap: true });
          if (e.owned) artButton(c, { x: 252, y: 16, w: 56, h: 40 }, { text: playing === e.sound.id ? 'Stop' : 'Play' }, () => play(e.sound)).el.setAttribute('aria-label', `play ${e.sound.id}`);
          else if (e.locked) textLabel(c, { x: 246, y: 28, w: 66, h: 14 }, 'Locked', { size: 10, align: 'center', color: '#c08080' });
          else artButton(c, { x: 246, y: 16, w: 66, h: 40 }, { text: `${e.sound.amount}z` }, () => buy(e)).el.setAttribute('aria-label', `buy ${e.sound.id}`);
          return c;
        }, { pitchY: 75, cellH: 75 });
      }
      render();
      for (const s of ['sounds', 'team', 'clearMissions'] as const) onDispose(store.subscribe(s, render));
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  };
}
