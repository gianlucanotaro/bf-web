import type { ColosseumBattleResult, ColosseumClassInfo, ColosseumFriendListResp, ColosseumRewardInfo,
  ColosseumRewardStageMst, UserTeamInfo } from '../../api/generated.ts';
import type { ColosseumSquad } from '../../game/services/colosseum.ts';
import { orderArenaRanking } from '../arena/viewModel.ts';

export type ColosseumClassMaster = { id: number; name: string; max_cost: number; description: string };
type ClassDecks = Pick<ColosseumClassInfo, 'atk_party' | 'def_party' | 'atk_formation_id'
  | 'atk_support_id' | 'def_formation_id' | 'def_support_id'>;

export function colosseumClasses<T extends Pick<ColosseumClassInfo, 'class_id'>>(rows: readonly T[], masters: readonly ColosseumClassMaster[]) {
  return [...rows].sort((a, b) => a.class_id - b.class_id).map(row => {
    const master = masters.find(master => master.id === row.class_id);
    const description = master?.description?.trim();
    return { row, name: master?.name || `Class ${row.class_id}`, maxCost: master?.max_cost,
      description: description && !/^\d+$/.test(description) ? description : undefined };
  });
}

function squadMembers(raw: string): ColosseumSquad['members'] {
  const rows: unknown = JSON.parse(raw);
  if (!Array.isArray(rows)) throw new Error('Invalid Colosseum squad');
  return rows.map(row => {
    const slot = Number(row?.P_DISPORDER);
    const unitId = String(row?.P_USER_UNIT_ID ?? '');
    if (!/^\d+$/.test(unitId) || !Number.isSafeInteger(slot) || slot < 0) throw new Error('Invalid Colosseum squad member');
    return { unitId, slot, leader: String(row.P_MEMBER_TYPE) === '0' };
  }).sort((a, b) => a.slot - b.slot);
}

export function colosseumDecks(row: ClassDecks): { attack: ColosseumSquad; defence: ColosseumSquad } {
  return {
    attack: { members: squadMembers(row.atk_party), formationId: row.atk_formation_id, supportId: row.atk_support_id },
    defence: { members: squadMembers(row.def_party), formationId: row.def_formation_id, supportId: row.def_support_id },
  };
}

/** The class cap applies to every selected unit. The team cap applies to the five fielded slots. */
export function colosseumSquadState(
  squad: ColosseumSquad, costByUnit: ReadonlyMap<string, number>, maxUnitCost: number, maxSquadCost: number,
  formations: ReadonlySet<number>, supports: ReadonlySet<number>,
) {
  if (!formations.has(squad.formationId) || !supports.has(squad.supportId)) return { kind: 'invalid-setup' } as const;
  if (!squad.members.some(member => member.slot < 5)) return { kind: 'empty' } as const;
  let totalCost = 0;
  for (const { unitId, slot } of squad.members) {
    const cost = costByUnit.get(unitId);
    if (cost === undefined) return { kind: 'unknown-unit', unitId } as const;
    if (cost > maxUnitCost) return { kind: 'unit-cost', unitId, cost, limit: maxUnitCost } as const;
    if (slot < 5) totalCost += cost;
  }
  return totalCost > maxSquadCost ? { kind: 'squad-cost', cost: totalCost, limit: maxSquadCost } as const
    : { kind: 'ready', totalCost } as const;
}

export function colosseumEntryState(team: Pick<UserTeamInfo, 'colosseum_ticket'>, tickets: number, maxTickets = 99) {
  if (!Number.isSafeInteger(tickets) || tickets < 1 || tickets > maxTickets || team.colosseum_ticket === undefined) {
    return { kind: 'unavailable' } as const;
  }
  const missing = tickets - team.colosseum_ticket;
  return missing > 0 ? { kind: 'ticket-shortage', missing } as const : { kind: 'fight', tickets } as const;
}

export function colosseumRankings(reply: ColosseumFriendListResp, userId: string) {
  const everyone = orderArenaRanking(reply.list.filter(row => row.info_type === 1));
  const friends = orderArenaRanking(reply.list.filter(row => row.info_type === 0));
  return { everyone, friends, self: everyone.find(row => row.user_id === userId) ?? friends.find(row => row.user_id === userId),
    durations: reply.durations, pastRankings: reply.past_rankings };
}

export function colosseumResult(rows: readonly ColosseumBattleResult[]) {
  const attack = rows.find(row => row.battle_type === 1);
  const defence = rows.find(row => row.battle_type === 2);
  const summary = rows.find(row => row.battle_type === 3);
  if (!attack || !defence || !summary || attack.battle_num !== summary.battle_num || defence.battle_num !== summary.battle_num) {
    throw new Error('Incomplete Colosseum settlement');
  }
  return {
    attack, defence, summary, won: summary.result === 1, doubleWin: attack.result === 1 && defence.result === 1,
    earnedCbp: summary.after_cbp - summary.before_cbp,
  };
}

export function colosseumExchange<T extends Pick<ColosseumRewardInfo, 'receive_status' | 'need_cbp'>>(rows: readonly T[], cbp: number) {
  const available = rows.filter(row => row.receive_status === 1);
  const totalCost = available.reduce((sum, row) => sum + row.need_cbp, 0);
  return { available, totalCost, canExchangeAll: available.length > 0 && totalCost <= cbp };
}

export function nextColosseumRewardStage<T extends Pick<ColosseumRewardStageMst, 'stage_id'>>(stages: readonly T[], currentStageId: number) {
  const current = stages.findIndex(stage => stage.stage_id === currentStageId);
  return current === -1 ? undefined : stages[current + 1];
}
