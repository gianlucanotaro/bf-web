// Evolution play + result (UnitEvoPlayScene @0x1bf48b0 / layout_unit_evo_play.csv). Simplified: the base
// stands with the materials fading out, then the evolved unit takes its place and its stats are shown.
import { music } from '../../audio/catalog.ts';
import type { UserUnitInfo } from '../../api/generated.ts';
import type { Store } from '../../game/store.ts';
import { sceneHeader } from '../../ui/chrome.ts';
import type { HeaderProgression } from '../../ui/chromeModel.ts';
import { img, sprite } from '../../ui/img.ts';
import { Layout } from '../../ui/layout.ts';
import type { Scene } from '../../ui/scene.ts';
import { unitView } from '../../ui/unitView.ts';
import { bindLayout } from '../../ui/widgets/bind.ts';
import { artButton } from '../../ui/widgets/button.ts';
import { DIALOG_ART } from '../../ui/widgets/dialog.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { evoBackground, platform, playAssets, playLayout } from './assets.ts';
import type { EvoUnitMst } from './scene.ts';

export interface EvolutionOutcome {
  before: Readonly<UserUnitInfo>;
  afterMstId: number;
  materials: readonly number[];
  mst: ReadonlyMap<number, EvoUnitMst>;
  done(): void;
}

const CAPTIONS = 'party_edit/party_status_char.png';
const ROW = { lv: 1, hp: 3, atk: 4, def: 5, rec: 6 } as const;

export function evolutionPlayScene(store: Store, progression: HeaderProgression, o: EvolutionOutcome): Scene {
  return {
    assets: playAssets,
    bgm: music.home,
    async mount(ctx) {
      const { root, signal } = ctx;
      const layout = await Layout.load(playLayout, 'body');
      signal.throwIfAborted();
      const ui = bindLayout(layout, root);
      img(root, evoBackground, { x: 0, y: 0, w: 320, h: 568 });
      // The evolved unit replaces the base row in the cache; find it by the new species.
      const evolved = [...store.get('units').values()].find(u => u.unit_id === o.afterMstId && u.user_unit_id === o.before.user_unit_id)
        ?? [...store.get('units').values()].find(u => u.unit_id === o.afterMstId);
      const after = o.mst.get(o.afterMstId);

      const stand = (unitId: number, boxId: string, fadeOut: boolean, fadeIn = false) => {
        const b = ui.box(boxId);
        img(root, platform, { x: b.x + (b.w - 97) / 2, y: b.y + b.h - 52, w: 97, h: 52 });
        const view = unitView(unitId, { w: 100, h: 90, scale: 1.1, signal });
        Object.assign(view.style, { position: 'absolute', left: `${b.x + (b.w - 100) / 2}px`, top: `${b.y + b.h - 26 - 82}px`, pointerEvents: 'none', transition: 'opacity 1.4s ease 0.6s' });
        if (fadeIn) view.style.opacity = '0';
        root.appendChild(view);
        requestAnimationFrame(() => requestAnimationFrame(() => { if (fadeOut) view.style.opacity = '0'; if (fadeIn) view.style.opacity = '1'; }));
      };
      stand(o.before.unit_id, 'base_unit', true);
      stand(o.afterMstId, 'base_unit', false, true);
      o.materials.slice(0, 5).forEach((id, i) => stand(id, `elem_unit${i}`, true));

      const rows: [keyof typeof ROW, string, string][] = [
        ['lv', 'lv_label', 'now_lv'], ['hp', 'hp_label', 'now_hp'], ['def', 'def_label', 'now_def'],
        ['atk', 'atk_label', 'now_atk'], ['rec', 'heal_label', 'now_heal'],
      ];
      const value = (k: keyof typeof ROW) => {
        if (evolved) {
          return { lv: evolved.unit_lvl, hp: evolved.base_hp + evolved.add_hp, atk: evolved.base_atk + evolved.add_atk, def: evolved.base_def + evolved.add_def, rec: evolved.base_rec + evolved.add_rec }[k];
        }
        return { lv: 1, hp: after?.min_hp ?? 0, atk: after?.min_atk ?? 0, def: after?.min_def ?? 0, rec: after?.min_rec ?? 0 }[k];
      };
      for (const [k, cap, now] of rows) {
        const c = ui.box(cap);
        sprite(root, CAPTIONS, { x: 0, y: ROW[k] * 30, w: 92, h: 30 }, { x: c.x, y: c.y + 1, w: 28, h: 10 });
        textLabel(root, ui.box(now), String(value(k)), { size: 9, align: 'right' });
      }
      textLabel(root, { x: 0, y: 112, w: 320, h: 24 }, `${after?.unit_name ?? ''}`, { size: 14, align: 'center', color: '#ffe060' });
      artButton(root, { x: 109, y: 468, w: 102, h: 42 }, DIALOG_ART.ok, () => o.done());
      await sceneHeader(ctx, store, progression);
    },
  };
}
