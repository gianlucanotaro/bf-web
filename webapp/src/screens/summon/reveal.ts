// Summon reveal (GachaActionScene → gacha effect scripts → UnitDetailCommentScene).
// Evidence: work/re/SUMMON_SPEC.md#ui-evidence.
//
// The server picks a GachaEffectMst row per award (ope_user_unit.gacha_effect_id). Its three
// content/gacha/*.txt scripts drive the original ScriptEngine: effect_before shows the closed
// gate (door_appear, e.g. GachaGateClose3.sam) and the Touch.sam prompt until a tap,
// effect (optional) swaps the gate colour (GachaGateChange*.sam), effect_after opens it
// (GachaGateOpen*.sam with GachaGateOpenAdd.sam) and starts particle lights. Then
// UnitDetailCommentScene::setUnitInfo @0x1bb626c shows the unit over an end circle
// (GachaEndCircle*.sam) with a "get" SAM (GachaGet / GachaReaGet / GachaGekiRea) and a Skip
// plate. Multi-pulls reveal the final award (architecture §5); the results list every award.
// Any failure to load or play falls back to the result list.
import type { GachaEffectMst, GachaInfoMst } from '../../api/generated.ts';
import { loadTable } from '../../data/tables.ts';
import { assets } from '../../gfx/assets.ts';
import type { SummonResult } from '../../game/services/summon.ts';
import { img, stars } from '../../ui/img.ts';
import { contentUrl } from '../../ui/paths.ts';
import type { Scene } from '../../ui/scene.ts';
import { el } from '../../ui/stage.ts';
import { artButton, PLATE } from '../../ui/widgets/button.ts';
import { textLabel } from '../../ui/widgets/label.ts';
import { openSummonResult } from '../routes.ts';
import { plate, revealAssets, revealMusic, skipLabel } from './assets.ts';
import { effectFor, isScriptName, revealPlan, scriptToStage, unitGetSams, type ScriptSam } from './model.ts';
import { loadClip, samCanvas, type Playing, type SamClip } from './sam.ts';

interface UnitMstRow { id: number; unit_name: string; rarity: number; summon_image_pos?: unknown }

/** The touch prompt position from gWait*.txt (touch_prompt:160:173:Touch.sam). */
const TOUCH = scriptToStage(160, 173);
/** Clips with a tall-screen _iph5 variant in content/sam/. */
const TALL = new Set(['GachaGateOpenAdd']);
/** UnitDetailCommentScene centres the end circle on the script gate position. */
const CENTRE = scriptToStage(160, 240);

async function scriptText(name: string, signal: AbortSignal): Promise<string> {
  if (!name) return '';
  if (!isScriptName(name)) throw new Error('Unsupported gacha script name');
  const scope = assets.scope(signal);
  try {
    return await scope.text(contentUrl(`gacha/${encodeURIComponent(name)}`));
  } finally {
    scope.release();
  }
}

