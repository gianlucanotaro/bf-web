// Summon results (GachaSummaryScene, layout_gacha_results.csv; work/re/SUMMON_SPEC.md#ui-evidence):
// initialize @0x169a304 lists every unit of the pull (setUnitList @0x169a748 places unit_thum
// icons) with a continue plate (sub_m_btn + unit_continue_btn_label) at done_btn.
// touchBegan @0x169aeac returns to the gate (changeStepScene). Every ope_user_unit row is shown,
// in server order; names under the icons are our addition.
import { music } from '../../audio/catalog.ts';
import type { GachaInfoMst } from '../../api/generated.ts';
import { loadTable } from '../../data/tables.ts';
import type { SummonResult } from '../../game/services/summon.ts';
import type { Store } from '../../game/store.ts';
import { sceneHeader, subHeader } from '../../ui/chrome.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { img, windowFrame } from '../../ui/img.ts';
import { Layout } from '../../ui/layout.ts';
import type { Scene } from '../../ui/scene.ts';
import { el } from '../../ui/stage.ts';
import { artButton, PLATE } from '../../ui/widgets/button.ts';
import { unitIcon } from '../../ui/widgets/icon.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { scrollList } from '../../ui/widgets/list.ts';
import { footerWith } from '../home.ts';
import { openUnitDetail } from '../routes.ts';
import { continueLabel, menuBackground, plate, resultAssets, resultLayout } from './assets.ts';

interface UnitMstRow { id: number; unit_name: string; rarity: number; element?: number }

export function summonResultScene(store: Store, progression: HeaderProgression, gate: GachaInfoMst, result: SummonResult): Scene {
  return {
    assets: resultAssets,
    bgm: music.home,
    async mount(ctx) {
      const { root, router, signal } = ctx;
      const [layout, units] = await Promise.all([
        Layout.load(resultLayout, 'body'),
        loadTable<UnitMstRow>('F_UNIT_MST', 'UnitMst'),
      ]);
      signal.throwIfAborted();
      const mst = new Map(units.map(unit => [unit.id, unit]));
      img(root, menuBackground, { x: 0, y: 0, w: 320, h: 568 });
      subHeader(root, 'Summon', () => void router.pop());

      const cell = layout.get('unit_thum');
      const done = layout.get('done_btn');
      windowFrame(root, { x: 8, y: cell.y - 12, w: 304, h: done.y - cell.y + 4 });
      const rows = result.awards.map(award => ({ award, unit: award.unit, mst: award.unit ? mst.get(award.unit.unit_id) : undefined }));
      const list = scrollList(root, { x: 0, y: cell.y - 2, w: 320, h: done.y - cell.y - 14 }, rows, ({ unit, mst: m }, _, box) => {
        const holder = el('div', { ...box });
        if (unit) {
          unitIcon(holder, { x: 0, y: 2, w: cell.w, h: cell.h }, {
            unitId: unit.unit_id, rarity: m?.rarity, element: Math.max(1, Number(m?.element ?? 1)),
          }).title = m?.unit_name ?? '';
          holder.setAttribute('role', 'button');
          holder.style.cursor = 'pointer';
          holder.onclick = () => void openUnitDetail(router, String(unit.user_unit_id));
        }
        textLabel(holder, { x: -4, y: cell.h + 4, w: cell.w + 8, h: 10 }, m?.unit_name ?? 'Unit', { size: 7, align: 'center' });
        return holder;
      }, { cols: 5, pitchX: 60, pitchY: cell.h + 22, x0: cell.x, y0: 2, cellW: cell.w, cellH: cell.h + 20 });
      list.el.setAttribute('aria-label', `Units summoned from ${gate.name}`);
      const ok = artButton(root, { x: done.x, y: done.y, w: done.w, h: done.h }, {
        base: plate, label: continueLabel, size: PLATE.subM, text: 'Continue',
      }, () => router.pop());
      ok.el.style.zIndex = '2';
      await Promise.all([sceneHeader(ctx, store, progression), footerWith(root, router)]);
    },
  };
}
