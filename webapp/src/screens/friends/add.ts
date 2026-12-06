// Add Friend (FriendAddTopScene @0x1652c1c / layout_friend_add_top.csv, FriendIdSearchScene /
// layout_friend_id_search.csv, FriendIdSearchFriendRequestScene / layout_friend_request.csv;
// work/re/FRIENDS_SPEC.md): your Player ID, search by ID, then the found player's card with Request.
// Random search (FriendRandomSearchRequest) is not available in the typed API; Facebook is not built.
import { music } from '../../audio/catalog.ts';
import type { FriendInfo } from '../../api/generated.ts';
import { loadTable } from '../../data/tables.ts';
import type { createFriendsService } from '../../game/services/friends.ts';
import type { Store } from '../../game/store.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import { chromeAssets, imageAsset, layoutAsset, subHeaderAssets } from '../../ui/chromeAssets.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { img, labeledButton, windowFrame } from '../../ui/img.ts';
import { Layout } from '../../ui/layout.ts';
import type { Router, Scene } from '../../ui/scene.ts';
import { el } from '../../ui/stage.ts';
import { bindLayout } from '../../ui/widgets/bind.ts';
import { artButton, PLATE } from '../../ui/widgets/button.ts';
import { alertDialog, confirmDialog, DIALOG_ART } from '../../ui/widgets/dialog.ts';
import { unitIcon } from '../../ui/widgets/icon.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { footerWith } from '../home.ts';

type Friends = ReturnType<typeof createFriendsService>;
interface UnitRow { id: number; unit_name: string; rarity: number; element?: number }

const BG = 'common/base.jpg';
const PLATE_L = 'common/button/main_l_btn';
const SEARCH_TILE = 'friend_top/search_id_btn';
const ID_AREA = 'friend_id_search/friend_id_search_player_id_area.png';
const SEARCH_AREA = 'friend_id_search/friend_id_search_search_id_area.png';
const SEARCH_BTN = 'friend_id_search/friend_id_search_search_btn_';
const NOT_A_FRIEND = 4;

const baseAssets = (layout: string) => [
  ...chromeAssets, ...subHeaderAssets, layoutAsset(layout),
  ...[BG, ID_AREA, SEARCH_AREA, `${PLATE_L}1.png`, `${PLATE_L}2.png`, `${SEARCH_TILE}1.png`, `${SEARCH_TILE}2.png`,
    '/apk/sub_m_btn1.png', '/apk/sub_m_btn2.png', `${SEARCH_BTN}1.png`, `${SEARCH_BTN}2.png`,
    'common/attribute_mark.png', ...Array.from({ length: 8 }, (_, i) => `common/item_frame_${i}.png`)].map(imageAsset),
];

/** Add Friend top: your Player ID and the Search by ID tile. */
export function addFriendScene(store: Store, progression: HeaderProgression, go: { search(router: Router): void }): Scene {
  const L = 'layout_friend_add_top';
  return {
    assets: baseAssets(L),
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal } = ctx;
      const layout = await Layout.load(L, 'fit');
      signal.throwIfAborted();
      const ui = bindLayout(layout, root);
      img(root, BG, { x: 0, y: 0, w: 320, h: 568 });
      subHeader(root, 'Add Friend', () => void router.pop());
      windowFrame(root, ui.box('player_id_frame'));
      textLabel(root, ui.box('player_id_text'), 'Your Player ID', { size: 11, align: 'center' });
      textLabel(root, ui.box('player_id_desc'), 'Share this ID so friends can find you.', { size: 8, align: 'center' });
      const area = ui.box('player_id_area');
      img(root, ID_AREA, { x: area.x, y: area.y, w: area.w, h: area.h });
      textLabel(root, ui.box('player_id'), String(store.get('user').friend_id ?? ''), { size: 14, align: 'center' });
      const b = ui.box('search_id_btn');
      labeledButton(root, PLATE_L, SEARCH_TILE, { x: b.x, y: b.y, w: b.w, h: b.h }, () => go.search(router)).setAttribute('aria-label', 'search_id_btn');
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  };
}

