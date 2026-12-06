// Friend list (FriendList2Scene, layout_friend_list2.csv) and friend requests (FriendAgreeListScene,
// layout_friend_agree_list.csv): rows on the layouts' friend_frame with the friend's leader unit.
// Requests have Accept / Refuse. Friend detail, sorting and search are not built yet.
import { music } from '../../audio/catalog.ts';
import type { FriendInfo } from '../../api/generated.ts';
import { loadTable } from '../../data/tables.ts';
import type { createFriendsService } from '../../game/services/friends.ts';
import type { Store } from '../../game/store.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import { chromeAssets, imageAsset, layoutAsset, subHeaderAssets, textAsset } from '../../ui/chromeAssets.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { img } from '../../ui/img.ts';
import { Layout } from '../../ui/layout.ts';
import type { Router, Scene } from '../../ui/scene.ts';
import { el } from '../../ui/stage.ts';
import { bindLayout } from '../../ui/widgets/bind.ts';
import { artButton } from '../../ui/widgets/button.ts';
import { alertDialog, confirmDialog } from '../../ui/widgets/dialog.ts';
import { unitIcon } from '../../ui/widgets/icon.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { scrollList } from '../../ui/widgets/list.ts';
import { footerWith } from '../home.ts';

type Friends = ReturnType<typeof createFriendsService>;
interface UnitRow { id: number; unit_name: string; rarity: number; element?: number }

const FRIEND = 1;
const REQUEST_IN = 3;

function lastLogin(epoch: number): string {
  if (!epoch) return '';
  const days = Math.floor((Date.now() / 1000 - epoch) / 86400);
  return days <= 0 ? 'Today' : `${days}d ago`;
}

function listScene(
  title: string, open: ((router: Router, f: FriendInfo) => void) | undefined, layoutName: string, store: Store, progression: HeaderProgression, friends: Friends, mode: 'list' | 'requests',
): Scene {
  return {
    assets: [
      ...chromeAssets, ...subHeaderAssets, layoutAsset(layoutName), textAsset('/apk/num16_s_font.fnt'),
      ...['common/base.jpg', '/apk/sub_m_btn1.png', '/apk/sub_m_btn2.png', 'common/plate_friend.png', '/apk/num16_s_font.png', 'common/attribute_mark.png',
        ...Array.from({ length: 8 }, (_, i) => `common/item_frame_${i}.png`)].map(imageAsset),
    ],
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal, onDispose } = ctx;
      const [layout, units] = await Promise.all([Layout.load(layoutName, 'fit'), loadTable<UnitRow>('F_UNIT_MST', 'UnitMst')]);
      signal.throwIfAborted();
      const ui = bindLayout(layout, root);
      const mst = new Map(units.map(u => [u.id, u]));
      img(root, 'common/base.jpg', { x: 0, y: 0, w: 320, h: 568 });
      subHeader(root, title, () => void router.pop());
      const frame = ui.box('friend_frame');
      const thumb = ui.box('unit_thum');
      const clip = ui.box('clip_area');

      const fetch = async () => {
        await (mode === 'list' ? friends.list() : friends.requests()).catch(e => console.warn(title, e));
      };
      await fetch();
      signal.throwIfAborted();
      const rows = () => [...store.get('friends').values()].filter(f => (mode === 'list' ? f.friend_type === FRIEND : f.friend_type === REQUEST_IN));

      const empty = textLabel(root, { x: 20, y: 200, w: 280, h: 30 }, mode === 'list' ? 'You have no friends yet.' : 'No pending requests.', { size: 10, align: 'center' });
      const render = (f: Readonly<FriendInfo>, box: { w: number }) => {
        const row = el('div', { x: 0, y: 0, w: box.w, h: frame.h }, undefined);
        Object.assign(row.style, { background: 'rgba(20,16,8,0.82)', border: '1px solid #8c7a4a', borderRadius: '3px', boxSizing: 'border-box' });
        const m = mst.get(f.unit_id);
        if (open && mode === 'list') { row.className = 'btn'; row.setAttribute('role', 'button'); row.title = f.handle_name; row.onclick = () => open(router, f); }
        unitIcon(row, { x: thumb.x - frame.x, y: thumb.y - frame.y, w: thumb.w, h: thumb.h }, {
          unitId: f.unit_id, rarity: m?.rarity, element: Math.max(1, Number(m?.element ?? 1)),
        });
        textLabel(row, { x: 64, y: 8, w: 150, h: 14 }, f.handle_name, { size: 11 });
        textLabel(row, { x: 64, y: 26, w: 150, h: 12 }, m?.unit_name ?? '', { size: 9 });
        textLabel(row, { x: box.w - 90, y: 8, w: 84, h: 12 }, `Lv. ${f.team_lv}`, { size: 10, align: 'right' });
        textLabel(row, { x: 64, y: 44, w: 150, h: 12 }, mode === 'list' ? `Last login: ${lastLogin(f.last_login_date)}` : 'Wants to be friends', { size: 9, color: '#9fe6ff' });
        if (mode === 'requests') {
          const mk = (label: string, text: string, x: number, act: () => Promise<unknown>) =>
            artButton(row, { x, y: 38, w: 70, h: 30 }, { base: '/apk/sub_m_btn', size: { w: 70, h: 30 }, text }, async () => {
              if (!await confirmDialog(root, `${text} ${f.handle_name}?`, { signal })) return;
              try { await act(); } catch (e) { console.warn(label, e); await alertDialog(root, 'That did not work.', { signal }); }
            });
          mk('accept', 'Accept', box.w - 154, () => friends.accept(f.user_id));
          mk('refuse', 'Refuse', box.w - 78, () => friends.refuse(f.user_id));
        }
        return row;
      };
      const list = scrollList(root, { x: 0, y: frame.y, w: 320, h: clip.y + clip.h - frame.y }, rows(), (f, _, box) => render(f, box),
        { x0: frame.x, pitchY: frame.h + 4, cellW: 320, cellH: frame.h });
      const sync = () => { const r = rows(); list.update(r); empty.el.style.display = r.length ? 'none' : ''; };
      sync();
      onDispose(store.subscribe('friends', sync));
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  };
}

export const friendListScene = (store: Store, progression: HeaderProgression, friends: Friends, open: (router: Router, f: FriendInfo) => void) =>
  listScene('Friend List', open, 'layout_friend_list2', store, progression, friends, 'list');
export const friendRequestsScene = (store: Store, progression: HeaderProgression, friends: Friends) =>
  listScene('Friend Requests', undefined, 'layout_friend_agree_list', store, progression, friends, 'requests');
