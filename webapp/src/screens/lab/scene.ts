// Research Lab hub (the Summoning Arts Lab window on Home): the lab is two dungeons of the Vortex land, the Trial Zone (type 2) and
// the Strategy Zone (type 8). Each card opens that dungeon's mission list; a trial mission then asks for its three squads.
import { music } from '../../audio/catalog.ts';
import type { DungeonKeyMst } from '../../api/generated.ts';
import type { Store } from '../../game/store.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import { chromeAssets, imageAsset, subHeaderAssets } from '../../ui/chromeAssets.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { img } from '../../ui/img.ts';
import type { Scene } from '../../ui/scene.ts';
import { alertDialog } from '../../ui/widgets/dialog.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { el } from '../../ui/stage.ts';
import { footerWith } from '../home.ts';
import { openMissions } from '../routes.ts';
import { loadTables, worldNow } from '../worldmap/data.ts';

const LAB_TYPES: Record<number, { title: string; blurb: string }> = {
  2: { title: 'Trial Zone', blurb: 'Fight a powerful boss with three squads. When one squad falls the next steps in. Trials unlock in order and pay once.' },
  8: { title: 'Strategy Zone', blurb: 'Plan a squad of five with reserves for a special battle.' },
};

export function labScene(store: Store, progression: HeaderProgression, keys: () => readonly DungeonKeyMst[]): Scene {
  return {
    assets: [...chromeAssets, ...subHeaderAssets, imageAsset('common/base.jpg'), imageAsset('/apk/list_frame0.png')],
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal, onDispose } = ctx;
      const tables = await loadTables(keys());
      signal.throwIfAborted();
      img(root, 'common/base.jpg', { x: 0, y: 0, w: 320, h: 568 });
      const body = el('div', { x: 0, y: 0, w: 320, h: 568 }, root);
      subHeader(root, 'Summoning Arts Lab', () => void router.pop());
      function render(): void {
        body.replaceChildren();
        const dungeons = worldNow(tables, store).lands.flatMap(l => l.areas.flatMap(a => a.dungeons)).filter(d => d.dungeon_type !== undefined && d.dungeon_type in LAB_TYPES);
        if (!dungeons.length) textLabel(body, { x: 20, y: 240, w: 280, h: 40 }, 'The lab is not open to you yet.', { size: 12, align: 'center', wrap: true });
        dungeons.sort((a, b) => (a.dungeon_type ?? 0) - (b.dungeon_type ?? 0)).forEach((d, i) => {
          const info = LAB_TYPES[d.dungeon_type!]!;
          const c = el('div', { x: 0, y: 170 + i * 110, w: 320, h: 104 }, body);
          c.className = 'btn';
          c.setAttribute('aria-label', `lab ${d.dungeon_id}`);
          img(c, '/apk/list_frame0.png', { x: 0, y: 0, w: 320, h: 104 });
          textLabel(c, { x: 16, y: 10, w: 280, h: 18 }, `${info.title}${d.cleared ? ' ✓' : ''}`, { size: 14 });
          textLabel(c, { x: 16, y: 34, w: 288, h: 54 }, d.visible && d.unlocked ? info.blurb : 'Not open yet.', { size: 10, wrap: true });
          if (!(d.visible && d.unlocked)) c.style.filter = 'grayscale(1) brightness(.7)';
          c.onclick = () => {
            if (!d.unlocked) { void alertDialog(root, 'This part of the lab is not open yet.', { signal }); return; }
            void openMissions(router, d as never);
          };
        });
      }
      render();
      onDispose(store.subscribe('permits', render));
      onDispose(store.subscribe('clearMissions', render));
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  };
}
