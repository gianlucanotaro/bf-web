// Reward primitives (result screen, gift box, summon results): an icon per reward kind plus the
// amount, and a scrollable list of them. Currency icons are the common/*_thum.png art.
import { el } from '../stage.ts';
import { img } from '../img.ts';
import { unitIcon, itemIcon } from './icon.ts';
import { textLabel } from './label.ts';
import { scrollList, type ListHandle } from './list.ts';
import type { Rect } from './geometry.ts';

export type Reward =
  | { kind: 'zel' | 'karma' | 'gem' | 'exp'; amount: number }
  | { kind: 'unit'; unitId: number; rarity?: number; element?: number; amount?: number }
  | { kind: 'item'; itemId: number; rarity?: number; amount: number };

const CURRENCY_ART = {
  zel: 'common/zell_thum.png',
  karma: 'common/karma_thum.png',
  gem: 'common/gem_thum.png',
  exp: 'common/exp_summoner_thum.png',
} as const;
const CURRENCY_TEXT = { zel: 'Zel', karma: 'Karma', gem: 'Gems', exp: 'EXP' } as const;

export function rewardIcon(parent: HTMLElement, box: Rect, r: Reward): HTMLElement {
  if (r.kind === 'unit') return unitIcon(parent, box, { unitId: r.unitId, rarity: r.rarity, element: r.element });
  if (r.kind === 'item') return itemIcon(parent, box, { itemId: r.itemId, rarity: r.rarity, count: r.amount });
  return img(parent, CURRENCY_ART[r.kind], box);
}

export function rewardText(r: Reward): string {
  if (r.kind === 'unit') return r.amount && r.amount > 1 ? `Unit ×${r.amount}` : 'Unit';
  if (r.kind === 'item') return `Item ×${r.amount}`;
  return `${r.amount.toLocaleString('en-US')} ${CURRENCY_TEXT[r.kind]}`;
}

/** One row: icon on the left, amount text beside it. */
export function rewardRow(parent: HTMLElement, box: Rect, r: Reward): HTMLElement {
  const row = el('div', { x: box.x, y: box.y, w: box.w, h: box.h }, parent);
  const s = Math.min(box.h, 40);
  rewardIcon(row, { x: 0, y: (box.h - s) / 2, w: s, h: s }, r);
  textLabel(row, { x: s + 8, y: 0, w: box.w - s - 8, h: box.h }, rewardText(r), { size: 12 });
  return row;
}

export function rewardList(parent: HTMLElement, box: Rect, rewards: readonly Reward[], pitch = 44): ListHandle<Reward> {
  return scrollList(parent, box, rewards, (r, _i, cell) => {
    const holder = el('div', { ...cell });
    rewardRow(holder, { ...cell, h: pitch - 4 }, r);
    return holder;
  }, { pitchY: pitch });
}
