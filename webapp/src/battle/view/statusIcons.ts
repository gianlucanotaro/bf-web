// Buff / debuff / ailment icons over units (work/re/BATTLE_UI_SPEC.md).
//   battle/battle_buff_icon.png: 15 columns x 13 rows of 32px cells (indexes read off the atlas by eye)
//   battle/battle_bad_icon.png : six ailment cells in order poison, weak, sick, injury, curse, paralysis
//     (ailment ids 1..6, procs/status.ts)
import type { Fighter } from '../engine.ts';
import { sprite } from '../../ui/img.ts';
import { el } from '../../ui/stage.ts';

export interface Badge { sheet: 'buff' | 'bad'; index: number; label: string }

const COLS = 15;
const SHEETS = { buff: 'battle/battle_buff_icon.png', bad: 'battle/battle_bad_icon.png' } as const;
export const AILMENT_NAMES = ['Poison', 'Weak', 'Sick', 'Injury', 'Curse', 'Paralysis'] as const;

/** Atlas cell per stat: [up, down]. */
const STAT_CELLS = { atk: [0, 1], def: [2, 3], rec: [4, 5], crit: [6, 6] } as const;
/** Atlas cells for the timed effects the registry sets on a fighter (procs/types.ts Effect). */
const EFFECT_CELLS: Record<string, number> = {
  mitigation: 73, sparkDamage: 74, bcEfficacy: 101, critDamage: 102, bcDrop: 9, hcDrop: 8, itemDrop: 10,
  resist1: 54, resist2: 55, resist3: 56, resist4: 57, resist5: 58, resist6: 59,
  selfatk: 0, selfdef: 2, selfrec: 4, selfcrit: 6, downatk: 1, downdef: 3, downrec: 5,
};

/** The icons a fighter should show right now: ailments first, then stat buffs / debuffs, then timed effects. */
export function badgesFor(f: Fighter): Badge[] {
  const out: Badge[] = [];
  for (const [id, turns] of Object.entries(f.ailments ?? {})) {
    if (turns > 0 && +id >= 1 && +id <= 6) out.push({ sheet: 'bad', index: +id - 1, label: AILMENT_NAMES[+id - 1]! });
  }
  for (const stat of ['atk', 'def', 'rec', 'crit'] as const) {
    const pct = f.buffs[stat] ?? 0;
    if (pct !== 0 && (f.buffTurns?.[stat] ?? f.buffs.turns) > 0) {
      out.push({ sheet: 'buff', index: STAT_CELLS[stat][pct > 0 ? 0 : 1], label: `${stat.toUpperCase()} ${pct > 0 ? '+' : ''}${pct}%` });
    }
  }
  const seen = new Set(out.filter(b => b.sheet === 'buff').map(b => b.index));
  for (const [key, e] of Object.entries(f.effects ?? {})) {
    const cell = EFFECT_CELLS[key];
    if (cell === undefined || !e || e.turns <= 0 || !e.value || seen.has(cell)) continue;
    seen.add(cell);
    out.push({ sheet: 'buff', index: cell, label: key });
  }
  return out;
}

export function drawBadge(parent: HTMLElement, b: Badge, x: number, y: number, size: number): HTMLElement {
  const src = b.sheet === 'bad' ? { x: b.index * 32, y: 0, w: 32, h: 32 } : { x: (b.index % COLS) * 32, y: Math.floor(b.index / COLS) * 32, w: 32, h: 32 };
  const d = sprite(parent, SHEETS[b.sheet], src, { x, y, w: size, h: size });
  d.title = b.label;
  return d;
}

/** A layer that keeps a row of badges above every actor of the field. */
export class StatusLayer {
  private readonly layer: HTMLElement;
  private readonly keyOf = new Map<string, string>();

  constructor(parent: HTMLElement, height: number) {
    this.layer = el('div', { x: 0, y: 0, w: 320, h: height, pointerEvents: 'none', zIndex: '4' }, parent);
  }

  /** Refresh the badges of one actor; `centre` is its [x, y] on the field. */
  update(f: Fighter, centre: [number, number], visible: boolean) {
    const badges = visible ? badgesFor(f).slice(0, 5) : [];
    const sig = `${badges.map(b => `${b.sheet}${b.index}`).join(',')}@${Math.round(centre[0])},${Math.round(centre[1])}`;
    if (this.keyOf.get(f.key) === sig) return;
    this.keyOf.set(f.key, sig);
    this.layer.querySelectorAll(`[data-k="${f.key}"]`).forEach(n => n.remove());
    const size = 14;
    const width = badges.length * (size + 1) - 1;
    badges.forEach((b, i) => {
      const icon = drawBadge(this.layer, b, centre[0] - width / 2 + i * (size + 1), centre[1] - 52, size);
      icon.dataset.k = f.key;
    });
  }

  clear() { this.layer.replaceChildren(); this.keyOf.clear(); }
}

/** An icon that pops up over a unit and floats away (a buff landed, an ailment was inflicted). */
export function popBadge(parent: HTMLElement, b: Badge, cx: number, cy: number): void {
  const d = drawBadge(parent, b, cx - 11, cy - 40, 22);
  d.style.zIndex = '8';
  const anim = d.animate([
    { transform: 'translateY(8px) scale(0.5)', opacity: 0 }, { transform: 'translateY(-4px) scale(1.15)', opacity: 1, offset: 0.25 },
    { transform: 'translateY(-14px) scale(1)', opacity: 1, offset: 0.7 }, { transform: 'translateY(-24px) scale(1)', opacity: 0 },
  ], { duration: 1000, easing: 'ease-out' });
  anim.onfinish = () => d.remove();
}
