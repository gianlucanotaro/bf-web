// Battle field canvas: unit sprites (cgg/cgs), movement to the target, hit effects
// (SAM slash or content/effect CGG 101/102), bitmap damage/heal numbers,
// BC/HC crystals flying from the hit enemy to the receiving unit, target mark, BB darkening.
import type { BattleClock } from './clock.ts';
import { type UnitAnimData, UnitAnimator, TICK_MS } from '../../gfx/unitAnimator.ts';
import { contentUrl } from '../../gfx/assets.ts';
import { loadSam } from '../../gfx/sam/textures.ts';
import type { Fighter } from '../engine.ts';
import { drawCggAt, loadCggAnim, type CggAnim } from './cggSprite.ts';
import { loadBmFont, drawText, type BmFont } from './numbers.ts';
import { battleArt, hitEffectUrls, loadImage } from './assets.ts';

export const FIELD_H = 276; // stage y where the unit panel starts (layout_battle frame1 y=465/2+44)
const ease = (t: number) => 1 - (1 - t) * (1 - t);

export interface Actor {
  f: Fighter; anim?: UnitAnimator; homeX: number; homeY: number; x: number; y: number;
  facing: 1 | -1; alpha: number; flash: number; dying: boolean;
}

interface Fx {
  update(dt: number): void;
  draw(g: CanvasRenderingContext2D, now: number): void;
  dispose?(): void;
  done: boolean;
}

// Short-layout, additive slash hit verified in work/re/SAM_SPEC.md.
const slash = '820388BattleEffectSlashHitAdd';

export class Field {
  readonly canvas: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private readonly dpr = Math.min(window.devicePixelRatio || 1, 2);
  readonly actors = new Map<string, Actor>();
  private fx: Fx[] = [];
  private slashHit?: Awaited<ReturnType<typeof loadSam>>;
  private last = performance.now();
  private dark = 0;
  private darkTarget = 0;
  targetKey?: string;
  private targetMark?: HTMLImageElement;
  private dmgFont?: BmFont;
  private healFont?: BmFont;
  private crystals: Partial<Record<'bc' | 'hc' | 'zel' | 'karma', CggAnim>> = {};

  constructor(parent: HTMLElement, private readonly clock: BattleClock) {
    const c = document.createElement('canvas');
    Object.assign(c.style, { position: 'absolute', left: '0px', top: '0px', width: '320px', height: `${FIELD_H}px` });
    c.width = 320 * this.dpr;
    c.height = FIELD_H * this.dpr;
    parent.appendChild(c);
    this.canvas = c;
    this.g = c.getContext('2d')!;
    this.g.imageSmoothingEnabled = false;
    loadBmFont('battle_damage_font').then((f) => (this.dmgFont = f)).catch(() => {});
    loadBmFont('battle_damage_font', 'battle_recover_font.png').then((f) => (this.healFont = f)).catch(() => {});
    loadImage(battleArt('battle_target_mark.png')).then((i) => (this.targetMark = i)).catch(() => {});
    const drops = { bc: 'drop_battle_crystal', hc: 'drop_heart_crystal', zel: 'drop_zel', karma: 'drop_karma' } as const;
    for (const [k, base] of Object.entries(drops) as [keyof typeof drops, string][]) loadCggAnim(base).then((a) => (this.crystals[k] = a)).catch(() => {});
    const { signal } = clock;
    signal.addEventListener('abort', () => {
      for (const effect of this.fx) effect.dispose?.();
      this.fx = [];
      this.slashHit = undefined;
    }, { once: true });
    void loadSam(contentUrl(`sam/${slash}/${slash}.sam`), signal)
      .then(animation => { if (!signal.aborted) this.slashHit = animation; })
      .catch(() => { /* retain the CGG effect */ });
    this.clock.frame(this.frame);
  }

  addActor(f: Fighter, x: number, y: number, facing: 1 | -1, animation?: UnitAnimData): Actor {
    const a: Actor = { f, x, y, homeX: x, homeY: y, facing, alpha: 1, flash: 0, dying: false };
    this.actors.set(f.key, a);
    if (animation) a.anim = new UnitAnimator(animation);
    return a;
  }

  removeEnemies() {
    for (const [k, a] of this.actors) if (a.f.side === 'enemy') this.actors.delete(k);
  }

