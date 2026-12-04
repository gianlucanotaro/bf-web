// Fusion play and result scenes (UnitMixPlayScene @0x1c17110 / layout_unit_mix_play.csv and the result
// scene / layout_unit_mix_result.csv; work/re/FUSION_SPEC.md). Play: the status window shows
// before -> after, the exp bar fills, the base stands with the materials around it. Result: the base
// panel with its new stats and the exp still needed for the next level.
import { music } from '../../audio/catalog.ts';
import type { UnitExpPatternMst, UserUnitInfo } from '../../api/generated.ts';
import type { Store } from '../../game/store.ts';
import { sceneHeader } from '../../ui/chrome.ts';
import { chromeAssets, imageAsset, layoutAsset, subHeaderAssets } from '../../ui/chromeAssets.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { img, sprite } from '../../ui/img.ts';
import { Layout } from '../../ui/layout.ts';
import type { Scene } from '../../ui/scene.ts';
import { el } from '../../ui/stage.ts';
import { unitView } from '../../ui/unitView.ts';
import { bindLayout } from '../../ui/widgets/bind.ts';
import { artButton, PLATE } from '../../ui/widgets/button.ts';
import { unitIcon } from '../../ui/widgets/icon.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { platform, barBase, barGauge, continueButton, fusionBackground } from './assets.ts';
import { restExp, type FusionMst } from './viewModel.ts';

const PLAY = 'layout_unit_mix_play';
const RESULT = 'layout_unit_mix_result';
const STATUS_WINDOW = 'unit_mix/status_window.png';
/** party_edit/party_status_char: 30px rows at 2x, 92 wide. Lv.=1 HP=3 ATK=4 DEF=5 REC=6 BBLv=7. */
const CAPTIONS = 'party_edit/party_status_char.png';
const ROW = { lv: 1, hp: 3, atk: 4, def: 5, rec: 6, bblv: 7 } as const;

const commonImages = [
  fusionBackground, platform, STATUS_WINDOW, CAPTIONS, barBase, barGauge, 'common/dl_bar_frame.png', 'common/dl_bar.png',
  `${continueButton}1.png`, `${continueButton}2.png`, '/apk/sub_m_btn1.png', '/apk/sub_m_btn2.png',
  'common/attribute_mark.png', ...Array.from({ length: 8 }, (_, i) => `common/item_frame_${i}.png`),
].map(imageAsset);

const stat = (u: Readonly<UserUnitInfo>) => ({
  lv: u.unit_lvl, hp: u.base_hp + u.add_hp, atk: u.base_atk + u.add_atk, def: u.base_def + u.add_def,
  rec: u.base_rec + u.add_rec, bblv: u.bb_lvl,
});

export interface FusionOutcome {
  before: Readonly<UserUnitInfo>;
  baseId: string;
  materials: readonly number[];
  mst: ReadonlyMap<number, FusionMst>;
  pattern: readonly UnitExpPatternMst[];
  /** Replace this scene with the result, then Continue pops back to the fusion screen. */
  toResult(): void;
  done(): void;
}