export function summonRevealScene(
  gate: GachaInfoMst, result: SummonResult, effects: () => readonly GachaEffectMst[],
): Scene {
  return {
    assets: revealAssets,
    bgm: revealMusic,
    async mount({ root, router, signal }) {
      el('div', { x: 0, y: 0, w: 320, h: 568, background: '#000' }, root);
      let finished = false;
      const toResults = () => {
        if (finished || signal.aborted) return;
        finished = true;
        void openSummonResult(router, gate, result);
      };
      const back = samCanvas(root, { x: 0, y: 0, w: 320, h: 568 }, signal);
      const unitLayer = el('div', { x: 0, y: 0, w: 320, h: 568, pointerEvents: 'none' }, root);
      const front = samCanvas(root, { x: 0, y: 0, w: 320, h: 568 }, signal);

      // Taps anywhere advance the script (MSGWAIT); the Skip plate jumps to the results.
      let tapped: (() => void) | undefined;
      root.addEventListener('pointerup', () => { const t = tapped; tapped = undefined; t?.(); }, { signal });
      const tap = () => new Promise<void>(resolve => { tapped = resolve; });
      const skip = artButton(root, { x: 109, y: 500, ...PLATE.subM }, {
        base: plate, label: skipLabel, size: PLATE.subM, text: 'Skip',
      }, () => toResults());
      skip.el.style.zIndex = '5';
      skip.el.addEventListener('pointerup', event => event.stopPropagation());

      const award = result.reveal;
      if (!award) {
        queueMicrotask(toResults);
        return;
      }
      // The router shows the scene once mount resolves; the reveal then runs on its own.
      void (async () => {
        try {
          const effect = effectFor(effects(), award.operation.gacha_effect_id);
          if (!effect) throw new Error('Unknown gacha effect');
          const [before, change, after, units] = await Promise.all([
            scriptText(effect.effect_before, signal),
            scriptText(effect.effect, signal),
            scriptText(effect.effect_after, signal),
            loadTable<UnitMstRow>('F_UNIT_MST', 'UnitMst'),
          ]);
          const plan = revealPlan({ before, change, after });
          if (!plan.wait.length || !plan.open.length) throw new Error('Gacha script without a gate');
          const unitId = award.unit?.unit_id;
          const mst = units.find(unit => unit.id === unitId);
          if (!unitId || !mst) throw new Error('Unknown summoned unit');
          const get = unitGetSams(mst.rarity);
          const names = new Set<string>(['Touch', get.circle, `${get.circle}Add`, get.get, `${get.get}Add`]);
          for (const sam of [...plan.wait, ...plan.change, ...plan.open]) {
            names.add(sam.sam);
            if (sam.add) names.add(sam.add);
          }
          const clips = new Map<string, SamClip>();
          await Promise.all([...names].map(async name => {
            // The tall (568pt) screen uses the _iph5 variant where one exists
            // (GachaGateOpenAdd_iph5.sam has 640x1136 bounds). Additive companions are optional;
            // every other clip is required.
            const clip = await (TALL.has(name) ? loadClip(`${name}_iph5`, signal) : Promise.reject(new Error('no variant')))
              .catch(() => loadClip(name, signal))
              .catch(error => {
                if (name.endsWith('Add')) return undefined;
                throw error;
              });
            if (clip) clips.set(name, clip);
          }));
          signal.throwIfAborted();

            const placeDoor = (sam: ScriptSam, mode: 'loop' | 'once' | 'hold'): Playing[] => {
            const at = scriptToStage(sam.x, sam.y);
            const playing: Playing[] = [];
            const play = (clip: SamClip, extra: { blend?: 'additive'; z?: number }) => (mode === 'loop'
              ? back.playThenLoop(clip, { cx: at.x, cy: at.y, ...extra })
              : back.play(clip, { cx: at.x, cy: at.y, section: 'start', hold: mode === 'hold', ...extra }));
            playing.push(play(clips.get(sam.sam)!, {}));
            const add = sam.add ? clips.get(sam.add) : undefined;
            if (add) playing.push(play(add, { blend: 'additive', z: 1 }));
            return playing;
          };
          const stopAll = (list: Playing[]) => { for (const p of list) p.stop(); };
          const waitForTouch = async () => {
            const prompt = front.playThenLoop(clips.get('Touch')!, { cx: TOUCH.x, cy: TOUCH.y, z: 2 });
            await tap();
            prompt.stop();
          };

          // effect_before: the closed gate appears (PLAYWAIT 1), then the touch prompt.
          let doors = plan.wait.flatMap(sam => placeDoor(sam, 'loop'));
          await Promise.race([new Promise(r => setTimeout(r, 1000)), tap()]);
          await waitForTouch();
          // effect: the gate changes colour, then waits for another touch.
          if (plan.change.length) {
            stopAll(doors);
            // The changed gate stays on its last frame until the next touch (door_change is
            // removed only after MSGWAIT in gChange*.txt).
            doors = plan.change.flatMap(sam => placeDoor(sam, 'hold'));
            await Promise.all(doors.map(p => p.done));
            await waitForTouch();
          }
          // effect_after: the gate opens.
          stopAll(doors);
          const opening = plan.open.flatMap(sam => placeDoor(sam, 'once'));
          await Promise.all(opening.map(p => p.done));
          signal.throwIfAborted();

          // The unit: end circle behind, full art, "get" letters in front.
          back.playThenLoop(clips.get(get.circle)!, { cx: CENTRE.x, cy: CENTRE.y });
          const circleAdd = clips.get(`${get.circle}Add`);
          if (circleAdd) back.playThenLoop(circleAdd, { cx: CENTRE.x, cy: CENTRE.y, blend: 'additive', z: 1 });
          const [px = 128, py = 356, pw = 337, ph = 263] = String(mst.summon_image_pos ?? '').split(',').map(Number)
            .map(v => (Number.isFinite(v) ? v : undefined)) as (number | undefined)[];
          const art = img(unitLayer, `unit/img/unit_ills_full_${unitId}.png`, { x: px / 2, y: py / 2 + 44, w: pw / 2, h: ph / 2 });
          art.animate([{ opacity: 0, transform: 'scale(1.15)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 450, easing: 'ease-out' });
          front.playThenLoop(clips.get(get.get)!, { cx: CENTRE.x, cy: CENTRE.y });
          const getAdd = clips.get(`${get.get}Add`);
          if (getAdd) front.playThenLoop(getAdd, { cx: CENTRE.x, cy: CENTRE.y, blend: 'additive', z: 1 });
          const name = el('div', { x: 20, y: 432, w: 280, h: 48 }, unitLayer);
          textLabel(name, { x: 0, y: 0, w: 280, h: 22 }, mst.unit_name, { size: 15, align: 'center' });
          stars(name, Math.max(1, mst.rarity), { x: 140 - Math.max(1, mst.rarity) * 6.5, y: 24 }, 14);
          await tap();
          toResults();
        } catch (error) {
          if (signal.aborted) return;
          console.warn('Summon reveal fell back to the results', error);
          toResults();
        }
      })();
    },
  };
}
