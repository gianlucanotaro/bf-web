// Battle HUD from MissionBattleManager::initializeChild (@0x10603e0) and layout_battle.csv:
//  - battle_header_ip5.png at the top of tall screens (placed when GameLayer::getOffsetY() != 0)
//  - reward_zel / reward_karma / reward_unit plates (battle_ui.png) with battle_ui_font02 counters
//  - menu_btn (battle_menu_btn1/2), auto_btn (battle_auto_btn3 = AUTO, battle_autooff_btn1 = AUTO OFF)
//  - item_area: battle_footer_base_ip5 + battle_footer_frame_ip5 (items are not implemented: empty slots)
//  - enemy_name / enemy_elem / enemy_hp_gage for the targeted enemy
import { contentUrl } from '../../gfx/assets.ts';
import { loadSam } from '../../gfx/sam/textures.ts';
import { el } from '../../ui/stage.ts';
import { img } from '../../ui/img.ts';
import { sprite } from '../../ui/img.ts';
import type { Fighter } from '../engine.ts';
import type { Layout } from '../../ui/layout.ts';
import type { BattleClock } from './clock.ts';
import { UI, OFFSET_Y, elementIcon } from './layout.ts';
import { BATTLE_UI, battleArt } from './assets.ts';
import { BmLabel, loadBmFont } from './numbers.ts';

type Rect = readonly [number, number, number, number];
const src = (r: Rect) => ({ x: r[0], y: r[1], w: r[2], h: r[3] });
/** The reward plates sit in the blue band of the 47.5pt header (assumed; see BATTLE_UI_SPEC.md). */
const HEADER_DY = 24;

function textLabelFor(root: HTMLElement): HTMLElement {
  const d = el('div', { x: 6, y: 66, w: 90, h: 14, fontSize: '10px', lineHeight: '14px', color: '#ffe080', pointerEvents: 'none', zIndex: '5' }, root);
  d.className = 'label';
  return d;
}

export class Hud {
  private zel: BmLabel;
  private karma: BmLabel;
  private units: BmLabel;
  private wave: HTMLElement;
  private waveNum: BmLabel;
  private auto: HTMLImageElement;
  private enemy: HTMLElement;
  private enemyName: HTMLElement;
  private enemyElem: HTMLElement;
  private enemyFill: HTMLElement;
  private banner: HTMLElement;
  private bbName: HTMLElement;
  private bbCanvas: HTMLCanvasElement;
  private bbArt?: readonly Awaited<ReturnType<typeof loadSam>>[];
  private stopBurst?: () => void;

