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
import { se } from '../../audio/cues.ts';
import { STAGE_H } from '../../ui/stage.ts';
import { unitView } from '../../ui/unitView.ts';
import { loadClip, samCanvas, type SamClip } from '../summon/sam.ts';
import { bindLayout } from '../../ui/widgets/bind.ts';
import { artButton, PLATE } from '../../ui/widgets/button.ts';
import { unitIcon } from '../../ui/widgets/icon.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { barBase, barGauge, continueButton, fusionBackground } from './assets.ts';
import { restExp, type FusionMst } from './viewModel.ts';

const PLAY = 'layout_unit_mix_play';
const RESULT = 'layout_unit_mix_result';
const STATUS_WINDOW = 'unit_mix/status_window.png';
/** party_edit/party_status_char: 30px rows at 2x, 92 wide. Lv.=1 HP=3 ATK=4 DEF=5 REC=6 BBLv=7. */
const CAPTIONS = 'party_edit/party_status_char.png';
const ROW = { lv: 1, hp: 3, atk: 4, def: 5, rec: 6, bblv: 7 } as const;

const commonImages = [
  fusionBackground, STATUS_WINDOW, CAPTIONS, barBase, barGauge, 'common/dl_bar_frame.png', 'common/dl_bar.png',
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
  /** UnitOpeResult.success_type: 0 normal, 1 great, 2 super. */
  successType?: number;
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

      // The circles are drawn first so the units stand on top of them.
      const fxBack = samCanvas(root, { x: 0, y: 0, w: 320, h: STAGE_H }, signal);

      // Units: the base, with the materials ring (fading out) around it.
      const standing = (unitId: number, boxId: string, fade: boolean) => {
        const b = ui.box(boxId);
        const view = unitView(unitId, { w: 100, h: 90, scale: 1.1, signal });
        Object.assign(view.style, { position: 'absolute', left: `${b.x + (b.w - 100) / 2}px`, top: `${b.y + b.h - 52 / 2 - 82}px`, pointerEvents: 'none' });
        if (fade) Object.assign(view.style, { transition: 'opacity 1.4s ease 0.6s', opacity: '1' });
        root.appendChild(view);
        if (fade) requestAnimationFrame(() => requestAnimationFrame(() => { view.style.opacity = '0'; }));
      };
      standing(o.before.unit_id, 'base_unit', false);
      o.materials.slice(0, 5).forEach((id, i) => standing(id, `elem_unit${i}`, true));

      // Original effects (UnitMixPlayScene::updateEvent @0x1c1be08): ConvCircleSet(.Add) circles under the base and
      // each material, LevelUp.sam when a level was gained, StatusUp on the status window; fusion/level-up sounds.
      // Every clip is optional so a missing one never blocks the scene.
      const fxFront = samCanvas(root, { x: 0, y: 0, w: 320, h: STAGE_H }, signal);
      const clips = new Map<string, SamClip>();
      await Promise.all(['ConvCircleSet', 'ConvCircleSetAdd', 'ConvCircle', 'ConvCircleAdd', 'LevelUp', 'StatusUpNorm', 'StatusUpAdd', 'ConvSuccess', 'ConvSuccessAdd', 'ConvSuccessSuper', 'ConvSuccessSuperAdd'].map(async n => {
        try { clips.set(n, await loadClip(n, signal)); } catch (e) { console.warn('fusion effect', n, e); }
      }));
      signal.throwIfAborted();
      // One circle (ConvCircle + the ConvCircleAdd beam) under the base and under each fused material only;
      // nothing is drawn at slots that held no unit. (ConvCircleSet is a ready-made ring of all slots, so it is not used.)
      // ConvCircle is the pedestal art; its face sits 67px below the SAM canvas middle, so it is lifted to put the face at the unit's feet (b.y + b.h - 18).
      const spot = (boxId: string) => { const b = ui.box(boxId); return { cx: b.x + b.w / 2, cy: b.y + b.h - 18 - 67 }; };
      const ring = clips.get('ConvCircle'), beam = clips.get('ConvCircleAdd');
      ['base_unit', ...o.materials.slice(0, 5).map((_, i) => `elem_unit${i}`)].forEach(id => {
        const at = spot(id);
        if (ring) fxBack.play(ring, { ...at, hold: true });
        if (beam) fxBack.play(beam, { ...at, hold: true, blend: 'additive', z: 1 });
      });
      se('fusionStart');
      setTimeout(() => se('fusionEnd'), 1400);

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
      if (leveled) {
        textLabel(root, ui.box('level_up'), 'LEVEL UP!', { size: 22, align: 'center', color: '#ffe060' });
        const lb = ui.box('level_up');
        setTimeout(() => {
          se('levelUp');
          const lv = clips.get('LevelUp');
          if (lv) fxFront.play(lv, { cx: lb.x + lb.w / 2, cy: lb.y + lb.h / 2 });
          const up = clips.get('StatusUpNorm'), upAdd = clips.get('StatusUpAdd');
          if (up) fxFront.play(up, { cx: 160, cy: win.y + 38 });
          if (upAdd) fxFront.play(upAdd, { cx: 160, cy: win.y + 38, blend: 'additive', z: 1 });
        }, 1500);
      }
      // success_type 1 = great, 2 = super: the exp bonus text (UNIT_MIX_BONUS_TEXT1/2) with its success burst.
      if (o.successType) {
        const bonus = ui.box('bonus_text');
        const great = o.successType === 1;
        textLabel(root, bonus, great ? 'GREAT! Exp x1.5' : 'SUPER! Exp x2', { size: 14, align: 'center', color: great ? '#ffe060' : '#ff9a3c' });
        const burst = clips.get(great ? 'ConvSuccess' : 'ConvSuccessSuper'), burstAdd = clips.get(great ? 'ConvSuccessAdd' : 'ConvSuccessSuperAdd');
        if (burst) fxFront.play(burst, { cx: 160, cy: bonus.y + bonus.h / 2 });
        if (burstAdd) fxFront.play(burstAdd, { cx: 160, cy: bonus.y + bonus.h / 2, blend: 'additive', z: 1 });
      }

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
