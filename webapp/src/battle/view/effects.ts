// The original's battle popups and cut-ins as .sam clips (work/re/BATTLE_UI_SPEC.md):
//   Critical(.Add)            "CRITICAL!!" over a target that took a critical hit
//   Spark / SparkCritical(+Add)  "SPARK!!" when a hit lands inside the spark window (DamageList::setSparkEffect)
//   BattleAttBetterIcon / BattleAttWorseIcon  the element advantage / disadvantage arrow
//   Guard(.Add)               "GUARD" on a unit that guards
//   BraveBurstCutin(+Add)     the band that sweeps across the field while a Brave Burst starts
// Every clip is optional: a missing or broken one is skipped and the battle goes on.
import { loadClip, samCanvas, type SamCanvas, type SamClip } from '../../screens/summon/sam.ts';
import { el, STAGE_H } from '../../ui/stage.ts';
import { contentUrl } from '../../gfx/assets.ts';

const NAMES = [
  'Critical', 'CriticalAdd', 'Spark', 'SparkAdd', 'SparkCritical', 'SparkCriticalAdd',
  'BattleAttBetterIcon', 'BattleAttWorseIcon', 'Guard', 'GuardAdd', 'BraveBurstCutin', 'BraveBurstCutinAdd', 'Immune',
] as const;
type Name = typeof NAMES[number];

export class BattleFx {
  private readonly canvas: SamCanvas;
  private readonly clips = new Map<Name, SamClip>();
  private readonly ready: Promise<void>;

  constructor(private readonly root: HTMLElement, private readonly signal: AbortSignal) {
    this.canvas = samCanvas(root, { x: 0, y: 0, w: 320, h: STAGE_H }, signal);
    this.canvas.el.style.zIndex = '6';
    this.ready = Promise.all(NAMES.map(async n => {
      try { this.clips.set(n, await loadClip(n, signal)); } catch { /* optional */ }
    })).then(() => undefined);
  }

  private async show(base: Name, add: Name | undefined, cx: number, cy: number): Promise<void> {
    await this.ready;
    if (this.signal.aborted) return;
    const clip = this.clips.get(base);
    const light = add && this.clips.get(add);
    const main = clip ? this.canvas.play(clip, { cx, cy }) : undefined;
    if (light) this.canvas.play(light, { cx, cy, blend: 'additive', z: 1 });
    await main?.done;
  }

  critical(cx: number, cy: number) { return this.show('Critical', 'CriticalAdd', cx, cy); }
  spark(cx: number, cy: number, crit: boolean) { return this.show(crit ? 'SparkCritical' : 'Spark', crit ? 'SparkCriticalAdd' : 'SparkAdd', cx, cy); }
  advantage(cx: number, cy: number, better: boolean) { return this.show(better ? 'BattleAttBetterIcon' : 'BattleAttWorseIcon', undefined, cx, cy); }
  guard(cx: number, cy: number) { return this.show('Guard', 'GuardAdd', cx, cy); }
  immune(cx: number, cy: number) { return this.show('Immune', undefined, cx, cy); }

  /**
   * Brave Burst cut-in (BattleSkillCutinScene): the band sweeps across the field, the unit's full art slides
   * through it and the burst name sits under it. Resolves when it has finished.
   */
  async burstCutin(unitId: number, name: string): Promise<void> {
    await this.ready;
    if (this.signal.aborted) return;
    const cy = 138;
    // Stacking: dim (5) < the band's canvas (6) < the unit art and the name (7).
    const dimLayer = el('div', { x: 0, y: 0, w: 320, h: STAGE_H, zIndex: '5', pointerEvents: 'none' }, this.root);
    const layer = el('div', { x: 0, y: 0, w: 320, h: STAGE_H, zIndex: '7', pointerEvents: 'none' }, this.root);
    const dim = el('div', { x: 0, y: 0, w: 320, h: STAGE_H, background: 'rgba(0,0,0,0.45)', opacity: '0', transition: 'opacity 0.15s' }, dimLayer);
    requestAnimationFrame(() => { dim.style.opacity = '1'; });
    const art = el('img', { x: -150, y: cy - 118, w: 337, h: 263, transition: 'transform 0.55s cubic-bezier(0.2,0.8,0.2,1)' }, layer);
    art.src = contentUrl(`unit/img/unit_ills_full_${unitId}.png`);
    art.draggable = false;
    requestAnimationFrame(() => requestAnimationFrame(() => { art.style.transform = 'translateX(190px)'; }));
    const label = el('div', { x: 0, y: cy + 52, w: 320, h: 22, textAlign: 'center', fontSize: '15px', opacity: '0', transition: 'opacity 0.3s 0.25s' }, layer);
    label.className = 'label';
    label.textContent = name;
    requestAnimationFrame(() => { label.style.opacity = '1'; });
    const band = this.clips.get('BraveBurstCutin');
    const add = this.clips.get('BraveBurstCutinAdd');
    const playing = band ? this.canvas.play(band, { cx: 160, cy, z: 3 }) : undefined;
    if (add) this.canvas.play(add, { cx: 160, cy, z: 4, blend: 'additive' });
    await Promise.race([playing?.done ?? Promise.resolve(), new Promise<void>(r => setTimeout(r, 1400))]);
    await new Promise<void>(r => setTimeout(r, 250));
    layer.remove();
    dimLayer.remove();
  }
}