  constructor(readonly root: HTMLElement, L: Layout, private readonly clock: BattleClock, onAuto: () => void, onMenu: () => void) {
    const top = (id: string) => { const b = L.get(id); return { ...b, y: b.y - OFFSET_Y + HEADER_DY }; };
    const hdr = el('img', { x: 0, y: 0, w: 320, h: 47.5, pointerEvents: 'none' }, root);
    hdr.src = battleArt('battle_header_ip5.png');
    const f02 = loadBmFont('battle_ui_font02');
    const plate = (id: string, r: Rect) => {
      const b = top(id);
      sprite(root, BATTLE_UI, src(r), { x: b.x, y: b.y });
      return new BmLabel(root, { x: b.x + 18, y: b.y + 1, w: r[2] / 2 - 22, h: 15 }, f02, 'right', 0.5);
    };
    this.zel = plate('reward_zel', UI.zelPlate);
    this.karma = plate('reward_karma', UI.karmaPlate);
    this.units = plate('reward_unit', UI.unitPlate);
    const m = top('menu_btn');
    const menu = el('img', { x: m.x, y: m.y - 2, w: 56, h: 21 }, root);
    menu.src = battleArt('battle_menu_btn1.png');
    menu.className = 'btn';
    const options = { signal: clock.signal };
    const normalMenu = () => { menu.src = battleArt('battle_menu_btn1.png'); };
    menu.addEventListener('pointerdown', () => { menu.src = battleArt('battle_menu_btn2.png'); }, options);
    for (const type of ['pointerup', 'pointerleave', 'pointercancel']) menu.addEventListener(type, normalMenu, options);
    menu.addEventListener('click', onMenu, options);

    // Battle count under the header: "BATTLE" caption + battle_ui_font01 "n/m".
    this.wave = el('div', { x: 4, y: 49, w: 60, h: 14, fontSize: '9px', lineHeight: '14px', pointerEvents: 'none' }, root);
    this.wave.className = 'label';
    this.wave.textContent = 'BATTLE';
    this.waveNum = new BmLabel(root, { x: 40, y: 48, w: 36, h: 16 }, loadBmFont('battle_ui_font01'), 'left', 0.5);

    const a = L.get('auto_btn');
    this.auto = el('img', { x: a.x, y: a.y, w: a.w, h: a.h }, root);
    this.auto.className = 'btn';
    this.auto.src = battleArt('battle_auto_btn3.png');
    this.auto.addEventListener('click', onAuto, options);

    // Targeted enemy: name, element, HP gauge (enemy_name / enemy_elem / enemy_hp_gage).
    this.enemy = el('div', { x: 0, y: 0, w: 320, h: 276, pointerEvents: 'none', display: 'none' }, root);
    const en = L.get('enemy_name'), ee = L.get('enemy_elem'), eg = L.get('enemy_hp_gage');
    this.enemyElem = sprite(this.enemy, BATTLE_UI, src(elementIcon(1)), { x: ee.x, y: ee.y, w: 13.5, h: 13.5 });
    this.enemyName = el('div', { x: en.x, y: en.y, w: en.w, h: en.h, lineHeight: `${en.h}px`, fontSize: `${en.font}px`, whiteSpace: 'nowrap' }, this.enemy);
    this.enemyName.className = 'label';
    sprite(this.enemy, BATTLE_UI, src(UI.enemyHpBase), { x: eg.x, y: eg.y });
    this.enemyFill = sprite(this.enemy, BATTLE_UI, src(UI.enemyHpFill), { x: eg.x, y: eg.y });

    // Item footer (no items yet: the empty slots, as when no items are brought).
    const fb = el('img', { x: 0, y: 568 - 98.5, w: 320, h: 98.5, pointerEvents: 'none' }, root);
    fb.src = battleArt('battle_footer_base_ip5.png');
    const ff = el('img', { x: 0, y: 568 - 113.5, w: 320, h: 113.5, pointerEvents: 'none' }, root);
    ff.src = battleArt('battle_footer_frame_ip5.png');

    this.bbCanvas = el('canvas', { x: 0, y: 0, w: 320, h: 150, pointerEvents: 'none' }, root);
    this.bbCanvas.width = 640;
    this.bbCanvas.height = 300;
    void Promise.all(['BraveBurstCutin', 'BraveBurstCutinAdd'].map(
      name => loadSam(contentUrl(`sam/${name}/${name}.sam`), clock.signal),
    )).then(art => { if (!clock.signal.aborted) this.bbArt = art; }).catch(() => {});
    clock.signal.addEventListener('abort', () => {
      this.stopBurst?.();
      this.bbArt = undefined;
    }, { once: true });

    this.bbName = el('div', { x: 0, y: 66, w: 320, h: 22, lineHeight: '22px', textAlign: 'center', fontSize: '13px', display: 'none', pointerEvents: 'none',
      background: 'linear-gradient(90deg,transparent,rgba(0,0,0,.65) 20%,rgba(0,0,0,.65) 80%,transparent)' }, root);
    this.bbName.className = 'label';
    this.banner = el('div', { x: 0, y: 110, w: 320, h: 60, lineHeight: '60px', textAlign: 'center', fontSize: '34px', display: 'none', pointerEvents: 'none',
      fontStyle: 'italic', letterSpacing: '2px' }, root);
    this.banner.className = 'label';
  }

  rewards(zel: number, karma: number, units: number) {
    this.zel.set(String(zel));
    this.karma.set(String(karma));
    this.units.set(String(units));
  }

  /** Trials: which squad is fighting (shown next to the wave counter). */
  setSquad(n: number, of: number) { this.squadLabel ??= textLabelFor(this.root); this.squadLabel.textContent = `Squad ${n}/${of}`; }
  private squadLabel?: HTMLElement;

  setWave(n: number, of: number) { this.waveNum.set(`${n}/${of}`); }

  setAuto(on: boolean) { this.auto.src = battleArt(on ? 'battle_autooff_btn1.png' : 'battle_auto_btn3.png'); }

