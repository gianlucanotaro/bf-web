import type { Api, DailyTaskUserInfoResp, LoginInfoReq, SummonerJournalInfoResp } from '../../api/generated.ts';
import { singleFlight } from './mutation.ts';

type TaskApi = Pick<Api, 'dailyTaskUserInfo' | 'dailyTaskClaimReward' | 'summonerJournalInfo' | 'summonerJournalTaskRewards' | 'summonerJournalMilestoneRewards' | 'getUserInfo'>;

/** Daily Tasks (Brave Points and prizes) and the Summoner's Journal. The signal key is opaque to the client (the server echoes it). */
export function createTasksService(getApi: () => TaskApi, getIdentity: () => LoginInfoReq) {
  const identity = () => [{ ...getIdentity() }] as const;
  const signal = [{ key: '' }] as const;
  return {
    dailyTasks: (): Promise<DailyTaskUserInfoResp> => getApi().dailyTaskUserInfo({ loginInfo: identity(), signalKey: signal }),
    /** Redeem a prize with Brave Points; the reply is the new state, and GetUserInfo brings the granted reward. */
    redeemPrize: singleFlight(async (prizeId: number): Promise<DailyTaskUserInfoResp> => {
      const api = getApi();
      const reply = await api.dailyTaskClaimReward({ loginInfo: identity(), signalKey: signal, claim: [{ prize_id: prizeId }] });
      await api.getUserInfo({ loginInfo: identity() });
      return reply;
    }),
    journal: (): Promise<SummonerJournalInfoResp> => getApi().summonerJournalInfo({ login_info: identity() }),
    claimJournalTask: singleFlight(async (taskIds: readonly string[]): Promise<SummonerJournalInfoResp> => {
      const api = getApi();
      const reply = await api.summonerJournalTaskRewards({ login_info: identity(), entries: taskIds.map(task_id => ({ task_id })) });
      await api.getUserInfo({ loginInfo: identity() });
      return reply;
    }),
    claimJournalMilestones: singleFlight(async (_now: number): Promise<SummonerJournalInfoResp> => {
      const api = getApi();
      const reply = await api.summonerJournalMilestoneRewards({ login_info: identity() });
      await api.getUserInfo({ loginInfo: identity() });
      return reply;
    }),
  };
}
export type TasksService = ReturnType<typeof createTasksService>;
