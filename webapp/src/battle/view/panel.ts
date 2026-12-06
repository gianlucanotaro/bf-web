// Unit panels below the field, as MissionBattleManager::setUnitPanel (@0x106ce0c) builds them from
// layout_battle.csv (frame1..frame6, unit_face, unit_elem, status_base, unit_name, unit_hp,
// unit_hp_gage, skill_base, unit_bb_gage) and battle_ui.png rects (view/layout.ts UI).
// BB ready: the BattleBraveBarstBg (panel) and BattleBraveBarstBar (gauge) cgg animations loop.
// Input like the original: tap = the unit attacks now; swipe up = Brave Burst (gauge full).
import { el } from '../../ui/stage.ts';
import { sprite } from '../../ui/img.ts';
import { contentUrl } from '../../ui/paths.ts';
import type { Fighter } from '../engine.ts';
import type { Layout } from '../../ui/layout.ts';
import type { BattleClock } from './clock.ts';
import { UI, elementIcon, PANEL_FOR } from './layout.ts';
import { BATTLE_UI, battleArt } from './assets.ts';
import { BmLabel, loadBmFont } from './numbers.ts';
import { drawCggAt, loadCggAnim, type CggAnim } from './cggSprite.ts';

type Rect = readonly [number, number, number, number];
const src = (r: Rect) => ({ x: r[0], y: r[1], w: r[2], h: r[3] });

/** Swap a sprite() div to another rect of battle_ui.png (same 1/2 scale). */
function setRect(d: HTMLElement, r: Rect, w = r[2] / 2) {
  const s = w / r[2];
  d.style.width = `${w}px`;
  d.style.backgroundSize = `${700 * s}px ${1350 * s}px`;
  d.style.backgroundPosition = `${-r[0] * s}px ${-r[1] * s}px`;
}

export interface PanelState { acting: boolean; acted: boolean; hp: number; bc: number }

export class UnitPanel {
  readonly root: HTMLElement;
  private frame: HTMLElement;
  private hpBar: HTMLElement;
  private bbBar: HTMLElement;
  private hpNum: BmLabel;
  private dead: HTMLImageElement;
  private bbLabel: HTMLElement;
  private glow: HTMLCanvasElement;
  private cancelFrame?: () => void;
  private glowOn = false;
  private bgAnim?: CggAnim;
  private barAnim?: CggAnim;
  private t0 = performance.now();
  private gaugeBox: { x: number; y: number };
  private hpBox: { x: number; y: number };

  constructor(parent: HTMLElement, readonly f: Fighter, index: number, L: Layout, private readonly clock: BattleClock,
    onTap: (key: string) => void, onSwipe: (key: string) => void, onGuard?: (key: string) => void) {
    const fr = L.get(PANEL_FOR[index]!);
    const o = L.get('frame1');
    const rel = (id: string) => { const b = L.get(id); return { x: b.x - o.x, y: b.y - o.y, w: b.w, h: b.h, font: b.font }; };
    const r = el('div', { x: fr.x, y: fr.y, w: 160, h: 58, touchAction: 'none', cursor: 'pointer' }, parent);
    this.root = r;
    const face = rel('unit_face');
    const fw = el('div', { x: face.x, y: face.y, w: face.w, h: face.h, overflow: 'hidden', background: '#000' }, r);
    const fi = el('img', { x: (face.w - 54) / 2, y: (face.h - 54) / 2 + 2, w: 54, h: 54 }, fw);
    fi.src = contentUrl(`unit/img/unit_ills_battle_${f.unitId}.png`);
    fi.draggable = false;
    this.frame = sprite(r, BATTLE_UI, src(UI.frameNormal), { x: 0, y: 0 });
    const sb = rel('status_base');
    sprite(r, BATTLE_UI, src(UI.statusBase), { x: sb.x, y: sb.y });
    const kb = rel('skill_base');
    sprite(r, BATTLE_UI, src(UI.skillBase), { x: kb.x, y: kb.y });
    const hg = rel('unit_hp_gage');
    const bg = rel('unit_bb_gage');
    this.hpBox = { x: hg.x + 1, y: hg.y + 0.5 };
    this.gaugeBox = { x: bg.x + 1, y: bg.y + 0.5 };
    sprite(r, BATTLE_UI, src(UI.barDark), { x: this.gaugeBox.x, y: this.gaugeBox.y });
    this.hpBar = sprite(r, BATTLE_UI, src(UI.barGreen), { x: this.hpBox.x, y: this.hpBox.y });
    this.bbBar = sprite(r, BATTLE_UI, src(UI.barBlue), { x: this.gaugeBox.x, y: this.gaugeBox.y, w: 0 });
    const el_ = rel('unit_elem');
    sprite(r, BATTLE_UI, src(elementIcon(f.element)), { x: el_.x, y: el_.y, w: el_.w / 2 + 0.5, h: el_.h / 2 + 0.5 });
    const nm = rel('unit_name');
    const n = el('div', { x: nm.x, y: nm.y, w: nm.w + 20, h: nm.h, lineHeight: `${nm.h}px`, fontSize: `${nm.font}px`, whiteSpace: 'nowrap', overflow: 'hidden' }, r);
    n.className = 'label';
    n.textContent = f.name;
    const hp = rel('unit_hp');
    this.hpNum = new BmLabel(r, { x: hp.x, y: hp.y - 1, w: hp.w, h: hp.h }, loadBmFont('battle_ui_font01'), 'right', 0.45);
    this.bbLabel = sprite(r, BATTLE_UI, src(UI.labelBB), { x: kb.x + (95 - 57) / 2, y: kb.y + 3.5 });
    this.bbLabel.style.display = 'none';
    this.glow = el('canvas', { x: 0, y: 0, w: 160, h: 58, pointerEvents: 'none' }, r);
    this.glow.width = 320;
    this.glow.height = 116;
    this.dead = el('img', { x: face.x - 10, y: face.y + 8, w: 74.5, h: 33, display: 'none', pointerEvents: 'none' }, r);
    this.dead.src = battleArt('battle_dead.png');
    loadCggAnim('BattleBraveBarstBg').then((a) => (this.bgAnim = a)).catch(() => {});
    loadCggAnim('BattleBraveBarstBar').then((a) => (this.barAnim = a)).catch(() => {});

    // Tap = act now; swipe up (original: flick the panel upwards) = Brave Burst; swipe down = Guard.
    let y0: number | undefined;
    const options = { signal: clock.signal };
    r.addEventListener('pointerdown', (ev) => { y0 = ev.clientY; r.setPointerCapture?.(ev.pointerId); }, options);
    r.addEventListener('pointerup', (ev) => {
      if (y0 === undefined) return;
      const scale = r.getBoundingClientRect().height / 58 || 1;
      const up = (y0 - ev.clientY) / scale;
      y0 = undefined;
      // Flick up = Brave Burst, flick down = Guard (the original's panel slide menu), tap = attack.
      if (up > 18) onSwipe(f.key); else if (up < -18 && onGuard) onGuard(f.key); else onTap(f.key);
    }, options);
    r.addEventListener('pointercancel', () => { y0 = undefined; }, options);
  }

