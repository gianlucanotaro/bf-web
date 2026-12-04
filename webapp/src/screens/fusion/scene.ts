// Fusion (UnitMixMainScene, layout_unit_mix_main.csv; work/re/FUSION_SPEC.md): the base unit and up
// to ten materials stand on platforms; the info plate shows the Zel price, the exp gained and the
// exp the base still needs. Mix sends UnitMix (units role 1 = base, 2 = material).
import { music } from '../../audio/catalog.ts';
import type { UnitExpPatternMst, UserUnitInfo } from '../../api/generated.ts';
import { loadTable } from '../../data/tables.ts';
import type { Store } from '../../game/store.ts';
import type { createUnitsService } from '../../game/services/units.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { img } from '../../ui/img.ts';
import { Layout } from '../../ui/layout.ts';
import type { Router, Scene } from '../../ui/scene.ts';
import { el } from '../../ui/stage.ts';
import { bindLayout } from '../../ui/widgets/bind.ts';
import { artButton, PLATE } from '../../ui/widgets/button.ts';
import { alertDialog, confirmDialog, DIALOG_ART } from '../../ui/widgets/dialog.ts';
import { unitIcon } from '../../ui/widgets/icon.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { scrollList } from '../../ui/widgets/list.ts';
import { unitView } from '../../ui/unitView.ts';
import {
  barBase, barGauge, baseChangeButton, baseSelectLayout, elemSelectLayout, fusionBackground, infoFrame, mainAssets, mainLayout,
  mixButton, pickAssets, platform,
} from './assets.ts';
import { favoriteIds, squadMembers } from '../unitSets.ts';
import { fusionPlayScene, fusionResultScene, type FusionOutcome } from './play.ts';
import { canBeMaterial, MAX_MATERIALS, previewFusion, restExp, type FusionMst } from './viewModel.ts';

export type UnitsService = ReturnType<typeof createUnitsService>;
export type OpenPick = (router: Router, mode: 'base' | 'material', selected: string[], baseId: string | null, done: (ids: string[]) => void) => Promise<void>;

const SLOT_IDS = Array.from({ length: MAX_MATERIALS }, (_, i) => `elem_unit${i}`);

// The router re-creates a popped-to scene from its factory, so the picks live outside it and are
// cleared when the player leaves Fusion with Back.
const picks: { baseId: string | null; materials: string[] } = { baseId: null, materials: [] };

