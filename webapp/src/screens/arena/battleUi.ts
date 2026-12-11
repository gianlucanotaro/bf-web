// Arena battle chrome (layout_arena_battle.csv, halved): the header with both leaders, ABP, names, ranks and the countdown, and the two status
// columns under the field (rival left, you right) with name, HP and the Brave Burst gauge per unit.
import type { Fighter } from '../../battle/engine.ts';
import { el } from '../../ui/stage.ts';
import { sprite } from '../../ui/img.ts';
import { unitIcon } from '../../ui/widgets/icon.ts';
import { BATTLE_UI } from '../../battle/view/assets.ts';
import { BmLabel, loadBmFont } from '../../battle/view/numbers.ts';
import { UI } from '../../battle/view/layout.ts';
import { textLabel } from '../../ui/widgets/label.ts';

/** Where the rival squad stands (mirrors the player's PARTY_POS on the left of the field; stage px). */
export const RIVAL_POS: readonly [number, number][] = [[119, 126], [107, 200], [89, 163], [59, 136], [48, 188]];

export interface ArenaSide { name: string; rank: string; abp: number; leaderUnitId: number }
export interface ArenaHeader { rival: ArenaSide; player: ArenaSide }

/** Stage y where the unit rows start (the original's field is taller than the quest battle's). */
export const ROW_TOP = 348;

