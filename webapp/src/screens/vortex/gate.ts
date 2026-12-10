// Vortex Gate (SpDungeonSelectScene, layout_dungeon_select_sp.csv): the purple Vortex background and one banner card per dungeon the
// server currently offers (weekday farms, parades, special and event dungeons); the card picture is the dungeon's `room_asset`.
// A closed parade shows a lock and leads to the key screen; a running one counts down. The Research Lab dungeons (Trial / Strategy
// Zone) live in the lab and the Frontier dungeons in the Frontier screens, so they are not listed. The Seasons Past card opens the
// older area-by-area view of the land.
import { music } from '../../audio/catalog.ts';
import type { DungeonKeyMst } from '../../api/generated.ts';
import type { Store } from '../../game/store.ts';
import { chromeAssets, imageAsset } from '../../ui/chromeAssets.ts';
import { img, button } from '../../ui/img.ts';
import type { Scene } from '../../ui/scene.ts';
import { alertDialog } from '../../ui/widgets/dialog.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { scrollList } from '../../ui/widgets/list.ts';
import { artButton } from '../../ui/widgets/button.ts';
import { el, STAGE_H } from '../../ui/stage.ts';
import { openKeys, openLand, openMissions } from '../routes.ts';
import { loadTables, worldNow } from '../worldmap/data.ts';
import type { WorldDungeon } from '../worldmap/viewModel.ts';

/** Dungeons that have their own screens (lab types 2 / 8, Frontier types 4 / 5) or no card picture. */
const OTHER_SCREENS = new Set([2, 4, 5, 8]);
const NO_CARD = new Set(['', 'sp_quest_banner_frontier.png', 'frontier_rift_banner.png', 'kaoringo_icon.png']);

export const gateCards = (dungeons: readonly WorldDungeon[]) =>
  dungeons.filter(d => d.visible && !OTHER_SCREENS.has(d.dungeon_type ?? 0) && d.room_asset && !NO_CARD.has(d.room_asset) && d.missions.length > 0)
    .sort((a, b) => a.display_order - b.display_order || a.dungeon_id - b.dungeon_id);

export function vortexGateScene(store: Store, keys: () => readonly DungeonKeyMst[]): Scene {
  return {
    assets: [...chromeAssets, imageAsset('common/sp_quest_bg.jpg'), imageAsset('/apk/header_back_btn1.png'), imageAsset('/apk/header_back_btn2.png'), imageAsset('mission_select/sp_quest_lock.png')],
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal, onDispose } = ctx;
      const tables = await loadTables(keys());
      signal.throwIfAborted();
      const bg = img(root, 'common/sp_quest_bg.jpg', { x: 0, y: 0, w: 320, h: STAGE_H });
      bg.style.objectFit = 'cover';
      const back = button(root, '/apk/header_back_btn', { x: 4, y: 4, w: 64, h: 40 }, () => void router.pop());
      back.style.zIndex = '20';
      back.setAttribute('aria-label', 'back');
      const body = el('div', { x: 0, y: 0, w: 320, h: STAGE_H }, root);

      function render(): void {
        body.replaceChildren();
        const lands = worldNow(tables, store).lands;
        const cards = gateCards(lands.flatMap(l => (l.land_id === 99 ? l.areas.flatMap(a => a.dungeons) : [])));
        type Row = { kind: 'dungeon'; d: WorldDungeon } | { kind: 'past' };
        const rows: Row[] = [...cards.map(d => ({ kind: 'dungeon' as const, d })), { kind: 'past' }];
        scrollList(body, { x: 0, y: 50, w: 320, h: STAGE_H - 50 - 56 }, rows, (r, _i, box) => {
          const c = el('div', { x: box.x, y: box.y, w: 320, h: 118 });
          c.className = 'btn';
          if (r.kind === 'past') {
            img(c, 'common/mini_banner/Banner_NewVortex_SeasonsPast.png', { x: 60, y: 8, w: 200, h: 82 });
            textLabel(c, { x: 20, y: 94, w: 280, h: 14 }, 'More dungeons from past events', { size: 10, align: 'center', color: '#e8dcff' });
            c.setAttribute('aria-label', 'seasons past');
            c.onclick = () => void openLand(router, 99);
            return c;
          }
          const d = r.d;
          const banner = img(c, `dungeon/${d.room_asset}`, { x: 6, y: 4, w: 308, h: 108 });
          banner.addEventListener('error', () => { banner.style.display = 'none'; textLabel(c, { x: 16, y: 40, w: 288, h: 30 }, d.name, { size: 16, align: 'center' }); }, { once: true });
          const left = d.timeLimit - (Date.now() - store.get('permits').at) / 1000;
          if (d.timeLimit > 0 && left > 0) textLabel(c, { x: 200, y: 92, w: 108, h: 14 }, `Open ${Math.ceil(left / 60)}m`, { size: 10, align: 'right', color: '#9fe6a0' });
          const closed = d.key.needsKey && !(d.timeLimit > 0 && left > 0);
          if (closed) {
            img(c, 'mission_select/sp_quest_lock.png', { x: 12, y: 80, w: 39.5, h: 16 });
            banner.style.filter = 'grayscale(.8) brightness(.7)';
          }
          c.setAttribute('aria-label', `gate ${d.dungeon_id}`);
          c.onclick = () => {
            if (closed) void openKeys(router);
            else if (!d.unlocked) void alertDialog(root, 'This dungeon is not open right now.', { signal });
            else void openMissions(router, d as never);
          };
          return c;
        }, { pitchY: 122, cellH: 122 });
        // Key bar (key_area): what you hold, and the way to the key screen.
        const held = [...store.get('dungeonKeys').values()].sort((a, b) => a.dungeon_key_id - b.dungeon_key_id).map(k => k.possession).join(' / ') || '0';
        const bar = el('div', { x: 0, y: STAGE_H - 52, w: 320, h: 52, background: 'rgba(20,6,40,.82)', borderTop: '1px solid #c9a44a' }, body);
        textLabel(bar, { x: 12, y: 8, w: 170, h: 14 }, 'Keys (Metal / Jewel / Imp)', { size: 9, color: '#e8dcff' });
        textLabel(bar, { x: 12, y: 24, w: 170, h: 18 }, held, { size: 14 });
        artButton(bar, { x: 196, y: 8, w: 112, h: 36 }, { text: 'Dungeon Keys' }, () => void openKeys(router)).el.setAttribute('aria-label', 'keys');
      }
      render();
      onDispose(store.subscribe('permits', render));
      onDispose(store.subscribe('dungeonKeys', render));
      await Promise.all([]);
    },
  };
}