  /** Point to aim effects/numbers at: the middle of the sprite's idle box. */
  centre(a: Actor): [number, number] {
    const b = a.anim?.bounds('idle');
    if (!b) return [a.x, a.y - 30];
    return [a.x + ((b.minX + b.maxX) / 2) * a.facing, a.y + (b.minY + b.maxY) / 2];
  }

  enemyAt(x: number, y: number): Actor | undefined {
    let best: Actor | undefined;
    let bd = 45;
    for (const a of this.actors.values()) {
      if (a.f.side !== 'enemy' || a.f.hp <= 0 || a.dying) continue;
      const [cx, cy] = this.centre(a);
      const d = Math.hypot(cx - x, cy - y);
      if (d < bd) { bd = d; best = a; }
    }
    return best;
  }

  setDark(on: boolean) { this.darkTarget = on ? 0.45 : 0; }

  async moveTo(a: Actor, x: number, y: number, ms: number) {
    if (a.anim?.has('move')) a.anim.play('move');
    const x0 = a.x, y0 = a.y;
    const t0 = performance.now();
    while (!this.clock.signal.aborted) {
      const t = Math.min(1, (performance.now() - t0) / ms);
      a.x = x0 + (x - x0) * ease(t);
      a.y = y0 + (y - y0) * ease(t);
      if (t >= 1) break;
      await this.clock.nextFrame();
    }
  }

  /** Play an animation once; resolves when it ends (or after `capMs`). Returns its start time. */
  playOnce(a: Actor, name: 'atk' | 'skill', capMs = 2500): { start: number; done: Promise<void> } {
    const start = performance.now();
    if (!a.anim) return { start, done: this.clock.sleep(400) };
    const an = a.anim;
    const done = new Promise<void>((res) => {
      const { signal } = this.clock;
      const finish = () => {
        cancelTimeout();
        signal.removeEventListener('abort', finish);
        res();
      };
      const cancelTimeout = this.clock.timeout(finish, Math.min(capMs, an.durationMs(name) + 50));
      signal.addEventListener('abort', finish, { once: true });
      an.play(an.has(name) ? name : 'atk', { loop: false, onEnd: finish });
    });
    return { start, done };
  }

  idle(a: Actor) { a.anim?.play('idle'); }

  /**
   * SAM slash for an ordinary hit. The CGG fallback uses 102 for a normal hit, 101 for the large
   * one for critical / Brave Burst hits. (UnitMst.effect_frame ids are not hit-effect ids: 121 is an
   * ice-crystal particle; see BATTLE_UI_SPEC.md.)
   */
  async hitEffect(target: Actor, big = false) {
    const [cx, cy] = this.centre(target);
    const x = cx + (Math.random() * 14 - 7), y = cy + (Math.random() * 14 - 7);
    if (this.clock.signal.aborted) return;
    if (!big && this.slashHit) {
      try {
        // The source stage is 640 px square. Place its center on the target.
        const player = this.slashHit.play({
          startMs: performance.now(), x: x - 160, y: y - 160,
          scale: 0.5, blend: 'additive', section: 'start',
        });
        const effect: Fx = {
          done: false,
          update: () => {},
          dispose: player.dispose,
          draw: (g, now) => {
            try {
              effect.done = !player.draw(g, now);
            } catch {
              effect.done = true;
              this.slashHit = undefined;
              void this.cggHit(x, y, big);
            }
          },
        };
        this.fx.push(effect);
        return;
      } catch {
        this.slashHit = undefined;
      }
    }
    await this.cggHit(x, y, big);
  }

  private async cggHit(x: number, y: number, big: boolean) {
    try {
      const id = big ? '101' : '102';
      const anim = await loadCggAnim(`effect_${id}`, hitEffectUrls(id));
      if (this.clock.signal.aborted) return;
      let t = 0;
      const fx: Fx = { done: false, update: (dt) => { t += dt; }, draw: (g) => { fx.done = !drawCggAt(g, anim, t, x, y, big ? 0.7 : 0.6); } };
      this.fx.push(fx);
    } catch { /* no effect art */ }
  }

