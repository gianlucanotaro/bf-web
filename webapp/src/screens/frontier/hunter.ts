// Frontier Hunter entry and result (work/re/FRONTIER_SPEC.md, the server's docs/features/FRONTIER_HUNTER.md).
import type { ChallengeMisMst, ChallengeRewardMst, MissionEndResp, MissionRewardInfo } from '../../api/generated.ts';
import { loadTable } from '../../data/tables.ts';
import { rewardLine } from './resultModel.ts';
import type { Router } from '../../ui/scene.ts';
import { openFrontierResult, openHelperSelect } from '../routes.ts';
import { hunterRun } from './run.ts';

/** Start a Hunter quest: pick a helper (or none), then fight; the score is computed by the client (frontier/score.ts). */
export function enterHunter(router: Router, eventId: number, mission: ChallengeMisMst, title: string, background: string): Promise<void> {
  hunterRun.current = { eventId, missionId: mission.mission_id, scoring: mission };
  return openHelperSelect(router, mission.mission_id, title, background);
}

export async function hunterDone(router: Router, _host: HTMLElement, win: boolean, reward: MissionRewardInfo, end: MissionEndResp | undefined, score: bigint, previousBest: string | undefined, rewardRows: readonly ChallengeRewardMst[] = []): Promise<void> {
  const mission = hunterRun.current?.missionId;
  hunterRun.current = undefined;
  const result = end?.hunter_result;
  const items = new Map((await loadTable<{ id: number; name: string }>('F_ITEM_MST', 'ItemMst').catch(() => [])).map(i => [i.id, i.name]));
  const paid = new Set((end?.hunter_rewards ?? []).filter(r => r.kind === 1 || r.kind === 2).map(r => r.reward_id));
  const rewards = rewardRows.filter(r => paid.has(r.reward_id) && (mission === undefined || r.mission_id === mission))
    .map(r => rewardLine(r.reward_type, r.target_id, r.target_cnt, id => items.get(id)));
  const unnamed = paid.size - rewards.length;
  if (unnamed > 0) rewards.push(`${unnamed} more reward${unnamed > 1 ? 's' : ''} in the present box`);
  await openFrontierResult(router, {
    kind: 'hunter', title: 'Survey', win, score: end?.hunter_score?.score ?? String(score), previousBest,
    grade: result?.grade || undefined, zel: Number(result?.zel ?? reward.zel), karma: Number(result?.karma ?? reward.karma),
    service: result ? Number(result.service) : undefined, rewards,
  });
}
