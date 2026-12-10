// Summoner's Journal (SummonerJournalInfo / TaskRewards / MilestoneRewards). A list of starter missions, each with a reward;
// a task shows Receive when `claim_status` is 0 (finished and unclaimed), a locked or go-to state otherwise, and claimed tasks
// are simply absent from `user_tasks`. Claimed tasks add `points`; the milestone ladder pays at point thresholds and is claimed
// as one batch ("everything earned"). The server retires the journal (journal_flag 0) once everything is claimed.
export interface TaskMst { task_id: string; name: string; instructions: string; value: number; target_screen: number }
export interface UserTask { task_id: string; progress: number; claim_status: number; is_available: number }
export interface RewardMst { task_id: string; message: string; present_type: number; target_cnt: number }
export interface MilestoneMst { milestone_id: string; message: string; points: number; present_type: number; target_cnt: number }
export interface Row { task: TaskMst; progress: number; reward?: RewardMst; state: 'receive' | 'locked' | 'go' }

export function rows(tasks: readonly TaskMst[], user: readonly UserTask[], rewards: readonly RewardMst[]): Row[] {
  const u = new Map(user.map(t => [t.task_id, t]));
  const r = new Map(rewards.map(x => [x.task_id, x]));
  return tasks.flatMap(task => {
    const mine = u.get(task.task_id);
    if (!mine) return []; // claimed (the server leaves claimed tasks out)
    const state: Row['state'] = mine.claim_status === 0 ? 'receive' : mine.is_available ? 'go' : 'locked';
    return [{ task, progress: Math.min(mine.progress, task.value), reward: r.get(task.task_id), state }];
  }).sort((a, b) => Number(b.state === 'receive') - Number(a.state === 'receive') || Number(a.task.task_id) - Number(b.task.task_id));
}

export const receivable = (list: readonly Row[]) => list.filter(r => r.state === 'receive').map(r => r.task.task_id);

/** Where the ladder stands: milestones sorted by points, the ones reached by `points`, and the next one. */
export function ladder(milestones: readonly MilestoneMst[], points: number) {
  const sorted = [...milestones].sort((a, b) => a.points - b.points);
  return { sorted, reached: sorted.filter(m => m.points <= points), next: sorted.find(m => m.points > points) };
}
