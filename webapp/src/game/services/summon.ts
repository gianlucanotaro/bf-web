import type {
  Api, GachaActionInfo, GachaActionResp, LoginInfoReq, OpeUserUnitInfo, UserUnitInfo,
} from '../../api/generated.ts';

export interface SummonAward {
  readonly operation: OpeUserUnitInfo;
  readonly unit: UserUnitInfo | undefined;
}

export interface SummonResult {
  readonly awards: readonly SummonAward[];
  readonly reveal: SummonAward | undefined;
}

export function createSummonService(
  getApi: () => Pick<Api, 'gachaList' | 'gachaAction'>,
  getIdentity: () => LoginInfoReq,
) {
  return {
    list() {
      return getApi().gachaList({ loginInfo: [getIdentity()] });
    },

    preparePull(selection: GachaActionInfo) {
      const api = getApi();
      const input = {
        loginInfo: [{ ...getIdentity() }] as const,
        gachaActionInfo: [{ ...selection }] as const,
      };
      let submission: Promise<SummonResult> | undefined;
      return {
        confirm() {
          submission ??= api.gachaAction(input).then(summonResult);
          return submission;
        },
      };
    },
  };
}

function summonResult(reply: GachaActionResp): SummonResult {
  const units = new Map(reply.unit_info?.map(unit => [unit.user_unit_id, unit]));
  const awards = reply.ope_user_unit.map(operation => ({
    operation,
    unit: units.get(operation.user_unit_id),
  }));
  return { awards, reveal: awards.at(-1) };
}
