import type { ArenaBattleReward, ArenaRankMst, FriendUserArenaInfo, UserTeamInfo } from '../../api/generated.ts';

export function arenaRankLabel(rankId: number | string, ranks: readonly Pick<ArenaRankMst, 'id' | 'name'>[]): string {
  const id = Number(rankId);
  if (!Number.isSafeInteger(id) || id <= 0) return 'Unranked';
  return ranks.find(rank => rank.id === id)?.name || `Rank ${id}`;
}

export type ArenaRewardLine =
  | { kind: 'gems'; quantity: number }
  | { kind: 'item'; itemId: number; quantity: number };

/** Preserve rank-up order. Item rewards are sent to the Present Box. */
export function arenaRewardLines(rewards: readonly ArenaBattleReward[]): ArenaRewardLine[] {
  const lines: ArenaRewardLine[] = [];
  for (const { dia, items } of rewards) {
    if (dia > 0) lines.push({ kind: 'gems', quantity: dia });
    for (const entry of items.split(',')) {
      const pair = /^(\d+):(\d+)$/.exec(entry.trim());
      if (!pair) continue;
      const itemId = Number(pair[1]);
      const quantity = Number(pair[2]);
      if (Number.isSafeInteger(itemId) && itemId > 0 && Number.isSafeInteger(quantity) && quantity > 0) {
        lines.push({ kind: 'item', itemId, quantity });
      }
    }
  }
  return lines;
}

export type ArenaEntryState =
  | { kind: 'fight' }
  | { kind: 'unavailable' }
  | { kind: 'refill'; cost: number }
  | { kind: 'brave-coin-shortage'; cost: number; missing: number };

/** Fight costs one orb. Brave Coins are the gem balance for an optional full refill. */
export function arenaEntryState(
  team: Pick<UserTeamInfo, 'fight_point' | 'brave_coin'>,
  refillCost: number | undefined,
): ArenaEntryState {
  if ((team.fight_point ?? 0) >= 1) return { kind: 'fight' };
  if (team.fight_point === undefined || refillCost === undefined || refillCost < 0) {
    return { kind: 'unavailable' };
  }
  if (refillCost === 0) return { kind: 'refill', cost: 0 };
  if (team.brave_coin === undefined) return { kind: 'unavailable' };
  const missing = refillCost - team.brave_coin;
  return missing > 0 ? { kind: 'brave-coin-shortage', cost: refillCost, missing }
    : { kind: 'refill', cost: refillCost };
}

/** Keep server positions, with unpositioned rows sorted after the ranked entries. */
export function orderArenaRanking<T extends Pick<FriendUserArenaInfo, 'position' | 'ranking_point' | 'user_id'>>(
  rows: readonly T[],
): T[] {
  const position = (row: T) => row.position > 0 ? row.position : Number.MAX_SAFE_INTEGER;
  return [...rows].sort((a, b) => position(a) - position(b) || b.ranking_point - a.ranking_point
    || (a.user_id < b.user_id ? -1 : Number(a.user_id > b.user_id)));
}