  /** Bitmap number rising from the target. */
  popNumber(target: Actor, value: number, kind: 'dmg' | 'heal', delayIdx = 0) {
    const [cx, cy] = this.centre(target);
    const x = cx + (Math.random() * 16 - 8), y0 = cy - 10 - delayIdx * 4;
    let t = 0;
    const fx: Fx = {
      done: false,
      update: (dt) => { t += dt; if (t > 900) fx.done = true; },
      draw: (g) => {
        const f = kind === 'heal' ? this.healFont : this.dmgFont;
        if (!f) return;
        // Pop: quick rise with a bounce, hold, fade (BattleUnit damage label).
        const rise = t < 150 ? (t / 150) * 14 : 14 - Math.min(4, (t - 150) / 40);
        g.save();
        g.globalAlpha = t > 650 ? Math.max(0, 1 - (t - 650) / 250) : 1;
        drawText(g, f, String(value), x, y0 - rise, 0.5, 'center');
        g.restore();
      },
    };
    this.fx.push(fx);
  }

  /** Crystal arcing from one point to another; resolves on arrival. */
  flyCrystal(kind: 'bc' | 'hc' | 'zel' | 'karma', from: Actor, to: Actor | [number, number]): Promise<void> {
    const [x0, y0] = this.centre(from);
    const [x1, y1] = Array.isArray(to) ? to : this.centre(to);
    const dx = (Math.random() - 0.5) * 40;
    const dur = 650 + Math.random() * 150;
    const pause = 200 + Math.random() * 150; // drops bounce on the ground before being absorbed
    return new Promise((res) => {
      const { signal } = this.clock;
      const finish = () => {
        signal.removeEventListener('abort', finish);
        res();
      };
      signal.addEventListener('abort', finish, { once: true });
      let t = 0;
      const fx: Fx = {
        done: false,
        update: (dt) => { t += dt; if (t >= pause + dur) { fx.done = true; finish(); } },
        draw: (g) => {
          const anim = this.crystals[kind];
          let x: number, y: number;
          if (t < pause) {
            const k = t / pause;
            x = x0 + dx * k;
            y = y0 + 10 * k - Math.sin(k * Math.PI) * 18;
          } else {
            const k = ease((t - pause) / dur);
            x = x0 + dx + (x1 - x0 - dx) * k;
            y = y0 + 10 + (y1 - y0 - 10) * k - Math.sin(k * Math.PI) * 30;
          }
          if (anim) drawCggAt(g, anim, t, x, y, 0.5, true);
          else { g.fillStyle = kind === 'hc' ? '#f66' : '#6cf'; g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); }
        },
      };
      this.fx.push(fx);
    });
  }

  async fadeOut(a: Actor, ms = 500) {
    a.dying = true;
    a.flash = ms;
    const t0 = performance.now();
    while (!this.clock.signal.aborted) {
      const t = (performance.now() - t0) / ms;
      a.alpha = Math.max(0, 1 - t);
      if (t >= 1) break;
      await this.clock.nextFrame();
    }
  }

  private frame = (now: number) => {
    if (this.clock.signal.aborted) return;
    const dt = Math.min(100, now - this.last);
    this.last = now;
    const g = this.g;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.dark += (this.darkTarget - this.dark) * Math.min(1, dt / 120);
    if (this.dark > 0.01) { g.fillStyle = `rgba(0,0,0,${this.dark})`; g.fillRect(0, 0, 320, FIELD_H); }
    const list = [...this.actors.values()].sort((a, b) => a.y - b.y);
    for (const a of list) {
      if (!a.anim || a.alpha <= 0) continue;
      a.anim.update(dt);
      a.anim.draw(g, a.x, a.y, { facing: a.facing, alpha: a.alpha });
      if (a.flash > 0) {
        a.flash -= dt;
        g.save();
        g.globalCompositeOperation = 'lighter';
        a.anim.draw(g, a.x, a.y, { facing: a.facing, alpha: Math.min(0.7, a.flash / 200) * a.alpha });
        g.restore();
      }
    }
    const tgt = this.targetKey ? this.actors.get(this.targetKey) : undefined;
    if (tgt && this.targetMark && tgt.f.hp > 0 && !tgt.dying) {
      const [cx, cy] = this.centre(tgt);
      const s = 33 * (1 + 0.06 * Math.sin(now / 150));
      g.drawImage(this.targetMark, cx - s / 2, cy - s / 2, s, s);
    }
    for (const f of this.fx) f.update(dt);
    for (const f of this.fx) f.draw(g, now);
    this.fx = this.fx.filter(f => {
      if (f.done) f.dispose?.();
      return !f.done;
    });
    this.clock.frame(this.frame);
  };
}

export { TICK_MS };
