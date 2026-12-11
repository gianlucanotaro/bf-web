// Arena squad designation: pick which of your ten saved squads the Arena fights with (the server keeps it as arena_deck_num).
// Editing the squads themselves stays in the normal squad editor.
import { music } from '../../audio/catalog.ts';
import type { ArenaService } from '../../game/services/arena.ts';
import type { Store } from '../../game/store.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import { chromeAssets, imageAsset, subHeaderAssets } from '../../ui/chromeAssets.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { img } from '../../ui/img.ts';
import type { Scene } from '../../ui/scene.ts';
import { artButton } from '../../ui/widgets/button.ts';
import { alertDialog } from '../../ui/widgets/dialog.ts';
import { unitIcon } from '../../ui/widgets/icon.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { scrollList } from '../../ui/widgets/list.ts';
import { el, STAGE_H } from '../../ui/stage.ts';
import { footerWith } from '../home.ts';
import { openSquad } from '../routes.ts';
import { readDeck, SLOTS } from '../squad/viewModel.ts';

export const DECK_COUNT = 10;

export function arenaDeckScene(store: Store, progression: HeaderProgression, arena: ArenaService): Scene {
  return {
    assets: [...chromeAssets, ...subHeaderAssets, imageAsset('arena_top/arena_base.jpg'), imageAsset('/apk/sub_s_btn1.png'), imageAsset('/apk/sub_s_btn2.png')],
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal, onDispose } = ctx;
      img(root, 'arena_top/arena_base.jpg', { x: 0, y: 0, w: 320, h: STAGE_H });
      const body = el('div', { x: 0, y: 0, w: 320, h: STAGE_H }, root);
      subHeader(root, 'Arena Squad', () => void router.pop());

      const render = () => {
        body.replaceChildren();
        el('div', { x: 0, y: 156, w: 320, h: STAGE_H - 156 - 78, background: 'rgba(0,0,0,0.65)' }, body);
        const chosen = store.get('team').arena_deck_num ?? store.get('team').active_deck ?? 0;
        textLabel(body, { x: 10, y: 160, w: 300, h: 14 }, 'Tap a squad to fight in the Arena with it.', { size: 10, align: 'center', color: '#ffe9b0' });
        const decks = [...store.get('decks').values()];
        const rows = Array.from({ length: DECK_COUNT }, (_, n) => readDeck(decks, n));
        scrollList(body, { x: 0, y: 178, w: 320, h: STAGE_H - 80 - 178 - 36 }, rows, (deck, _i, box) => {
          const c = el('div', { x: box.x, y: box.y, w: 320, h: 54 });
          const on = deck.num === chosen;
          c.setAttribute('role', 'button'); c.setAttribute('aria-label', `Squad ${deck.num + 1}`);
          Object.assign(c.style, { background: on ? 'rgba(60,110,200,0.55)' : 'transparent', borderBottom: '1px solid #6a5a2a', cursor: 'pointer' });
          textLabel(c, { x: 6, y: 6, w: 40, h: 14 }, `Squad ${deck.num + 1}`, { size: 9, color: on ? '#ffd76a' : '#ddd' });
          if (on) textLabel(c, { x: 6, y: 24, w: 44, h: 12 }, 'Arena', { size: 9, color: '#9fe6ff' });
          deck.slots.slice(0, SLOTS).forEach((id, i) => {
            const unit = id ? store.get('units').get(id) : undefined;
            if (unit) unitIcon(c, { x: 54 + i * 51, y: 2, w: 48, h: 48 }, { unitId: unit.unit_id });
          });
          if (!deck.slots.some(Boolean)) textLabel(c, { x: 54, y: 18, w: 200, h: 14 }, 'Empty', { size: 10, color: '#999' });
          c.onclick = () => {
            if (on || !deck.slots.some(Boolean)) return;
            void arena.setArenaDeck(deck.num).then(render).catch(e => alertDialog(root, e instanceof Error ? e.message : String(e), { signal }));
          };
          return c;
        }, { pitchY: 54, cellH: 54 });
        const edit = artButton(body, { x: 113, y: STAGE_H - 80 - 34, w: 94, h: 32 }, { base: '/apk/sub_s_btn', size: { w: 94, h: 32 }, text: 'Edit squads' }, () => void openSquad(router));
        edit.el.setAttribute('aria-label', 'Edit squads');
      };
      render();
      onDispose(store.subscribe('team', render));
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  };
}
