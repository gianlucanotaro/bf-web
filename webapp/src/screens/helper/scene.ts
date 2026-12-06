// Helper select before a quest (ReinforcementSelectScene2 @0x18acd0c, layout_reinforcement_select2.csv;
// work/re/FRIENDS_SPEC.md): one row per helper (their leader unit, name, player level, Zel/friend-point
// reward), plus the Home and No Helper buttons the original draws on the sort row. Choosing a row or
// No Helper moves on to the battle.
import { music } from '../../audio/catalog.ts';
import type { ReinforcementInfo } from '../../api/generated.ts';
import { loadTable } from '../../data/tables.ts';
import type { Store } from '../../game/store.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import { chromeAssets, imageAsset, layoutAsset, subHeaderAssets, textAsset } from '../../ui/chromeAssets.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { img } from '../../ui/img.ts';
import { Layout } from '../../ui/layout.ts';
import type { Router, Scene } from '../../ui/scene.ts';
import { el } from '../../ui/stage.ts';
import { bindLayout } from '../../ui/widgets/bind.ts';
import { artButton, PLATE } from '../../ui/widgets/button.ts';
import { unitIcon } from '../../ui/widgets/icon.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { scrollList } from '../../ui/widgets/list.ts';
import { footerWith } from '../home.ts';
import { openHome } from '../routes.ts';

const LAYOUT = 'layout_reinforcement_select2';
const BACKGROUND = 'common/base.jpg';
const SQUARE = '/apk/sub_square2_btn';
const HOME_LABEL = 'common/button/label/home_btn_label';
const NO_HELPER_LABEL = 'common/button/label/sub_square2_btn_no_helper_label';
const HELPER_TAG = 'common/plate_helper';

interface UnitRow { id: number; unit_name: string; rarity: number; element?: number }

export type HelperChoice = ReinforcementInfo;

export function helperSelectScene(
  store: Store, progression: HeaderProgression, loadHelpers: () => Promise<unknown>, onChoose: (router: Router, helper: HelperChoice | undefined) => void,
): Scene {
  return {
    assets: [
      ...chromeAssets, ...subHeaderAssets, layoutAsset(LAYOUT), textAsset('/apk/num16_s_font.fnt'),
      ...[BACKGROUND, SQUARE + '1.png', SQUARE + '2.png', ...['1', '2'].flatMap(n => [`${HOME_LABEL}${n}.png`, `${NO_HELPER_LABEL}${n}.png`]),
        `${HELPER_TAG}.png`, '/apk/num16_s_font.png', 'common/attribute_mark.png',
        ...Array.from({ length: 8 }, (_, i) => `common/item_frame_${i}.png`)].map(imageAsset),
    ],
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal } = ctx;
      const [layout, units] = await Promise.all([Layout.load(LAYOUT, 'fit'), loadTable<UnitRow>('F_UNIT_MST', 'UnitMst')]);
      signal.throwIfAborted();
      const ui = bindLayout(layout, root);
      const mst = new Map(units.map(u => [u.id, u]));
      await loadHelpers().catch(e => console.warn('helper list', e));
      signal.throwIfAborted();
      img(root, BACKGROUND, { x: 0, y: 0, w: 320, h: 568 });
      subHeader(root, 'Select Helper', () => void router.pop());

      const helpers = [...store.get('helpers')];
      const frame = ui.box('friend_frame');
      const thumb = ui.box('unit_thum');
      const clip = ui.box('clip_area2');
      if (!helpers.length) textLabel(root, { x: 20, y: 200, w: 280, h: 40 }, 'No helpers are available. You can still start without one.', { size: 10, align: 'center', wrap: true });
      scrollList(root, { x: 0, y: frame.y, w: 320, h: clip.y + clip.h - frame.y }, helpers, (h, _, box) => {
        const row = el('div', { x: 0, y: 0, w: box.w, h: frame.h }, undefined);
        Object.assign(row.style, { background: 'rgba(20,16,8,0.82)', border: '1px solid #8c7a4a', borderRadius: '3px', boxSizing: 'border-box', cursor: 'pointer' });
        row.setAttribute('role', 'button');
        row.title = h.handle_name;
        const m = mst.get(h.unit_id);
        unitIcon(row, { x: thumb.x - frame.x, y: thumb.y - frame.y, w: thumb.w, h: thumb.h }, {
          unitId: h.unit_id, rarity: m?.rarity, element: Math.max(1, Number(m?.element ?? 1)),
        });
        textLabel(row, { x: 64, y: 8, w: 170, h: 14 }, h.handle_name, { size: 11 });
        textLabel(row, { x: 64, y: 26, w: 170, h: 12 }, `${m?.unit_name ?? ''}`, { size: 9 });
        textLabel(row, { x: 64, y: 40, w: 170, h: 12 }, `HP ${h.base_hp + h.add_hp + h.ext_hp}  ATK ${h.base_atk + h.add_atk + h.ext_atk}`, { size: 9 });
        textLabel(row, { x: box.w - 100, y: 8, w: 94, h: 12 }, `Lv. ${h.team_lv}`, { size: 10, align: 'right' });
        textLabel(row, { x: box.w - 110, y: 40, w: 104, h: 12 }, `Friend pt +${h.friend_point}`, { size: 9, align: 'right', color: '#9fe6ff' });
        row.onclick = () => onChoose(router, h);
        return row;
      }, { x0: frame.x, pitchY: frame.h + 4, cellW: 320, cellH: frame.h });

      const home = ui.box('home_btn');
      artButton(root, { x: home.x, y: home.y, ...PLATE.square2 }, { base: SQUARE, label: HOME_LABEL, size: PLATE.square2, text: 'Home' }, () => openHome(router)).el.style.zIndex = '12';
      const sort = ui.box('sort_btn');
      artButton(root, { x: sort.x, y: sort.y, ...PLATE.square2 }, { base: SQUARE, label: NO_HELPER_LABEL, size: PLATE.square2, text: 'No Helper' }, () => onChoose(router, undefined)).el.style.zIndex = '12';
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  };
}
