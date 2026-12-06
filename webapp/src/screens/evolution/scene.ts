// Evolution detail (UnitEvoDetailScene @0x1be67d8, layout_unit_evo_detail.csv; work/re/EVO_SPEC.md):
// the unit before and after on platforms, their stats in status frames, the recipe's material slots
// with have/need counts, the Zel price and the Evolve button. The logic lives in viewModel.ts.
import { music } from '../../audio/catalog.ts';
import type { UserUnitInfo } from '../../api/generated.ts';
import { loadTable } from '../../data/tables.ts';
import type { Store } from '../../game/store.ts';
import type { createUnitsService } from '../../game/services/units.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { elementMark, img, sprite } from '../../ui/img.ts';
import { Layout } from '../../ui/layout.ts';
import type { LayoutItem } from '../../ui/layoutCsv.ts';
import type { Scene } from '../../ui/scene.ts';
import { el } from '../../ui/stage.ts';
import { unitView } from '../../ui/unitView.ts';
import { bindLayout } from '../../ui/widgets/bind.ts';
import { artButton, PLATE } from '../../ui/widgets/button.ts';
import { alertDialog, confirmDialog } from '../../ui/widgets/dialog.ts';
import { unitIcon } from '../../ui/widgets/icon.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { favoriteIds, squadMembers } from '../unitSets.ts';
import { detailAssets, detailLayout, elemCap, evoBackground, evoLabel, frameArt, infoPlate, platform, possibleMark } from './assets.ts';
import { evolutionPlayScene, type EvolutionOutcome } from './play.ts';
import { buildEvoRequest, evolutionOptions, planEvolution, type UnitEvoMst } from './viewModel.ts';
import { footerWith } from '../home.ts';

export interface EvoUnitMst {
  id: number; unit_name: string; rarity: number; element?: number; cost?: number; max_lv?: number;
  min_hp?: number; min_atk?: number; min_def?: number; min_rec?: number;
}
interface ItemRow { id: number; thumbnail?: string; name?: string }

/** Caption rows of common/status_frame/status_char.png (30px at 2x): Lv.=1 HP=3 ATK=4 DEF=5 REC=6. */
const CAP = { lv: 1, hp: 3, atk: 4, def: 5, rec: 6 } as const;

function statFrame(root: HTMLElement, b: LayoutItem, row: keyof typeof CAP | 'cost', value: string): void {
  const side = 5.5;
  img(root, frameArt('m', 'l'), { x: b.x, y: b.y, w: side, h: b.h });
  img(root, frameArt('m', 'c'), { x: b.x + side, y: b.y, w: b.w - 2 * side, h: b.h });
  img(root, frameArt('m', 'r'), { x: b.x + b.w - side, y: b.y, w: side, h: b.h });
  const y = b.y + b.h / 2 - 8;
  if (row === 'cost') textLabel(root, { x: b.x + 4, y, w: 40, h: 16 }, 'Cost', { size: 9 });
  else sprite(root, 'common/status_frame/status_char.png', { x: 0, y: CAP[row] * 30, w: 92, h: 30 }, { x: b.x + 5, y, w: 46, h: 15 });
  textLabel(root, { x: b.x + 40, y, w: b.w - 46, h: 16 }, value, { size: 11, align: 'right' });
}

