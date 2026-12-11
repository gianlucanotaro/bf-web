// Menu pages that were placeholders: Player Info, Unit / Item Dictionary (the masters, owned ones lit), Settings (sound), Help, Credits and the Official
// Site notice. Our own simple layouts (no original layout CSV used), on the standard base background.
import { music } from '../../audio/catalog.ts';
import type { AudioPlayer } from '../../audio/player.ts';
import { loadTable } from '../../data/tables.ts';
import type { Store } from '../../game/store.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import { chromeAssets, imageAsset, subHeaderAssets } from '../../ui/chromeAssets.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { img } from '../../ui/img.ts';
import type { Scene } from '../../ui/scene.ts';
import { unitIcon, itemIcon } from '../../ui/widgets/icon.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { scrollList } from '../../ui/widgets/list.ts';
import { el, STAGE_H } from '../../ui/stage.ts';
import { footerWith } from '../home.ts';

export type InfoKind = 'player' | 'unitDict' | 'itemDict' | 'settings' | 'help' | 'credits' | 'official';
const TITLES: Record<InfoKind, string> = { player: 'Player Info', unitDict: 'Unit Dictionary', itemDict: 'Item Dictionary', settings: 'Settings', help: 'Help', credits: 'Credits', official: 'Official Site' };

const TEXT: Partial<Record<InfoKind, string[]>> = {
  help: [
    'Quest: pick a land on the world map, then a dungeon and a mission. Tap a unit panel to attack, swipe it up for a Brave Burst when its gauge is full.',
    'Units: raise your squad in Unit → Squad, strengthen units with Fusion and Evolution, and equip Spheres.',
    'Summon: spend gems or tickets at the gates to get new units.',
    'Arena, Colosseum, Frontier and Guild are in their own menus. Raids are not finished yet.',
  ],
  credits: [
    'Brave Frontier is © Gumi / Alim. This is an unofficial fan restoration for a private server, built from the original game files.',
    'Original art, music and data belong to their owners. No server is run by this client.',
  ],
  official: ['There is no official site for this private server. Updates are shared by the people who run your server.'],
};

export function infoScene(kind: InfoKind, store: Store, progression: HeaderProgression, audio: Pick<AudioPlayer, 'isMuted' | 'setMuted'>): Scene {
  return {
    assets: [...chromeAssets, ...subHeaderAssets, imageAsset('common/base.jpg')],
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal } = ctx;
      img(root, 'common/base.jpg', { x: 0, y: 0, w: 320, h: STAGE_H });
      subHeader(root, TITLES[kind], () => void router.back());
      const panel = el('div', { x: 0, y: 156, w: 320, h: STAGE_H - 156 - 78, background: 'rgba(0,0,0,0.55)' }, root);
      void panel;
      const row = (y: number, label: string, value: string) => {
        textLabel(root, { x: 16, y, w: 130, h: 14 }, label, { size: 11, color: '#d9c48a' });
        textLabel(root, { x: 150, y, w: 156, h: 14 }, value, { size: 11, align: 'right' });
      };

      if (kind === 'player') {
        const user = store.get('user'), team = store.get('team');
        const arena = store.get('arena').standing;
        const rows: [string, string][] = [
          ['Name', user.handle_name ?? '-'], ['Level', String(team.level ?? '-')], ['Friend ID', user.friend_id ?? '-'],
          ['Message', (team as { friend_message?: string }).friend_message ?? ''], ['Units', `${store.get('units').size}/${team.max_unit_count ?? '?'}`],
          ['Zel', String(team.zel ?? '-')], ['Karma', String(team.karma ?? '-')], ['Gems', String(team.brave_coin ?? '-')],
          ['Arena points', String(arena?.ranking_point ?? 0)], ['Arena wins', `${arena?.win_cnt ?? 0}/${arena?.battle_cnt ?? 0}`],
        ];
        rows.forEach(([a, b], i) => row(170 + i * 24, a, b));
      } else if (kind === 'unitDict') {
        const units = (await loadTable<{ id: number; unit_name: string; rarity: number; element: number; disp_dict_flag: string }>('F_UNIT_MST', 'UnitMst'))
          .filter(u => u.disp_dict_flag === '1').sort((a, b) => a.id - b.id);
        signal.throwIfAborted();
        const owned = new Set([...store.get('units').values()].map(u => u.unit_id));
        textLabel(root, { x: 10, y: 160, w: 300, h: 14 }, `Owned species ${units.filter(u => owned.has(u.id)).length}/${units.length}`, { size: 11, align: 'center', color: '#ffe9b0' });
        scrollList(root, { x: 0, y: 180, w: 320, h: STAGE_H - 78 - 180 }, units, (u, _i, box) => {
          const c = el('div', { x: box.x, y: box.y, w: box.w, h: box.h });
          const icon = unitIcon(c, { x: 6, y: 4, w: 44, h: 44 }, { unitId: u.id, rarity: u.rarity, element: u.element });
          if (!owned.has(u.id)) icon.style.filter = 'brightness(0.35)';
          return c;
        }, { cols: 6, pitchX: 52, pitchY: 54, cellW: 52, cellH: 54, x0: 4 });
      } else if (kind === 'itemDict') {
        const items = (await loadTable<{ id: number; name: string; rarity: number }>('F_ITEM_MST', 'ItemMst')).sort((a, b) => a.id - b.id);
        signal.throwIfAborted();
        const have = new Set([...store.get('items').keys()].map(Number));
        textLabel(root, { x: 10, y: 160, w: 300, h: 14 }, `Items ${items.length}`, { size: 11, align: 'center', color: '#ffe9b0' });
        scrollList(root, { x: 0, y: 180, w: 320, h: STAGE_H - 78 - 180 }, items, (it, _i, box) => {
          const c = el('div', { x: box.x, y: box.y, w: box.w, h: box.h });
          const icon = itemIcon(c, { x: 6, y: 4, w: 44, h: 44 }, { itemId: it.id, rarity: it.rarity });
          if (!have.has(it.id)) icon.style.filter = 'brightness(0.5)';
          return c;
        }, { cols: 6, pitchX: 52, pitchY: 54, cellW: 52, cellH: 54, x0: 4 });
      } else if (kind === 'settings') {
        const toggle = el('div', { x: 85, y: 190, w: 150, h: 38 }, root);
        toggle.setAttribute('role', 'button'); toggle.setAttribute('aria-label', 'Mute game audio');
        Object.assign(toggle.style, { background: 'linear-gradient(#35c,#127)', border: '1px solid #f0c070', borderRadius: '4px', boxSizing: 'border-box', cursor: 'pointer' });
        const label = textLabel(toggle, { x: 0, y: 11, w: 150, h: 16 }, '', { size: 13, align: 'center' });
        label.el.style.pointerEvents = 'none';
        const refresh = () => label.set(audio.isMuted() ? 'Sound off' : 'Sound on');
        toggle.onclick = () => { audio.setMuted(!audio.isMuted()); refresh(); };
        refresh();
        textLabel(root, { x: 20, y: 246, w: 280, h: 30 }, 'Sound is off until you turn it on (browsers need a tap first).', { size: 10, wrap: true, align: 'center' });
      } else {
        (TEXT[kind] ?? []).forEach((p, i) => textLabel(root, { x: 18, y: 170 + i * 84, w: 284, h: 78 }, p, { size: 11, wrap: true }));
      }
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  };
}
