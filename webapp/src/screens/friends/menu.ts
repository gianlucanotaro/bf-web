// Friends menu (FriendTop2Scene @0x1662288, layout_friend_top2.csv; work/re/FRIENDS_SPEC.md): tiles are
// main_l_btn + friend_top/*_btn labels. Built: Friend List and Friend Requests. Add Friend (ID search) too. Gifts and the
// special/talk tiles are not built yet and open the placeholder.
import { music } from '../../audio/catalog.ts';
import type { Store } from '../../game/store.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import { chromeAssets, imageAsset, layoutAsset, subHeaderAssets } from '../../ui/chromeAssets.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { img, labeledButton } from '../../ui/img.ts';
import { Layout } from '../../ui/layout.ts';
import type { Router, Scene } from '../../ui/scene.ts';
import { bindLayout } from '../../ui/widgets/bind.ts';
import { footerWith } from '../home.ts';

const LAYOUT = 'layout_friend_top2';
const PLATE = 'common/button/main_l_btn';
const TILES = [
  ['friend_list_btn', 'friend_top/friend_list_btn'],
  ['friend_agree_btn', 'friend_top/friend_agree_btn'],
  ['search_id_btn', 'friend_top/add_friend_btn'],
  ['gift_btn', 'friend_top/gift_btn'],
] as const;

export interface FriendMenuTargets {
  list(router: Router): void;
  requests(router: Router): void;
  add(router: Router): void;
  soon(router: Router, title: string): void;
}

export const friendMenuScene = (store: Store, progression: HeaderProgression, go: FriendMenuTargets): Scene => ({
  assets: [
    ...chromeAssets, ...subHeaderAssets, layoutAsset(LAYOUT),
    ...['common/base.jpg', ...[PLATE, ...TILES.map(t => t[1])].flatMap(b => [`${b}1.png`, `${b}2.png`])].map(imageAsset),
  ],
  bgm: music.home,
  async mount(ctx) {
    const { root, router, signal } = ctx;
    const layout = await Layout.load(LAYOUT, 'fit');
    signal.throwIfAborted();
    const ui = bindLayout(layout, root);
    img(root, 'common/base.jpg', { x: 0, y: 0, w: 320, h: 568 });
    subHeader(root, 'Friends');
    const action: Record<string, () => void> = {
      friend_list_btn: () => go.list(router),
      friend_agree_btn: () => go.requests(router),
      search_id_btn: () => go.add(router),
      gift_btn: () => go.soon(router, 'Gifts'),
    };
    for (const [id, base] of TILES) {
      const b = ui.box(id);
      labeledButton(root, PLATE, base, { x: b.x, y: b.y, w: b.w, h: b.h }, action[id]!).setAttribute('aria-label', id);
    }
    await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
  },
});
