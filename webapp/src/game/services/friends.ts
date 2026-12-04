import type { Api, LoginInfoReq, MissionStartInfo, ReinforcementInfo } from '../../api/generated.ts';
import { singleFlight } from './mutation.ts';

export function missionReinforcement(helper?: Pick<ReinforcementInfo, 'user_id' | 'friend_point'>):
  Pick<MissionStartInfo, 'reinforce_user_id' | 'friend_point' | 'reinforce_info'> {
  return { reinforce_user_id: helper?.user_id ?? '', friend_point: helper?.friend_point ?? 0, reinforce_info: '' };
}

export function createFriendsService(
  getApi: () => Pick<Api, 'friendGet' | 'friendGetAgree' | 'friendSearch' | 'friendApply' | 'friendAgree' | 'friendRefuse' | 'friendDelete'>,
  getIdentity: () => LoginInfoReq,
) {
  const identity = () => [{ ...getIdentity() }] as const;
  const mutate = singleFlight(async ({ method, userId }: {
    method: 'friendApply' | 'friendAgree' | 'friendRefuse' | 'friendDelete';
    userId: string;
  }) => {
    const api = getApi();
    const loginInfo = identity();
    const result = await api[method]({ loginInfo, nodes: [{ user_id: userId }] });
    // Membership changes also affect the reinforcement list, only returned by friendGet.
    if (method === 'friendAgree' || method === 'friendDelete' || result.friend_info === undefined) {
      const refreshed = method === 'friendRefuse'
        ? await api.friendGetAgree({ loginInfo })
        : await api.friendGet({ loginInfo });
      if (result.friend_info === undefined) return { ...result, friend_info: refreshed.friend_info };
    }
    return result;
  });
  return {
    list: () => getApi().friendGet({ loginInfo: identity() }),
    requests: () => getApi().friendGetAgree({ loginInfo: identity() }),
    search: (friendId: string) => getApi().friendSearch({ loginInfo: identity(), nodes: [{ friend_id: friendId }] }),
    apply: (userId: string) => mutate({ method: 'friendApply', userId }),
    accept: (userId: string) => mutate({ method: 'friendAgree', userId }),
    refuse: (userId: string) => mutate({ method: 'friendRefuse', userId }),
    remove: (userId: string) => mutate({ method: 'friendDelete', userId }),
  };
}