/** Search by Player ID: a text field, then the result card. */
export function idSearchScene(
  store: Store, progression: HeaderProgression, friends: Friends, go: { found(router: Router, friend: FriendInfo): void },
): Scene {
  const L = 'layout_friend_id_search';
  return {
    assets: baseAssets(L),
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal } = ctx;
      const layout = await Layout.load(L, 'fit');
      signal.throwIfAborted();
      const ui = bindLayout(layout, root);
      img(root, BG, { x: 0, y: 0, w: 320, h: 568 });
      subHeader(root, 'Search by ID', () => void router.pop());
      windowFrame(root, ui.box('id_search_area'));
      textLabel(root, ui.box('player_id_text'), 'Your Player ID', { size: 10, align: 'center' });
      const mine = ui.box('player_id_area');
      img(root, ID_AREA, { x: mine.x, y: mine.y, w: mine.w, h: mine.h });
      textLabel(root, ui.box('player_id'), String(store.get('user').friend_id ?? ''), { size: 13, align: 'center' });
      textLabel(root, ui.box('search_id_text'), 'Friend ID to search for', { size: 10, align: 'center' });
      const field = ui.box('search_id_area');
      img(root, SEARCH_AREA, { x: field.x, y: field.y, w: field.w, h: field.h });
      const input = el('input', { x: field.x + 4, y: field.y + 3, w: field.w - 8, h: field.h - 6 }, root);
      input.type = 'text';
      input.inputMode = 'numeric';
      input.maxLength = 16;
      input.setAttribute('aria-label', 'Friend ID');
      Object.assign(input.style, { background: 'transparent', border: '0', outline: '0', color: '#fff', font: 'bold 14px Arial', textAlign: 'center', boxSizing: 'border-box' });

      const status = textLabel(root, { x: 20, y: 250, w: 280, h: 24 }, '', { size: 10, align: 'center', color: '#ff8080', wrap: true });
      const search = ui.box('search_btn');
      artButton(root, { x: search.x, y: search.y, w: search.w, h: search.h }, { base: '/apk/sub_m_btn', label: SEARCH_BTN, size: PLATE.subM, text: 'Search' }, async () => {
        const id = input.value.trim();
        status.set('');
        if (!id) { status.set('Enter a friend ID.'); return; }
        if (id === String(store.get('user').friend_id ?? '')) { status.set('That is your own ID.'); return; }
        try {
          // The reply also lists the caller's existing friends; the match is the row with that friend ID.
          const found = (await friends.search(id)).friend_info?.find(row => row.friend_id === id);
          if (!found) { status.set('No player was found with that ID.'); return; }
          go.found(router, found);
        } catch (e) {
          console.warn('friend search', e);
          status.set('The search failed. Try again.');
        }
      });
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  };
}


/** The player card both the request and the detail screens draw (same ids in both layouts). */
function drawCard(root: HTMLElement, ui: ReturnType<typeof bindLayout>, friend: FriendInfo, m: UnitRow | undefined): void {
      textLabel(root, ui.box('title_name'), friend.handle_name, { size: 13 });
      textLabel(root, ui.box('plv_value'), `Lv. ${friend.team_lv}`, { size: 11 });
      const c = ui.box('character');
      unitIcon(root, { x: c.x, y: c.y, w: c.w, h: c.h }, { unitId: friend.unit_id, rarity: m?.rarity, element: Math.max(1, Number(m?.element ?? 1)) });
      textLabel(root, ui.box('char_name'), m?.unit_name ?? '', { size: 10 });
      textLabel(root, ui.box('lv_value'), `Lv. ${friend.unit_lv}`, { size: 10 });
      const stats: [string, string, number][] = [
        ['hp', 'hp_value', friend.base_hp + friend.add_hp + friend.ext_hp], ['attack', 'attack_value', friend.base_atk + friend.add_atk + friend.ext_atk],
        ['defense', 'defense_value', friend.base_def + friend.add_def + friend.ext_def], ['recovery', 'recovery_value', friend.base_heal + friend.add_heal + friend.ext_heal],
      ];
      for (const [cap, val, v] of stats) {
        textLabel(root, ui.box(cap), { hp: 'HP', attack: 'ATK', defense: 'DEF', recovery: 'REC' }[cap]!, { size: 9 });
        textLabel(root, ui.box(val), String(v), { size: 10, align: 'right' });
      }
  if (friend.friend_message) textLabel(root, ui.box('comment'), friend.friend_message, { size: 9, wrap: true });
}