export function fusionScene(
  store: Store, progression: HeaderProgression, expPattern: () => readonly UnitExpPatternMst[], units: UnitsService, openPick: OpenPick,
): Scene {
  return {
    assets: mainAssets,
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal, onDispose } = ctx;
      const [layout, rows] = await Promise.all([
        Layout.load(mainLayout, 'body'),
        loadTable<FusionMst>('F_UNIT_MST', 'UnitMst'),
      ]);
      signal.throwIfAborted();
      const ui = bindLayout(layout, root);
      const mst = new Map(rows.map(u => [u.id, u]));
      img(root, fusionBackground, { x: 0, y: 0, w: 320, h: 568 });
      subHeader(root, 'Power Fusion', () => { picks.baseId = null; picks.materials = []; void router.pop(); });
      const layer = el('div', { x: 0, y: 0, w: 320, h: 568 }, root);

      const unitOf = (id: string | null) => (id ? store.get('units').get(id) : undefined);
      const stand = (id: string | null, boxId: string, tap: () => void) => {
        const b = ui.box(boxId);
        const tw = 97, th = 52;
        const tx = b.x + (b.w - tw) / 2, ty = b.y + b.h - th;
        const hit = el('div', { x: b.x, y: b.y - 40, w: b.w, h: b.h + 40 }, layer);
        hit.className = 'btn';
        hit.setAttribute('role', 'button');
        hit.setAttribute('aria-label', boxId === 'base_unit' ? 'Base unit' : 'Material unit');
        img(layer, platform, { x: tx, y: ty, w: tw, h: th }).style.pointerEvents = 'none';
        const u = unitOf(id);
        if (u) {
          const view = unitView(u.unit_id, { w: 100, h: 90, scale: 1.1, signal });
          Object.assign(view.style, { position: 'absolute', left: `${b.x + (b.w - 100) / 2}px`, top: `${ty + th / 2 - 90 + 8}px`, pointerEvents: 'none' });
          layer.appendChild(view);
        }
        layer.appendChild(hit);
        hit.onclick = tap;
      };

      const pickBase = () => void openPick(router, 'base', picks.baseId ? [picks.baseId] : [], null, ids => {
        picks.baseId = ids[0] ?? null;
        picks.materials = picks.materials.filter(m => m !== picks.baseId);
        draw();
      });
      const pickMaterials = () => {
        if (!picks.baseId) { void alertDialog(root, 'Select a base unit first.', { signal }); return; }
        void openPick(router, 'material', picks.materials, picks.baseId, ids => { picks.materials = ids.slice(0, MAX_MATERIALS); draw(); });
      };

      function draw(): void {
        layer.replaceChildren();
        // Drop picks that no longer exist (e.g. after a fusion consumed them).
        if (picks.baseId && !unitOf(picks.baseId)) picks.baseId = null;
        picks.materials = picks.materials.filter(m => unitOf(m));
        stand(picks.baseId, 'base_unit', pickBase);
        SLOT_IDS.forEach((id, i) => stand(picks.materials[i] ?? null, id, pickMaterials));

        const base = unitOf(picks.baseId);
        const baseMst = base ? mst.get(base.unit_id) : undefined;
        const mats = picks.materials.flatMap(id => { const u = unitOf(id); return u ? [{ unit: u, mst: mst.get(u.unit_id) }] : []; });
        const preview = base ? previewFusion(base, baseMst, mats) : { price: 0, gainedExp: 0 };
        const rest = base ? restExp(expPattern(), base, baseMst) : { next: 0, ratio: 0 };

        // Info plate: exp gauge for the base, exp still needed, Zel price and exp gained.
        const frame = ui.box('ope_info_frame');
        img(layer, infoFrame, { x: frame.x, y: frame.y, w: 320, h: 45 });
        const bar = ui.box('exp_bar');
        img(layer, barBase, { x: bar.x, y: bar.y, w: bar.w, h: bar.h });
        const fill = el('div', { x: bar.x, y: bar.y, w: bar.w * rest.ratio, h: bar.h, overflow: 'hidden' }, layer);
        img(fill, barGauge, { x: 0, y: 0, w: bar.w, h: bar.h });
        textLabel(layer, ui.box('rest_cap'), 'Next', { size: 8 });
        textLabel(layer, ui.box('rest_exp'), String(rest.next), { size: 9, align: 'right' });
        textLabel(layer, ui.box('get_exp_label'), 'EXP gained', { size: 8, align: 'right' });
        const zel = Number(store.get('team').zel ?? 0);
        textLabel(layer, ui.box('price_num'), `${preview.price} Zel`, { size: 9, align: 'right', color: preview.price > zel ? '#ff4040' : undefined });
        textLabel(layer, ui.box('get_exp_num'), String(preview.gainedExp), { size: 9, align: 'right' });

        const mix = ui.box('mix_btn');
        artButton(layer, { x: mix.x, y: mix.y, w: mix.w, h: mix.h }, { base: '/apk/sub_m_btn', label: mixButton, size: PLATE.subM, text: 'Fuse' }, () => void doMix(base, preview.price));
        const change = ui.box('base_change_btn');
        const cb = artButton(layer, change, { base: '/apk/sub_square2_btn', label: baseChangeButton, size: PLATE.square2, text: 'Change Base' }, pickBase);
        cb.el.style.zIndex = '12';
      }

      async function doMix(base: Readonly<UserUnitInfo> | undefined, price: number): Promise<void> {
        if (!base || !picks.materials.length) {
          await alertDialog(root, 'Select a base unit and at least one material.', { signal });
          return;
        }
        if (price > Number(store.get('team').zel ?? 0)) {
          await alertDialog(root, 'Not enough Zel.', { signal });
          return;
        }
        if (!await confirmDialog(root, `Fuse ${picks.materials.length} unit(s) for ${price} Zel?`, { signal })) return;
        const usedUnitIds = picks.materials.flatMap(id => unitOf(id)?.unit_id ?? []);
        try {
          await units.fuse({
            units: [{ user_unit_id: Number(picks.baseId), role: '1' }, ...picks.materials.map(id => ({ user_unit_id: Number(id), role: '2' }))],
            zel_cost_list: [{ cost: price }],
          });
        } catch (e) {
          console.warn('fusion', e);
          await alertDialog(root, 'The fusion could not be completed.', { signal });
          return;
        }
        const outcome: FusionOutcome = {
          before: base, baseId: picks.baseId!, materials: usedUnitIds, mst, pattern: expPattern(),
          toResult: () => void router.replace(() => fusionResultScene(store, progression, outcome)),
          done: () => void router.pop(),
        };
        picks.materials = [];
        draw();
        await router.push(() => fusionPlayScene(store, progression, outcome));
      }

      draw();
      onDispose(store.subscribe('units', draw));
      onDispose(store.subscribe('team', draw));
      await sceneHeader(ctx, store, progression);
      void baseSelectLayout; void elemSelectLayout;
    },
  };
}

