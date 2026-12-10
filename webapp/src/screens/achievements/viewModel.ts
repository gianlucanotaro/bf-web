// Randall achievements and the Merit shop (work/re/ACHIEVEMENTS_SPEC.md). Subject rows come from GetAchievementInfo mode 1;
// the player's state per subject: `state` 1 = in progress, 2 = condition met; `reward_received` 0 = nothing to claim,
// 1 = claimable, 2 = claimed. The Merit balance is `achievementInfo.id`. Category 3 holds the Dedicate (trade goods for Merit)
// buckets selected by cond_type (4 Zel, 5 Karma, 6 Sphere, 8 Unit); other categories are ordinary achievements.
export interface Subject { id: number; name: string; description: string; category: number; cond_type: number; disp_order: number; point: number; cond_param: string }
export interface UserSubject { subject_id: string; progress: string; need_count: number; state: number; reward_received: number; new_flag: number }
export interface Trade { id: number; name: string; description: string; price: number; reward_info: string; limit_count: number; start_date: string; end_date: string }
export interface UserTrade { trade_id: string; count: number }

export const CATEGORY_NAMES: Record<number, string> = { 1: 'Records', 3: 'Trade Goods', 4: 'Trials', 5: 'Special' };
export const DEDICATE = { 4: 'Zel', 5: 'Karma', 6: 'Spheres', 8: 'Units' } as const;
export type DedicateType = keyof typeof DEDICATE;

export type Status = 'in-progress' | 'claimable' | 'claimed' | 'hidden';
export const statusOf = (u: Pick<UserSubject, 'state' | 'reward_received'> | undefined): Status =>
  !u ? 'hidden' : u.reward_received === 1 ? 'claimable' : u.reward_received === 2 ? 'claimed' : 'in-progress';

export interface Entry { subject: Subject; user: UserSubject; status: Status }

/** The list of one category tab: dedicate buckets are not listed (they are screens of their own). */
export function entries(subjects: readonly Subject[], user: readonly UserSubject[], category: number, now = Date.now()): Entry[] {
  const u = new Map(user.map(x => [x.subject_id, x]));
  void now;
  return subjects.filter(s => s.category === category && (category !== 3 || !(s.cond_type in DEDICATE))).flatMap(subject => {
    const mine = u.get(String(subject.id));
    return mine ? [{ subject, user: mine, status: statusOf(mine) }] : [];
  }).sort((a, b) => Number(b.status === 'claimable') - Number(a.status === 'claimable') || Number(a.status === 'claimed') - Number(b.status === 'claimed') || a.subject.disp_order - b.subject.disp_order || a.subject.id - b.subject.id);
}
export const categories = (subjects: readonly Subject[]) => [...new Set(subjects.map(s => s.category))].sort((a, b) => a - b).filter(c => c !== 3);
export const claimable = (list: readonly Entry[]) => list.filter(e => e.status === 'claimable');
export const claimRequests = (list: readonly Entry[]) => list.map(e => ({ category: e.subject.category, cond_type: e.subject.cond_type, subject_id: String(e.subject.id) }));
export const progressText = (e: Entry) => `${e.user.progress}/${e.user.need_count}`;

// ---- dedicating Zel / Karma ----
export const merit = (amount: number, perPoint: number) => (perPoint > 0 ? Math.floor(amount / perPoint) : 0);
/** The most Zel / Karma that can be dedicated: what you own, and what the day's merit cap still allows. */
export function maxDedicate(own: number, perPoint: number, dayCap: number, earnedToday: number): number {
  if (perPoint <= 0) return 0;
  const room = Math.max(0, dayCap - earnedToday);
  return Math.min(Math.floor(own / perPoint), room) * perPoint;
}
/** The row of the Dedicate bucket the request names (the lowest subject id of the cond_type in category 3). */
export const dedicateSubject = (subjects: readonly Subject[], condType: number) =>
  subjects.filter(s => s.category === 3 && s.cond_type === condType).sort((a, b) => a.id - b.id)[0];

// ---- Merit shop ----
export const remaining = (t: Pick<Trade, 'id' | 'limit_count'>, user: readonly UserTrade[]) =>
  Math.max(0, t.limit_count - (user.find(u => u.trade_id === String(t.id))?.count ?? 0));
export const maxBuy = (t: Trade, user: readonly UserTrade[], points: number) => (t.price > 0 ? Math.max(0, Math.min(remaining(t, user), Math.floor(points / t.price))) : 0);
export const onSale = (t: Pick<Trade, 'start_date' | 'end_date'>, nowMs: number) => Date.parse(t.start_date.replace(' ', 'T') + 'Z') <= nowMs && nowMs <= Date.parse(t.end_date.replace(' ', 'T') + 'Z');
/** reward_info "type:target:quantity:..." -> what it grants (4 item, 5 material, 6 unit, 7 sphere). */
export function rewardOf(t: Pick<Trade, 'reward_info'>): { type: number; target: number; quantity: number } | undefined {
  const [type, target, quantity] = t.reward_info.split(':').map(Number);
  return Number.isInteger(type) && Number.isInteger(target) ? { type: type!, target: target!, quantity: Number.isInteger(quantity) ? quantity! : 1 } : undefined;
}