export function arenaBattleUi(root: HTMLElement, header: ArenaHeader, party: readonly Fighter[], rivals: readonly Fighter[], onDispose: (fn: () => void) => void, actions: { speed(fast: boolean): void; surrender(): void } = { speed: () => undefined, surrender: () => undefined }) {
  const top = el('div', { x: 0, y: 0, w: 320, h: 48, zIndex: '30', background: 'linear-gradient(#10131d,#1b2030)', borderBottom: '2px solid #8a7a4a', boxSizing: 'border-box' }, root);
  const side = (s: ArenaSide, left: boolean) => {
    const x = left ? 0 : 320 - 40;
    unitIcon(top, { x, y: 4, w: 40, h: 40 }, { unitId: s.leaderUnitId });
    const tx = left ? 44 : 204;
    textLabel(top, { x: tx, y: 3, w: 72, h: 12 }, `ABP ${s.abp}`, { size: 9, color: '#ffd76a', align: left ? 'left' : 'right' });
    textLabel(top, { x: tx, y: 17, w: 72, h: 13 }, s.name, { size: 10, align: left ? 'left' : 'right' });
    textLabel(top, { x: tx, y: 31, w: 72, h: 12 }, s.rank, { size: 9, align: left ? 'left' : 'right', color: '#cde' });
  };
  side(header.rival, true); side(header.player, false);
  const clock = textLabel(top, { x: 140, y: 6, w: 40, h: 34 }, '', { size: 26, align: 'center', color: '#fff' });

  const chip = (x: number, label: string, on: () => void) => {
    const b = el('div', { x, y: 52, w: 56, h: 20, zIndex: '31', background: 'rgba(10,14,30,0.85)', border: '1px solid #c9a44a', borderRadius: '3px', boxSizing: 'border-box', cursor: 'pointer' }, root);
    b.setAttribute('role', 'button'); b.setAttribute('aria-label', label);
    const t = textLabel(b, { x: 0, y: 3, w: 56, h: 14 }, label, { size: 10, align: 'center' });
    t.el.style.pointerEvents = 'none';
    b.onclick = on;
    return t;
  };
  let fast = false;
  const speedLabel = chip(258, 'Speed x1', () => { fast = !fast; actions.speed(fast); speedLabel.set(fast ? 'Speed x2' : 'Speed x1'); });
  chip(198, 'Retire', () => actions.surrender());
  // Rows are built from the original battle_ui.png pieces (the quest panel's art): the purple name plate with the HP label and bar slots
  // (status_base), the skill plate with the Brave Burst caption (skill_base), the green / blue bars and the bitmap HP digits.
  type Rect = readonly [number, number, number, number];
  const piece = (parent: HTMLElement, r: Rect, x: number, y: number, w = r[2] / 2): HTMLElement => {
    const d = sprite(parent, BATTLE_UI, { x: r[0], y: r[1], w: r[2], h: r[3] }, { x, y });
    setPiece(d, r, w);
    return d;
  };
  const setPiece = (d: HTMLElement, r: Rect, w: number) => {
    const k = w / r[2];
    d.style.width = `${w}px`;
    d.style.backgroundSize = `${700 * k}px ${1350 * k}px`;
    d.style.backgroundPosition = `${-r[0] * k}px ${-r[1] * k}px`;
  };
  const bars = new Map<string, { hp: HTMLElement; bb: HTMLElement; num: BmLabel; row: HTMLElement; bbLabel: HTMLElement }>();
  const stroke = (t: HTMLElement) => { t.style.textShadow = '-1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000'; t.style.fontWeight = '700'; };
  const font = loadBmFont('battle_ui_font01');
  const SCALE = 0.84;
  const column = (list: readonly Fighter[], left: boolean) => {
    const rowH = 44, w = 142;
    list.forEach((f, i) => {
      const x = left ? 0 : 320 - w, y = ROW_TOP + i * rowH;
      const row = el('div', { x, y, w, h: rowH - 1, background: 'linear-gradient(#050608,#000)', border: '1px solid #3a3d48', borderRadius: '3px', boxSizing: 'border-box' }, root);
      unitIcon(row, { x: left ? 0 : w - 40, y: 1, w: 40, h: 40 }, { unitId: f.unitId, element: f.element });
      // The 95x52 block of the quest panel (name plate, HP bar, skill plate, BB gauge), scaled to the row's height.
      const block = el('div', { x: left ? 42 : w - 42 - Math.round(95 * SCALE), y: 0, w: 95, h: 52 }, row);
      block.style.transformOrigin = 'top left';
      block.style.transform = `scale(${SCALE})`;
      piece(block, UI.statusBase, 0, -1);
      piece(block, UI.skillBase, 0, 37);
      const name = el('div', { x: 2, y: 3, w: 92, h: 12, lineHeight: '12px', fontSize: '9px', whiteSpace: 'nowrap', overflow: 'hidden' }, block);
      name.className = 'label'; name.textContent = f.name; stroke(name);
      piece(block, UI.barDark, 3, 43.5, 88);
      const bb = piece(block, UI.barBlue, 3, 43.5, 0);
      piece(block, UI.barDark, 3, 30, 88);
      const hp = piece(block, UI.barGreen, 3, 30, 88);
      const num = new BmLabel(block, { x: 20, y: 13, w: 72, h: 15 }, font, 'right', 0.45);
      const bbLabel = piece(block, UI.labelBB, 19, 40.5);
      bbLabel.style.display = 'none';
      bars.set(f.key, { hp, bb, num, row, bbLabel });
    });
  };
  column(rivals, true); column(party, false);
  // Centre strip between the two columns, with the VS mark.
  el('div', { x: 142, y: ROW_TOP, w: 36, h: 568 - ROW_TOP, background: 'repeating-linear-gradient(100deg,#15171e 0 3px,#0c0d12 3px 6px)', borderLeft: '1px solid #333', borderRight: '1px solid #333', boxSizing: 'border-box' }, root);
  const vs = el('div', { x: 142, y: ROW_TOP + 80, w: 36, h: 24, color: '#e0b95a', fontSize: '17px', fontWeight: '900', fontStyle: 'italic', textAlign: 'center', lineHeight: '24px' }, root);
  vs.className = 'label'; vs.textContent = 'VS'; stroke(vs);
  onDispose(() => { bars.clear(); });

  return {
    update(show: (f: Fighter) => { hp: number; bc: number }, secondsLeft: number) {
      clock.set(String(Math.max(0, secondsLeft)));
      for (const f of [...rivals, ...party]) {
        const b = bars.get(f.key);
        if (!b) continue;
        const s = show(f);
        const frac = Math.max(0, Math.min(1, s.hp / f.maxHp));
        setPiece(b.hp, frac < 0.2 ? UI.barRed : UI.barGreen, 88 * frac);
        const g = f.burst ? Math.max(0, Math.min(1, s.bc / f.burst.cost)) : 0;
        setPiece(b.bb, g >= 1 ? UI.barGold : UI.barBlue, 88 * g);
        b.bbLabel.style.display = g >= 1 && s.hp > 0 ? 'block' : 'none';
        b.num.set(String(Math.max(0, Math.round(s.hp))));
        b.row.style.opacity = s.hp <= 0 ? '0.45' : '1';
      }
    },
  };
}