/** Base / material picker (UnitMixBaseSelect, UnitMixElemSelect). Materials are toggled, then OK. */
export function fusionPickScene(
  store: Store, progression: HeaderProgression, mode: 'base' | 'material', selected: string[], baseId: string | null, done: (ids: string[]) => void,
): Scene {
  const chosen = [...selected];
  return {
    assets: pickAssets,
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal } = ctx;
      const layoutName = mode === 'base' ? baseSelectLayout : elemSelectLayout;
      const [layout, rows] = await Promise.all([Layout.load(layoutName, 'body'), loadTable<FusionMst>('F_UNIT_MST', 'UnitMst')]);
      signal.throwIfAborted();
      const ui = bindLayout(layout, root);
      const mst = new Map(rows.map(u => [u.id, u]));
      img(root, fusionBackground, { x: 0, y: 0, w: 320, h: 568 });
      subHeader(root, mode === 'base' ? 'Select Base Unit' : 'Select Materials', () => void router.pop());
      const favs = favoriteIds(store);
      const inSquad = squadMembers(store);
      const list = [...store.get('units').values()].filter(u => mode === 'base' || String(u.user_unit_id) !== baseId);
      const cell = ui.box('unit_thum');
      scrollList(root, { x: 0, y: cell.y - 4, w: 320, h: (mode === 'base' ? 470 : 430) - cell.y }, list, (unit, _, box) => {
        const id = String(unit.user_unit_id);
        const m = mst.get(unit.unit_id);
        const icon = unitIcon(undefined, { ...box, h: cell.h }, {
          unitId: unit.unit_id, rarity: m?.rarity, element: Math.max(1, Number(m?.element ?? 1)), level: unit.unit_lvl,
        });
        icon.title = m?.unit_name ?? '';
        icon.setAttribute('role', 'button');
        icon.style.cursor = 'pointer';
        const ok = mode === 'base' || canBeMaterial(id, baseId, favs, inSquad);
        const at = chosen.indexOf(id);
        if (!ok) icon.style.filter = 'brightness(0.45)';
        if (at >= 0) textLabel(icon, { x: 0, y: 2, w: box.w - 3, h: 12 }, String(at + 1), { size: 10, align: 'right', color: '#ffe060' });
        icon.onclick = () => {
          if (!ok) return;
          if (mode === 'base') { done([id]); void router.pop(); return; }
          const i = chosen.indexOf(id);
          if (i >= 0) chosen.splice(i, 1);
          else if (chosen.length < MAX_MATERIALS) chosen.push(id);
          void router.replace(() => fusionPickScene(store, progression, mode, chosen, baseId, done));
        };
        return icon;
      }, { cols: 5, pitchX: 60, pitchY: cell.h + 12, x0: cell.x, y0: 4, cellW: cell.w, cellH: cell.h + 8 });
      if (mode === 'material') {
        const ok = ui.box('ok_btn');
        artButton(root, ok, DIALOG_ART.ok, () => { done(chosen); void router.pop(); });
      }
      textLabel(root, ui.box('unit_num'), `${chosen.length}/${MAX_MATERIALS}`, { size: 11, align: 'right' });
      await sceneHeader(ctx, store, progression);
    },
  };
}