export function fusionPlayScene(store: Store, progression: HeaderProgression, o: FusionOutcome): Scene {
  return {
    assets: [...chromeAssets, ...subHeaderAssets, layoutAsset(PLAY), ...commonImages],
    bgm: music.home,
    async mount(ctx) {
      const { root, signal } = ctx;
      const layout = await Layout.load(PLAY, 'body');
      signal.throwIfAborted();
      const ui = bindLayout(layout, root);
      const after = store.get('units').get(o.baseId);
      img(root, fusionBackground, { x: 0, y: 0, w: 320, h: 568 });
      const baseMst = o.mst.get(o.before.unit_id);
      textLabel(root, ui.box('unit_name'), baseMst?.unit_name ?? '', { size: 13, align: 'center' });

      // Status window: caption, before, arrow, after.
      const win = ui.box('status_frame');
      img(root, STATUS_WINDOW, { x: win.x, y: win.y, w: 304, h: 77 });
      const was = stat(o.before), now = after ? stat(after) : was;
      const rows: [keyof typeof ROW, string, string, string][] = [
        ['lv', 'lv_label', 'now_lv', 'after_lv'], ['hp', 'hp_label', 'now_hp', 'after_hp'], ['bblv', 'bblv_label', 'now_bblv', 'after_bblv'],
        ['atk', 'atk_label', 'now_atk', 'after_atk'], ['def', 'def_label', 'now_def', 'after_def'], ['rec', 'heal_label', 'now_heal', 'after_heal'],
      ];
      for (const [key, cap, was_, now_] of rows) {
        const c = ui.box(cap);
        sprite(root, CAPTIONS, { x: 0, y: ROW[key] * 30, w: 92, h: 30 }, { x: c.x, y: c.y + 1, w: 40, h: 13 });
        textLabel(root, ui.box(was_), String(was[key]), { size: 9, align: 'right' });
        const changed = now[key] !== was[key];
        textLabel(root, { ...ui.box(was_.replace('now_', '') + '_arrow'), w: 12 }, changed ? '▶' : '', { size: 8, align: 'center' });
        textLabel(root, ui.box(was_.replace('now_', 'after_')), String(now[key]), { size: 9, align: 'right', color: changed ? '#7CFF7C' : undefined });
      }

      // Units: the base, with the materials ring (fading out) around it.
      const standing = (unitId: number, boxId: string, fade: boolean) => {
        const b = ui.box(boxId);
        img(root, platform, { x: b.x + (b.w - 97) / 2, y: b.y + b.h - 52, w: 97, h: 52 });
        const view = unitView(unitId, { w: 100, h: 90, scale: 1.1, signal });
        Object.assign(view.style, { position: 'absolute', left: `${b.x + (b.w - 100) / 2}px`, top: `${b.y + b.h - 52 / 2 - 82}px`, pointerEvents: 'none' });
        if (fade) Object.assign(view.style, { transition: 'opacity 1.4s ease 0.6s', opacity: '1' });
        root.appendChild(view);
        if (fade) requestAnimationFrame(() => requestAnimationFrame(() => { view.style.opacity = '0'; }));
      };
      standing(o.before.unit_id, 'base_unit', false);
      o.materials.slice(0, 5).forEach((id, i) => standing(id, `elem_unit${i}`, true));

      // Exp bar: from the old position to the new one (full first when a level was gained).
      const bar = ui.box('exp_bar');
      img(root, 'common/dl_bar_frame.png', { x: bar.x, y: bar.y, w: bar.w, h: bar.h });
      const oldRatio = restExp(o.pattern, o.before, baseMst).ratio;
      const newRatio = after ? restExp(o.pattern, after, o.mst.get(after.unit_id)).ratio : oldRatio;
      const leveled = !!after && after.unit_lvl > o.before.unit_lvl;
      const fill = el('div', { x: bar.x, y: bar.y, w: bar.w, h: bar.h, overflow: 'hidden', transition: 'width 1.2s linear' }, root);
      fill.style.width = `${bar.w * oldRatio}px`;
      img(fill, 'common/dl_bar.png', { x: 0, y: 0, w: bar.w, h: bar.h });
      setTimeout(() => {
        fill.style.width = `${bar.w * (leveled ? 1 : newRatio)}px`;
        if (leveled) setTimeout(() => { fill.style.transition = 'none'; fill.style.width = `${bar.w * newRatio}px`; }, 1300);
      }, 400);
      if (leveled) textLabel(root, ui.box('level_up'), 'LEVEL UP!', { size: 22, align: 'center', color: '#ffe060' });

      // Skip (or tapping anywhere after a moment) moves on to the result.
      let moved = false;
      const next = () => { if (!moved) { moved = true; o.toResult(); } };
      const cover = el('div', { x: 0, y: 0, w: 320, h: 568, zIndex: '8' }, root);
      cover.className = 'btn';
      cover.setAttribute('role', 'button');
      cover.setAttribute('aria-label', 'Skip');
      cover.onclick = next;
      const timer = setTimeout(next, 4200);
      signal.addEventListener('abort', () => clearTimeout(timer));
      await sceneHeader(ctx, store, progression);
    },
  };
}

export function fusionResultScene(store: Store, progression: HeaderProgression, o: FusionOutcome): Scene {
  return {
    assets: [...chromeAssets, ...subHeaderAssets, layoutAsset(RESULT), ...commonImages],
    bgm: music.home,
    async mount(ctx) {
      const { root, signal } = ctx;
      const layout = await Layout.load(RESULT, 'body');
      signal.throwIfAborted();
      const ui = bindLayout(layout, root);
      img(root, fusionBackground, { x: 0, y: 0, w: 320, h: 568 });
      const unit = store.get('units').get(o.baseId) ?? o.before;
      const m = o.mst.get(unit.unit_id);
      textLabel(root, ui.box('title'), 'Fusion Complete', { size: 14, align: 'center' });
      const thumb = ui.box('base_unit_thum');
      unitIcon(root, thumb, { unitId: unit.unit_id, rarity: m?.rarity, element: Math.max(1, Number(m?.element ?? 1)), level: unit.unit_lvl });
      textLabel(root, ui.box('base_unit_name'), m?.unit_name ?? '', { size: 11 });
      const s = stat(unit);
      // The layout lists hp_label twice: the second one (210,343) is the ATK caption.
      const cap = (row: keyof typeof ROW, b: { x: number; y: number }) =>
        sprite(root, CAPTIONS, { x: 0, y: ROW[row] * 30, w: 92, h: 30 }, { x: b.x, y: b.y + 1, w: 28, h: 10 });
      cap('lv', ui.box('lv_label'));
      cap('hp', ui.box('hp_label'));
      cap('atk', ui.box(['hp_label', 1]));
      cap('def', ui.box('def_label'));
      cap('rec', ui.box('heal_label'));
      const pairs: [string, number][] = [['hp_num', s.hp], ['atk_num', s.atk], ['def_num', s.def], ['heal_num', s.rec]];
      for (const [id, v] of pairs) textLabel(root, ui.box(id), String(v), { size: 10, align: 'left' });
      textLabel(root, ui.box('lv_num'), String(s.lv), { size: 10, align: 'right' });
      const bar = ui.box('exp_bar');
      img(root, barBase, { x: bar.x, y: bar.y - 4, w: bar.w, h: bar.h + 8 });
      const rest = restExp(o.pattern, unit, m);
      const f = el('div', { x: bar.x, y: bar.y - 4, w: bar.w * rest.ratio, h: bar.h + 8, overflow: 'hidden' }, root);
      img(f, barGauge, { x: 0, y: 0, w: bar.w, h: bar.h + 8 });
      textLabel(root, ui.box('next_level_label'), 'Next Lv.', { size: 9 });
      textLabel(root, ui.box('next_level_num'), String(rest.next), { size: 10, align: 'right' });
      artButton(root, { x: 109, y: 380, w: 102, h: 42 },
        { base: '/apk/sub_m_btn', label: continueButton, size: PLATE.subM, text: 'Continue' }, () => o.done());
      await sceneHeader(ctx, store, progression);
    },
  };
}
