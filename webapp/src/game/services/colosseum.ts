import type { Api, ColosseumBattleEndEntry, ColosseumBattleInfoEntry, ColosseumRewardInfo, LoginInfoReq } from '../../api/generated.ts';
import type { Store } from '../store.ts';
import { singleFlight } from './mutation.ts';

type ColosseumApi = Pick<Api, 'arenaInfo' | 'colosseumDeckEdit' | 'colosseumBattleStart'
  | 'colosseumBattleRestart' | 'colosseumBattleEnd' | 'colosseumFriendList'
  | 'colosseumGetRewardInfo' | 'colosseumRewardReceipt' | 'shopUse'>;

export interface ColosseumSquad {
  members: readonly { unitId: string; slot: number; leader: boolean }[];
  formationId: number;
  supportId: number;
}

export interface ColosseumFightReport {
  won: boolean;
  stats?: Omit<ColosseumBattleEndEntry, 'battle_num' | 'battle_type' | 'result'>;
}

export interface ColosseumMatchReport {
  classId: number;
  battleId: string;
  attack: ColosseumFightReport;
  defence: ColosseumFightReport;
}

export interface ColosseumRankingQuery {
  classId: number;
  /** Omit for current, "0" for overall, or pass a season ID. */
  seasonId?: string;
}

const classInfo = (classId: number, seasonId?: string) =>
  [{ class_id: String(classId), ...(seasonId === undefined ? {} : { duration_id: seasonId }) }];

export function createColosseumService(getApi: () => ColosseumApi, getIdentity: () => LoginInfoReq, store: Pick<Store, 'get'>) {
  const loginInfo = () => [{ ...getIdentity() }] as const;

  return {
    info: singleFlight((_input: void) => getApi().arenaInfo({ loginInfo: loginInfo() })),
    /** Replaces both saved squads for the class. Keep reserve slots in the submitted deck. */
    saveDecks: singleFlight(async ({ classId, attack, defence }: { classId: number; attack: ColosseumSquad; defence: ColosseumSquad }) => {
      const decks = [attack, defence];
      if (!decks.some(deck => deck.members.length)) throw new Error('At least one Colosseum squad member is required to save');
      return getApi().colosseumDeckEdit({
        loginInfo: loginInfo(), class_info: classInfo(classId),
        members: decks.flatMap((deck, index) => deck.members.map(member => ({
          deck_num: String(index), deck_type: String(index + 1), user_unit_id: member.unitId,
          disp_order: String(member.slot), member_type: member.leader ? '0' : '1',
        }))),
        supports: decks.map((deck, index) => ({
          deck_type: String(index + 1), formation_id: String(deck.formationId), support_id: String(deck.supportId),
        })),
      });
    }),
    battleStart: singleFlight(async ({ classId, tickets, bonus }: {
      classId: number; tickets: number; bonus?: Omit<ColosseumBattleInfoEntry, 'ticket_cnt'>;
    }) => {
      if (!Number.isSafeInteger(tickets) || tickets < 1 || tickets > 99) throw new Error('Choose 1 to 99 Colosseum tickets');
      return getApi().colosseumBattleStart({
        loginInfo: loginInfo(), class_info: classInfo(classId), battle_info: [{ ...bonus, ticket_cnt: String(tickets) }],
      });
    }),
    battleRestart: singleFlight((classId: number) =>
      getApi().colosseumBattleRestart({ loginInfo: loginInfo(), class_info: classInfo(classId) })),
    battleEnd: singleFlight(({ classId, battleId, attack, defence }: ColosseumMatchReport) =>
      getApi().colosseumBattleEnd({
        loginInfo: loginInfo(), class_info: classInfo(classId),
        results: [attack, defence].map(({ won, stats }, index) => ({
          ...stats, battle_num: battleId, battle_type: String(index + 1), result: won ? '1' : '0',
        })),
      })),
    rankings: singleFlight(({ classId, seasonId }: ColosseumRankingQuery) =>
      getApi().colosseumFriendList({ loginInfo: loginInfo(), class_info: classInfo(classId, seasonId) })),
    rewards: singleFlight((stageId?: number) =>
      getApi().colosseumGetRewardInfo({
        loginInfo: loginInfo(), ...(stageId === undefined ? {} : { filter: [{ stage_id: String(stageId) }] }),
      })),
    exchangeRewards: singleFlight(async (rewards: readonly Pick<ColosseumRewardInfo, 'reward_id' | 'category_id'>[]) => {
      if (!rewards.length) throw new Error('Choose at least one Colosseum reward');
      return getApi().colosseumRewardReceipt({
        loginInfo: loginInfo(), rewards: rewards.map(row => ({
          reward_id: String(row.reward_id), category_id: String(row.category_id), count: '1',
        })),
      });
    }),
    buyTickets: singleFlight(async ({ tickets, ticketsPerGem, capacity }: { tickets: number; ticketsPerGem: number; capacity: number }) => {
      if (!Number.isSafeInteger(ticketsPerGem) || ticketsPerGem < 1
        || !Number.isSafeInteger(tickets) || tickets < 1 || tickets % ticketsPerGem) {
        throw new Error('Buy Colosseum tickets in whole gem increments');
      }
      const cost = tickets / ticketsPerGem;
      const balance = store.get('team').colosseum_ticket;
      if (balance !== undefined && balance + tickets > capacity) throw new Error('Colosseum ticket capacity exceeded');
      const reply = await getApi().shopUse({
        loginInfo: loginInfo(),
        shop_use: [{ shop_use_type: 8, cost, ext_cnt: tickets, unk_ra9j: 0, user_unit_id: '' }],
      });
      if (balance !== undefined && reply.team_info[0]?.colosseum_ticket !== balance + tickets) {
        throw new Error('Could not confirm purchase of Colosseum tickets');
      }
      return reply;
    }),
  };
}

export type ColosseumService = ReturnType<typeof createColosseumService>;
