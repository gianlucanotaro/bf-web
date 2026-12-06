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
import { el } from '../../ui/stage.ts';
import { se } from '../../audio/cues.ts';
import { unitView } from '../../ui/unitView.ts';
import { loadClip, samCanvas, type SamClip } from '../summon/sam.ts';
import { bindLayout } from '../../ui/widgets/bind.ts';
import { artButton } from '../../ui/widgets/button.ts';
import { DIALOG_ART } from '../../ui/widgets/dialog.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { evoBackground, playAssets, playLayout } from './assets.ts';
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

      // Original sequence (UnitEvoPlayScene::updateEvent @0x1bf5a7c): the evolution circle opens under the base
      // (ConvEvolutionCircleSet), the materials gather into it, Evolution.sam bursts and the evolved unit
      // takes the base's place. Every clip is optional: if one fails to load the scene still completes.
      const bb = ui.box('base_unit');
      const cx = bb.x + bb.w / 2, cy = bb.y + bb.h - 26;
      const back = samCanvas(root, { x: 0, y: 0, w: 320, h: 568 }, signal);
      const clips = new Map<string, SamClip>();
      await Promise.all(['ConvEvolutionCircleSet', 'ConvEvolutionCircleSetAdd', 'Evolution', 'EvolutionAdd', 'EvolutionCircleGensoAddBack', 'EvolutionCircleGensoAddFront'].map(async n => {
        try { clips.set(n, await loadClip(n, signal)); } catch (e) { console.warn('evolution effect', n, e); }
      }));
      signal.throwIfAborted();
      const standing = (unitId: number, boxId: string, fade = false) => {
        const b = ui.box(boxId);
        const view = unitView(unitId, { w: 100, h: 90, scale: 1.1, signal });
        const left = b.x + (b.w - 100) / 2, top = b.y + b.h - 26 - 82;
        Object.assign(view.style, { position: 'absolute', left: `${left}px`, top: `${top}px`, pointerEvents: 'none', transition: 'opacity 0.9s ease, transform 1.2s ease-in' });
        if (fade) view.style.opacity = '0';
        root.appendChild(view);
        return { view, left, top };
      };
      const baseBefore = standing(o.before.unit_id, 'base_unit');
      const baseAfter = standing(o.afterMstId, 'base_unit', true);
      const mats = o.materials.slice(0, 5).map((id, i) => standing(id, `elem_unit${i}`));
      const front = samCanvas(root, { x: 0, y: 0, w: 320, h: 568 }, signal);

      const status = el('div', { x: 0, y: 0, w: 320, h: 568 }, root);
      status.style.opacity = '0';
      status.style.transition = 'opacity 0.6s';
      status.style.pointerEvents = 'none';
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        baseBefore.view.style.opacity = '0';
        baseAfter.view.style.opacity = '1';
        for (const m of mats) m.view.style.opacity = '0';
        status.style.opacity = '1';
        status.style.pointerEvents = 'auto';
      };
      const sleep = (ms: number) => new Promise<void>(r => { const t = setTimeout(r, ms); signal.addEventListener('abort', () => { clearTimeout(t); r(); }, { once: true }); });
      void (async () => {
        const circle = clips.get('ConvEvolutionCircleSet'), circleAdd = clips.get('ConvEvolutionCircleSetAdd');
        if (circle) back.play(circle, { cx, cy, hold: true });
        if (circleAdd) back.play(circleAdd, { cx, cy, hold: true, blend: 'additive', z: 1 });
        await sleep(1300);
        if (finished) return;
        for (const m of mats) Object.assign(m.view.style, { transform: `translate(${cx - 50 - m.left}px, ${cy - 82 - m.top}px) scale(0.3)`, opacity: '0' });
        await sleep(1400);
        if (finished) return;
        const burst = clips.get('Evolution'), burstAdd = clips.get('EvolutionAdd');
        if (burst) front.play(burst, { cx, cy: cy - 30 });
        if (burstAdd) front.play(burstAdd, { cx, cy: cy - 30, blend: 'additive', z: 1 });
        se('evolution');
        await sleep(900);
        baseBefore.view.style.opacity = '0';
        baseAfter.view.style.opacity = '1';
        // evoEndCircle: the finishing circle behind and in front of the evolved unit.
        const genBack = clips.get('EvolutionCircleGensoAddBack'), genFront = clips.get('EvolutionCircleGensoAddFront');
        if (genBack) back.play(genBack, { cx, cy, blend: 'additive', z: 2 });
        if (genFront) front.play(genFront, { cx, cy, blend: 'additive', z: 2 });
        await sleep(1600);
        finish();
      })();
      // Tap to skip to the end state.
      const skip = el('div', { x: 0, y: 0, w: 320, h: 568, zIndex: '8' }, root);
      skip.setAttribute('aria-label', 'Skip');
      skip.onclick = () => { finish(); skip.remove(); };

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
        sprite(status, CAPTIONS, { x: 0, y: ROW[k] * 30, w: 92, h: 30 }, { x: c.x, y: c.y + 1, w: 28, h: 10 });
        textLabel(status, ui.box(now), String(value(k)), { size: 9, align: 'right' });
      }
      textLabel(status, ui.box('cost_label'), 'Cost', { size: 9 });
      textLabel(status, ui.box('now_cost'), String(after?.cost ?? ''), { size: 9, align: 'right' });
      textLabel(status, { x: 0, y: 112, w: 320, h: 24 }, `${after?.unit_name ?? ''}`, { size: 14, align: 'center', color: '#ffe060' });
      artButton(status, { x: 109, y: 468, w: 102, h: 42 }, DIALOG_ART.ok, () => o.done());
      await sceneHeader(ctx, store, progression);
    },
  };
}
