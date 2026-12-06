// Pure Daily Spin rules (work/re/DAILYSPIN_SPEC.md; server DailySpin.cpp / DailySpin.hpp).
// A day is a group of six spaces; reward ids are 1-based: id = (group - 1) * 6 + space + 1.
export const SPACES = 6;
export const WEDGE_DEGREES = 360 / SPACES;

export interface SpinPrize { kind: 'gem' | 'karma' | 'zel' | 'ticket' | 'item' | 'unit'; name: string; id: number; count: number; rate_x100: number; available: boolean }
export interface SpinDay { day: number; guaranteed_gem_on_first_spin: boolean; spaces: SpinPrize[] }

/** The group (day row) a reward id belongs to. */
export const groupOfRewardId = (rewardId: number) => Math.floor((Math.max(rewardId, 1) - 1) / SPACES) + 1;
/** The first reward id of a group. */
export const anchorOfGroup = (group: number) => (group - 1) * SPACES + 1;
/** Which of the six spaces a reward id lands on. */
export const spaceOfRewardId = (rewardId: number) => (Math.max(rewardId, 1) - 1) % SPACES;

/** Group index 0 is drawn at the pointer (top); the others follow clockwise at 60 degree steps. */
export const spaceAngle = (space: number) => space * WEDGE_DEGREES;

/** Rotation (degrees, CSS clockwise) that brings `space` under the pointer after `turns` full turns. */
export function landingRotation(space: number, turns = 5): number {
  return -(turns * 360) - spaceAngle(space);
}

export function dayFor(days: readonly SpinDay[], group: number): SpinDay | undefined {
  return days.find(d => d.day === group) ?? days.at(-1);
}

/** "Fire Crystal x20", currency amounts get thousands separators. */
export function prizeLabel(p: Pick<SpinPrize, 'name' | 'count'>): string {
  return `${p.name} x${p.count.toLocaleString('en-US')}`;
}