export function evolutionDetailScene(
  store: Store, progression: HeaderProgression, userUnitId: string, unitOps: Pick<ReturnType<typeof createUnitsService>, 'evolve'>,
): Scene {
  return {
    assets: detailAssets,
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal, onDispose } = ctx;
      const [layout, recipes, unitRows, itemRows] = await Promise.all([
        Layout.load(detailLayout, 'fit'),
        loadTable<UnitEvoMst>('F_UNIT_EVO_MST', 'UnitEvoMst'),
        loadTable<EvoUnitMst>('F_UNIT_MST', 'UnitMst'),
        loadTable<ItemRow>('F_ITEM_MST', 'ItemMst').catch(() => [] as ItemRow[]),
      ]);
      signal.throwIfAborted();
      const ui = bindLayout(layout, root);
      const mst = new Map(unitRows.map(u => [u.id, u]));
      const items = new Map(itemRows.map(i => [i.id, i]));
      img(root, evoBackground, { x: 0, y: 0, w: 320, h: 568 });
      subHeader(root, 'Evolve Unit', () => void router.pop());
      const layer = el('div', { x: 0, y: 0, w: 320, h: 568 }, root);

      function draw(): void {
        layer.replaceChildren();
        const base = store.get('units').get(userUnitId);
        if (!base) { textLabel(layer, { x: 0, y: 200, w: 320, h: 20 }, 'Unit not found', { align: 'center' }); return; }
        const row = evolutionOptions(recipes, base.unit_id)[0];
        const before = mst.get(base.unit_id);
        const after = row ? mst.get(row.evo_unit_id) : undefined;
        if (!row) { textLabel(layer, { x: 0, y: 200, w: 320, h: 20 }, 'This unit cannot evolve.', { align: 'center' }); return; }
        const plan = planEvolution({
          base, row, units: [...store.get('units').values()], warehouse: [...store.get('items').values()],
          favorites: favoriteIds(store), inSquad: squadMembers(store), team: store.get('team') as never,
          unitMst: new Map(unitRows.map(u => [u.id, { max_lv: u.max_lv }])),
        });

        const stand = (unitId: number, tableId: string) => {
          const t = ui.box(tableId);
          img(layer, platform, { x: t.x, y: t.y, w: t.w, h: t.h });
          const view = unitView(unitId, { w: 90, h: 80, scale: 1, signal });
          Object.assign(view.style, { position: 'absolute', left: `${t.x + (t.w - 90) / 2}px`, top: `${t.y + t.h / 2 - 76}px`, pointerEvents: 'none' });
          layer.appendChild(view);
        };
        stand(base.unit_id, 'unit_table_bf');
        if (after) stand(after.id, 'unit_table_af');
        textLabel(layer, ui.box('arrow'), '▶', { size: 22, align: 'center', color: '#ffe060' });

        const s = (v: number | undefined) => String(v ?? '-');
        statFrame(layer, ui.box('lv_frame_bf'), 'lv', `${base.unit_lvl}/${before?.max_lv ?? base.unit_lvl}`);
        statFrame(layer, ui.box('hp_frame_bf'), 'hp', String(base.base_hp + base.add_hp));
        statFrame(layer, ui.box('atk_frame_bf'), 'atk', String(base.base_atk + base.add_atk));
        statFrame(layer, ui.box('def_frame_bf'), 'def', String(base.base_def + base.add_def));
        statFrame(layer, ui.box('hel_frame_bf'), 'rec', String(base.base_rec + base.add_rec));
        statFrame(layer, ui.box('cost_frame_bf'), 'cost', s(before?.cost));
        statFrame(layer, ui.box('lv_frame_af'), 'lv', `1/${after?.max_lv ?? '-'}`);
        statFrame(layer, ui.box('hp_frame_af'), 'hp', s(after?.min_hp));
        statFrame(layer, ui.box('atk_frame_af'), 'atk', s(after?.min_atk));
        statFrame(layer, ui.box('def_frame_af'), 'def', s(after?.min_def));
        statFrame(layer, ui.box('hel_frame_af'), 'rec', s(after?.min_rec));
        statFrame(layer, ui.box('cost_frame_af'), 'cost', s(after?.cost));

        // Material slots: unit species as thumbnails, items as their thumbnail art; have/need under each.
        const cap = ui.box('elem_unit_cap');
        img(layer, elemCap, { x: cap.x, y: cap.y, w: cap.w / 2, h: cap.h / 2 });
        plan.slots.slice(0, 5).forEach((slot, i) => {
          const b = ui.box(`elem_unit_thum_${i + 1}`);
          const box = { x: b.x, y: b.y, w: b.w, h: b.h };
          if (slot.kind === 'unit') {
            const m = mst.get(slot.id);
            unitIcon(layer, box, { unitId: slot.id, rarity: m?.rarity, element: Math.max(1, Number(m?.element ?? 1)) });
          } else {
            const c = el('div', box, layer);
            img(c, 'common/item_frame_bg.png', { x: 0, y: 0, w: box.w, h: box.h });
            const thumb = items.get(slot.id)?.thumbnail;
            if (thumb) img(c, `item/${thumb}`, { x: 1, y: 1, w: box.w - 2, h: box.h - 2 });
          }
          const ok = slot.have >= slot.need;
          textLabel(layer, ui.box(`elem_have_cnt_${i + 1}`), `${slot.have}/${slot.need}`, { size: 9, align: 'center', color: ok ? undefined : '#ff6060' });
        });
        if (plan.possible) {
          const m = ui.box('evo_possible');
          img(layer, possibleMark, { x: m.x, y: m.y, w: m.w, h: m.h });
        }

        const info = ui.box('ope_info_frame');
        img(layer, infoPlate, { x: info.x, y: info.y, w: 320, h: 45 });
        textLabel(layer, ui.box('evo_amount_cap'), 'Zel', { size: 9, align: 'right' });
        textLabel(layer, ui.box('evo_amount'), String(row.zel), { size: 10, align: 'right', color: plan.canAfford ? undefined : '#ff4040' });
        if (!plan.possible) textLabel(layer, ui.box('system_message'), plan.reasons[0] ?? '', { size: 8, wrap: true, color: '#ff8080' });

        const btn = ui.box('evo_btn');
        artButton(layer, { x: btn.x, y: btn.y, w: btn.w, h: btn.h }, { base: '/apk/sub_m_btn', label: evoLabel, size: PLATE.subM, text: 'Evolve' }, async () => {
          if (!plan.possible) { await alertDialog(root, plan.reasons[0] ?? 'This unit cannot evolve yet.', { signal }); return; }
          if (!await confirmDialog(root, `Evolve ${before?.unit_name ?? 'this unit'} into ${after?.unit_name ?? 'its next form'}?`, { signal })) return;
          const snapshot: Readonly<UserUnitInfo> = base;
          try {
            await unitOps.evolve(buildEvoRequest(plan));
          } catch (e) {
            console.warn('evolution', e);
            await alertDialog(root, 'The evolution could not be completed.', { signal });
            return;
          }
          const outcome: EvolutionOutcome = { before: snapshot, afterMstId: row.evo_unit_id, materials: plan.materialUnitIds.length ? plan.slots.filter(s => s.kind === 'unit').map(s => s.id) : [], mst, done: () => void router.pop() };
          await router.replace(() => evolutionPlayScene(store, progression, outcome));
        });
      }

      draw();
      onDispose(store.subscribe('units', draw));
      onDispose(store.subscribe('items', draw));
      onDispose(store.subscribe('team', draw));
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  };
}