  /**
   * The item bar (layout_battle item_icon / item_arrow_*): five slots of 55px every 64px from x=8 (the footer's slot frames), arrows
   * page through longer loadouts. `onUse` gets the item id.
   */
  setItems(items: readonly { id: number; thumb: string; count: number }[], onUse: (id: number) => void) {
    this.itemBar?.remove();
    const bar = (this.itemBar = el('div', { x: 0, y: 568 - 98.5, w: 320, h: 98.5 }, this.root));
    let page = 0;
    const pages = Math.max(1, Math.ceil(items.length / 5));
    const draw = () => {
      bar.replaceChildren();
      items.slice(page * 5, page * 5 + 5).forEach((it, i) => {
        const slot = el('div', { x: 8 + i * 64, y: 6.5, w: 55, h: 84 }, bar);
        slot.className = 'btn';
        slot.setAttribute('aria-label', `item ${it.id}`);
        img(slot, `item/${it.thumb}`, { x: 3, y: 10, w: 49, h: 49 });
        const n = el('div', { x: 0, y: 62, w: 55, h: 14, lineHeight: '14px', textAlign: 'center', fontSize: '11px', pointerEvents: 'none' }, slot);
        n.className = 'label';
        n.textContent = `x${it.count}`;
        slot.addEventListener('click', () => onUse(it.id));
      });
      if (pages > 1) for (const [dir, x] of [[-1, 4], [1, 288]] as const) {
        const a = el('div', { x, y: -9, w: 28, h: 20, lineHeight: '20px', textAlign: 'center', fontSize: '18px' }, bar);
        a.className = 'btn label';
        a.textContent = dir < 0 ? '◀' : '▶';
        a.addEventListener('click', () => { page = (page + dir + pages) % pages; draw(); });
      }
    };
    draw();
  }

  private itemBar?: HTMLElement;

  showEnemy(f: Fighter | undefined) {
    if (!f || f.hp <= 0) { this.enemy.style.display = 'none'; return; }
    this.enemy.style.display = 'block';
    this.enemyName.textContent = f.name;
    const r = elementIcon(f.element);
    const s = 13.5 / r[2];
    this.enemyElem.style.backgroundPosition = `${-r[0] * s}px ${-r[1] * s}px`;
    this.enemyElem.style.backgroundSize = `${700 * s}px ${1350 * s}px`;
    const frac = Math.max(0, Math.min(1, f.hp / f.maxHp));
    const w = 298 * frac;
    this.enemyFill.style.width = `${w}px`;
  }

  /** Keep the name readable with either the SAM cut-in or the existing strip. */
  burstName(name: string, ms = 1100) {
    this.stopBurst?.();
    this.bbName.textContent = name;
    this.bbName.style.display = 'block';
    const g = this.bbCanvas.getContext('2d');
    if (g && this.bbArt) {
      const startMs = performance.now();
      const players = this.bbArt.map((art, i) => art.play({
        startMs, y: -82, scale: 0.5, blend: i === 0 ? 'normal' : 'additive',
      }));
      this.bbName.style.backgroundColor = 'transparent';
      this.bbName.style.backgroundImage = 'none';
      let cancel = () => {};
      const stop = () => {
        cancel();
        for (const player of players) player.dispose();
        g.clearRect(0, 0, 320, 150);
        this.bbName.style.display = 'none';
      };
      this.stopBurst = stop;
      g.setTransform(2, 0, 0, 2, 0, 0);
      const frame = (now: number) => {
        g.clearRect(0, 0, 320, 150);
        try {
          const active = players.map(player => player.draw(g, now)).some(Boolean);
          if (active) cancel = this.clock.frame(frame);
          else stop();
        } catch {
          this.bbArt = undefined;
          this.burstName(name, ms);
        }
      };
      cancel = this.clock.frame(frame);
      return;
    }
    this.bbName.style.backgroundImage = '';
    const animation = this.bbName.animate(
      [{ opacity: 0, transform: 'translateX(30px)' }, { opacity: 1, transform: 'none' }],
      { duration: 150 },
    );
    const cancel = this.clock.timeout(() => (this.bbName.style.display = 'none'), ms);
    this.stopBurst = () => { cancel(); animation.cancel(); };
  }

  /** Victory / defeat banner (fallback text: no matching art found in the content). */
  showBanner(win: boolean) {
    this.banner.textContent = win ? 'VICTORY!' : 'DEFEAT';
    this.banner.style.color = win ? '#ffe27a' : '#ff8a8a';
    this.banner.style.display = 'block';
    this.banner.animate([{ transform: 'scale(2.2)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 350, easing: 'ease-out' });
  }
}