  update(s: PanelState, canBurst: boolean) {
    const f = this.f;
    const alive = s.hp > 0;
    const frac = Math.max(0, Math.min(1, s.hp / f.maxHp));
    setRect(this.frame, !alive ? UI.frameDead : s.acting || s.acted ? UI.frameActive : UI.frameNormal);
    setRect(this.hpBar, frac < 0.2 ? UI.barRed : UI.barGreen, 88 * frac);
    const g = f.burst ? Math.max(0, Math.min(1, s.bc / f.burst.cost)) : 0;
    setRect(this.bbBar, g >= 1 ? UI.barGold : UI.barBlue, 88 * g);
    this.hpNum.set(String(Math.max(0, Math.round(s.hp))));
    this.dead.style.display = alive ? 'none' : 'block';
    this.root.style.filter = s.acted && alive ? 'brightness(0.75)' : '';
    const ready = canBurst && alive && !s.acted;
    this.bbLabel.style.display = ready ? 'block' : 'none';
    if (ready !== this.glowOn) {
      this.glowOn = ready;
      this.t0 = performance.now();
      if (ready) this.cancelFrame = this.clock.frame(this.tick);
      else {
        this.cancelFrame?.();
        this.glow.getContext('2d')!.clearRect(0, 0, 320, 116);
      }
    }
  }

  /** Brief white flash on the panel (BB fired / crystal absorbed). */
  pulse() {
    this.root.animate([{ filter: 'brightness(1.8)' }, { filter: 'brightness(1)' }], { duration: 250 });
  }

  private tick = (now: number) => {
    if (!this.glowOn || !this.root.isConnected) return;
    const g = this.glow.getContext('2d')!;
    g.clearRect(0, 0, 320, 116);
    const t = now - this.t0;
    g.save();
    g.globalCompositeOperation = 'lighter';
    if (this.bgAnim) drawCggAt(g, this.bgAnim, t, 0, 0, 1, true, 0.8);
    if (this.barAnim) drawCggAt(g, this.barAnim, t, (this.gaugeBox.x - 2) * 2, (this.gaugeBox.y - 4.5) * 2, 1, true);
    g.restore();
    this.cancelFrame = this.clock.frame(this.tick);
  };
}

/** Empty party slot (MissionBattleManager::setUnitPanelNothing): the grey frame with no unit. */
export function emptyPanel(parent: HTMLElement, index: number, L: Layout) {
  const fr = L.get(PANEL_FOR[index]!);
  const d = sprite(parent, BATTLE_UI, src(UI.frameDead), { x: fr.x, y: fr.y });
  d.style.filter = 'brightness(0.55)';
  return d;
}