/** Found player: their leader unit and stats, with Request / Cancel. */
export function friendRequestScene(store: Store, progression: HeaderProgression, friends: Friends, friend: FriendInfo): Scene {
  const L = 'layout_friend_request';
  return {
    assets: baseAssets(L),
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal } = ctx;
      const [layout, units] = await Promise.all([Layout.load(L, 'fit'), loadTable<UnitRow>('F_UNIT_MST', 'UnitMst')]);
      signal.throwIfAborted();
      const ui = bindLayout(layout, root);
      const m = units.find(u => u.id === friend.unit_id);
      img(root, BG, { x: 0, y: 0, w: 320, h: 568 });
      subHeader(root, 'Friend Request', () => void router.pop());
      windowFrame(root, { x: 8, y: 130, w: 304, h: 230 });
      drawCard(root, ui, friend, m);
      textLabel(root, ui.box('text'), friend.friend_type === NOT_A_FRIEND ? 'Send a friend request to this player?' : 'You already have a connection with this player.', { size: 10, align: 'center', wrap: true });
      const yes = ui.box('request_btn'), no = ui.box('not_request_btn');
      artButton(root, { x: yes.x, y: yes.y, w: yes.w, h: yes.h }, { ...DIALOG_ART.yes, text: 'Request' }, async () => {
        try {
          await friends.apply(friend.user_id);
          await alertDialog(root, 'Friend request sent.', { signal });
          await router.pop();
        } catch (e) {
          console.warn('friend apply', e);
          await alertDialog(root, 'The request could not be sent.', { signal });
        }
      });
      artButton(root, { x: no.x, y: no.y, w: no.w, h: no.h }, { ...DIALOG_ART.no, text: 'Cancel' }, () => void router.pop());
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  };
}

/** Friend detail (FriendDetailScene @0x1669c54, layout_friend_detail.csv): the card with Remove Friend.
 *  The favourite button needs FriendFavoriteRequest, which has no typed schema yet, so it is not drawn. */
export function friendDetailScene(store: Store, progression: HeaderProgression, friends: Friends, friend: FriendInfo): Scene {
  const L = 'layout_friend_detail';
  return {
    assets: [...baseAssets(L), ...['friend_detail/friend_detail_cancel_friend_btn_1.png', 'friend_detail/friend_detail_cancel_friend_btn_2.png'].map(imageAsset)],
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal } = ctx;
      const [layout, units] = await Promise.all([Layout.load(L, 'fit'), loadTable<UnitRow>('F_UNIT_MST', 'UnitMst')]);
      signal.throwIfAborted();
      const ui = bindLayout(layout, root);
      img(root, BG, { x: 0, y: 0, w: 320, h: 568 });
      subHeader(root, 'Friend Info', () => void router.pop());
      windowFrame(root, { x: 8, y: 130, w: 304, h: 230 });
      drawCard(root, ui, friend, units.find(u => u.id === friend.unit_id));
      const cancel = ui.box('cancel_friend_btn');
      artButton(root, { x: cancel.x, y: cancel.y, w: cancel.w, h: cancel.h }, { base: '/apk/sub_m_btn', label: 'friend_detail/friend_detail_cancel_friend_btn_', size: PLATE.subM, text: 'Remove Friend' }, async () => {
        if (!await confirmDialog(root, `Remove ${friend.handle_name} from your friends?`, { signal })) return;
        try {
          await friends.remove(friend.user_id);
          await router.pop();
        } catch (e) {
          console.warn('friend remove', e);
          await alertDialog(root, 'The friend could not be removed.', { signal });
        }
      });
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  };
}
