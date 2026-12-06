import type { UserUnit } from '../session.ts';
import type { Api, LoginInfoReq, MissionStartInfo, ReinforcementInfo } from '../../api/generated.ts';
import { singleFlight } from './mutation.ts';

export function missionReinforcement(helper?: Pick<ReinforcementInfo, 'user_id' | 'friend_point'>):
  Pick<MissionStartInfo, 'reinforce_user_id' | 'friend_point' | 'reinforce_info'> {
  return { reinforce_user_id: helper?.user_id ?? '', friend_point: helper?.friend_point ?? 0, reinforce_info: '' };
}

/** A helper as the battle's sixth unit: their leader unit with the stats and Brave Burst they lent. */
export function helperUnit(h: Readonly<ReinforcementInfo>): UserUnit {
  return {
    user_unit_id: h.user_unit_id, unit_id: h.unit_id, unit_lvl: h.target_lv, exp: 0,
    base_hp: h.base_hp, add_hp: h.add_hp, ext_hp: h.ext_hp, base_atk: h.base_atk, add_atk: h.add_atk, ext_atk: h.ext_atk,
    base_def: h.base_def, add_def: h.add_def, ext_def: h.ext_def, base_rec: h.base_heal, add_rec: h.add_heal, ext_rec: h.ext_heal,
    bb_id: String(h.skill_id || ''), bb_lvl: h.skill_lv || 1, sbb_id: '', sbb_lvl: 0, leader_skill_id: 0,
    unit_type_id: h.unit_type_id, is_new: '0',
  };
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
