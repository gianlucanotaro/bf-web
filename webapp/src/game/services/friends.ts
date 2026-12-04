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
  return {
    list: () => getApi().friendGet({ loginInfo: identity() }),
    requests: () => getApi().friendGetAgree({ loginInfo: identity() }),
    search: (friendId: string) => getApi().friendSearch({ loginInfo: identity(), nodes: [{ friend_id: friendId }] }),
    apply: singleFlight(async (userId: string) =>
      getApi().friendApply({ loginInfo: identity(), nodes: [{ user_id: userId }] })),
    accept: singleFlight(async (userId: string) =>
      getApi().friendAgree({ loginInfo: identity(), nodes: [{ user_id: userId }] })),
    refuse: singleFlight(async (userId: string) =>
      getApi().friendRefuse({ loginInfo: identity(), nodes: [{ user_id: userId }] })),
    remove: singleFlight(async (userId: string) => {
      const api = getApi();
      const loginInfo = identity();
      const result = await api.friendDelete({ loginInfo, nodes: [{ user_id: userId }] });
      if (result.friend_info === undefined) await api.friendGet({ loginInfo });
      return result;
    }),
  };
}
