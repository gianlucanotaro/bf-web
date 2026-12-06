import type { UserLevelMst, UserTeamInfo } from '../api/generated.ts';

type Team = Pick<UserTeamInfo, 'level' | 'exp' | 'max_action_point'>;
type Progression = readonly Pick<UserLevelMst, 'level' | 'exp'>[];

// Master-table EXP thresholds and team EXP are both cumulative.
export function expProgress(level: number, exp: number, progression: Progression) {
  const current = progression.find(row => row.level === level);
  if (!current) return { expToNext: 0, expRatio: 0 };
  const next = progression.find(row => row.level === level + 1);
  if (!next) return { expToNext: 0, expRatio: 1 };

  const start = Number(current.exp);
  const end = Number(next.exp);
  return {
    expToNext: Math.max(0, end - exp),
    expRatio: end <= start ? 1 : Math.max(0, Math.min(1, (exp - start) / (end - start))),
  };
}

export function levelUp(before: Team, after: Team, progression: Progression) {
  const from = before.level ?? after.level ?? 1;
  const to = after.level ?? from;
  const exp = after.exp ?? before.exp ?? 0;
  return {
    leveled: to > from,
    from,
    to,
    expGained: Math.max(0, exp - (before.exp ?? exp)),
    ...expProgress(to, exp, progression),
    maxEnergyGain: Math.max(0, (after.max_action_point ?? 0) - (before.max_action_point ?? after.max_action_point ?? 0)),
  };
}
