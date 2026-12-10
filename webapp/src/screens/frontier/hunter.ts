// Frontier Hunter entry and result (work/re/FRONTIER_SPEC.md, the server's docs/features/FRONTIER_HUNTER.md).
import type { ChallengeMisMst, MissionEndResp, MissionRewardInfo } from '../../api/generated.ts';
import { alertDialog } from '../../ui/widgets/dialog.ts';
import type { Router } from '../../ui/scene.ts';
import { openHelperSelect } from '../routes.ts';
import { hunterRun } from './run.ts';

/** Start a Hunter quest: pick a helper (or none), then fight; the score is computed by the client (frontier/score.ts). */
export function enterHunter(router: Router, eventId: number, mission: ChallengeMisMst, title: string, background: string): Promise<void> {
  hunterRun.current = { eventId, missionId: mission.mission_id, scoring: mission };
  return openHelperSelect(router, mission.mission_id, title, background);
}

const GRADE = ['', 'D', 'C', 'B', 'A', 'S', 'SS', 'SSS'];

export async function hunterDone(router: Router, host: HTMLElement, win: boolean, _reward: MissionRewardInfo, end: MissionEndResp | undefined, score: bigint, previousBest: string | undefined): Promise<void> {
  hunterRun.current = undefined;
  const result = end?.hunter_result;
  const recorded = end?.hunter_score?.score ?? String(score);
  const lines = [
    win ? 'Survey complete!' : 'Survey failed.',
    `Score ${recorded}${win && previousBest !== undefined && BigInt(recorded) > BigInt(previousBest) ? ' (NEW RECORD)' : ''}`,
    ...(result?.grade ? [`Grade ${GRADE[Number(result.grade)] ?? result.grade}`] : []),
    ...(result && Number(result.service) ? [`+${result.service} Frontier Service`] : []),
    ...(result && (result.zel || result.karma) ? [`${result.zel} Zel, ${result.karma} Karma`] : []),
  ];
  const got = (end?.hunter_rewards ?? []).filter(r => r.kind === 1 || r.kind === 2).length;
  if (got) lines.push(`${got} point reward${got > 1 ? 's' : ''} sent to the present box.`);
  await alertDialog(host, lines.join('\n'));
  await router.back();
}
