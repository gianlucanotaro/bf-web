import type { AchievementDeliverReq, Api, GetAchievementInfoResp, LoginInfoReq } from '../../api/generated.ts';
import { singleFlight } from './mutation.ts';

type AchApi = Pick<Api, 'getAchievementInfo' | 'achievementRewardReceive' | 'achievementDeliver' | 'achievementTrade' | 'getUserInfo'>;
/** GetAchievementInfo selector: 1 = the achievement (subject) list, 2 = the merit trade shop. */
export const MODE = { subjects: 1, shop: 2 } as const;

/** Randall achievements: the list, claiming rewards, dedicating goods for Merit Points and the Merit shop. */
export function createAchievementsService(getApi: () => AchApi, getIdentity: () => LoginInfoReq) {
  const identity = () => [{ ...getIdentity() }] as const;
  return {
    load: (mode: number): Promise<GetAchievementInfoResp> =>
      getApi().getAchievementInfo({ loginInfo: identity(), nodes: [{ mode, category: 0, sub_category: 0 }] }),
    /** Receive one or several finished achievements (`subject_id` may be a comma list: the Receive All sweep). */
    receive: singleFlight(async (claims: readonly { category: number; cond_type: number; subject_id: string }[]) => {
      const api = getApi();
      const reply = await api.achievementRewardReceive({ loginInfo: identity(), nodes: claims.map(c => ({ ...c })) });
      await api.getUserInfo({ loginInfo: identity() });
      return reply;
    }),
    /** Dedicate Zel (cond_type 4) or Karma (5) for Merit Points; units (8) and sphere rows (6) go in `ids`. */
    deliver: singleFlight(async (d: { condType: 4 | 5 | 6 | 8; subjectId: string; amount?: number; points?: number; unitIds?: readonly number[]; rowIds?: readonly number[] }) => {
      const api = getApi();
      const req: AchievementDeliverReq = {
        loginInfo: identity(),
        nodes: [{ category: 3, cond_type: d.condType, subject_id: d.subjectId }],
        goods: [{ amount: d.amount ?? 0, claimed_point: d.points ?? 0, user_unit_ids: (d.unitIds ?? []).join(','), item_ids: (d.rowIds ?? []).join(',') }],
      };
      const reply = await api.achievementDeliver(req);
      await api.getUserInfo({ loginInfo: identity() });
      return reply;
    }),
    /** Buy `count` of a Merit shop offer. */
    trade: singleFlight(async ({ tradeId, count }: { tradeId: string; count: number }) => {
      const api = getApi();
      const reply = await api.achievementTrade({ loginInfo: identity(), nodes: [{ trade_id: tradeId, count }] });
      await api.getUserInfo({ loginInfo: identity() });
      return reply;
    }),
  };
}
export type AchievementsService = ReturnType<typeof createAchievementsService>;
