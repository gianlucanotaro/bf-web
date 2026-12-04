import type { Api, LoginInfoReq, UnitEvoReq, UnitFavoriteReq, UnitMixReq, UnitSellReq } from '../../api/generated.ts';
import { singleFlight } from './mutation.ts';

export function createUnitsService(
  getApi: () => Pick<Api, 'unitMix' | 'unitEvo' | 'unitSell' | 'unitFavorite' | 'getUserInfo'>,
  getIdentity: () => LoginInfoReq,
) {
  const identity = () => [{ ...getIdentity() }] as const;
  return {
    fuse: singleFlight(async (selection: Omit<UnitMixReq, 'loginInfo'>) => {
      const api = getApi();
      const loginInfo = identity();
      const result = await api.unitMix({ ...selection, loginInfo });
      if (result.unit_refresh === undefined) await api.getUserInfo({ loginInfo });
      return result;
    }),
    evolve: singleFlight(async (selection: Omit<UnitEvoReq, 'loginInfo'>) => {
      const api = getApi();
      const loginInfo = identity();
      const result = await api.unitEvo({ ...selection, loginInfo });
      if (result.unit_refresh === undefined) await api.getUserInfo({ loginInfo });
      return result;
    }),
    sell: singleFlight(async (units: UnitSellReq['units']) => {
      const api = getApi();
      const loginInfo = identity();
      const result = await api.unitSell({ units, loginInfo });
      await api.getUserInfo({ loginInfo });
      return result;
    }),
    // This is the complete list, including alternate-art entries.
    setFavorites: singleFlight(async (entries: UnitFavoriteReq['entries']) => {
      const api = getApi();
      const loginInfo = identity();
      const result = await api.unitFavorite({ entries, loginInfo });
      await api.getUserInfo({ loginInfo });
      return result;
    }),
  };
}
