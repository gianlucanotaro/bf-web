import type { Api, ChallengeRankingResp, ChallengeUserInfoResp, FrontierGateInfoResp, LoginInfoReq } from '../../api/generated.ts';

type FrontierApi = Pick<Api, 'frontierGateInfo' | 'challengeUserInfo' | 'challengeRanking' | 'challengeRankReward'>;

/** Frontier Gate (the player's progress per gate) and the Frontier Hunter lobby ("Challenge" in the client): read-only views. */
export function createFrontierService(getApi: () => FrontierApi, getIdentity: () => LoginInfoReq) {
  const identity = () => [{ ...getIdentity() }] as const;
  return {
    gates: (): Promise<FrontierGateInfoResp> => getApi().frontierGateInfo({ loginInfo: identity() }),
    /** The Survey Office: phase (1 running, 2 calculating, 3 rewards waiting, 4 results), the week's period, Randall's line, Hunter Rank and orbs. */
    hunter: (eventId: number): Promise<ChallengeUserInfoResp> =>
      getApi().challengeUserInfo({ loginInfo: identity(), signalKey: [{ key: '' }], challenge: [{ frohun_id: String(eventId), mission_id: '0' }] }),
    /** The blue Reward button (lobby phase 3): the server pays every finished week into the present box and returns the receipt cards. */
    claim: (eventId: number) => getApi().challengeRankReward({ loginInfo: identity(), challenge: [{ frohun_id: eventId }] }),
    ranking: (eventId: number): Promise<ChallengeRankingResp> => getApi().challengeRanking({ loginInfo: identity(), challenge: [{ frohun_id: eventId }] }),
  };
}
export type FrontierService = ReturnType<typeof createFrontierService>;
