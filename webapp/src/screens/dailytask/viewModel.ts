// Daily Tasks (Brave Points and rewards, DailyTaskUserInfo / DailyTaskClaimReward). Three tasks a day each pay Brave Points; the
// prize list splits in two: MILESTONE prizes are earned when the running TOTAL reaches their cost (claim once), the others are
// bought with the CURRENT (spendable) points. `max_claim_count` 4294967295 = unlimited.
export interface Task { key: string; title: string; desc: string; task_count: number; task_brave_pts: number; times_completed: number }
export interface Prize { id: number; title: string; desc: string; present_type: number; reward_id: number; reward_count: number; brave_points_cost: number; max_claim_count: string; current_claim_count: number; milestone_prize: boolean }
export interface Points { total: number; current: number }

export const UNLIMITED = 4294967295;
export const claimsLeft = (p: Pick<Prize, 'max_claim_count' | 'current_claim_count'>) => Math.max(0, Number(p.max_claim_count) - p.current_claim_count);
export const taskDone = (t: Pick<Task, 'task_count' | 'times_completed'>) => t.times_completed >= t.task_count;

export const milestones = (prizes: readonly Prize[]) => prizes.filter(p => p.milestone_prize).sort((a, b) => a.brave_points_cost - b.brave_points_cost);
export const shopPrizes = (prizes: readonly Prize[]) => prizes.filter(p => !p.milestone_prize).sort((a, b) => a.brave_points_cost - b.brave_points_cost);

/** A milestone is claimable once the total reached it; a shop prize once the spendable points cover it. Both need claims left. */
export function canClaim(p: Prize, pts: Points): boolean {
  return claimsLeft(p) > 0 && (p.milestone_prize ? pts.total >= p.brave_points_cost : pts.current >= p.brave_points_cost);
}

/** The next milestone not yet reached (for the "x points to go" line). */
export const nextMilestone = (prizes: readonly Prize[], pts: Points) => milestones(prizes).find(p => claimsLeft(p) > 0 && pts.total < p.brave_points_cost);

/** present_type -> what to draw: items (4/5/7), units (6), zel (3), gems (8), summon tickets (8000 / 8001, no art id). */
export function rewardLabel(p: Pick<Prize, 'present_type' | 'title' | 'reward_count'>): string {
  const t = p.title.replace(/^SUMMON_TICKET_SINGULAR$/, 'Summon Ticket').replace(/^SUMMON_TICKET_PLURAL$/, 'Summon Tickets');
  return p.reward_count > 1 && !/^\d/.test(t) ? `${t} ×${p.reward_count}` : t;
}
