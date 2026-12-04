import type { Api, DeckEditReq, LoginInfoReq } from '../../api/generated.ts';
import { singleFlight } from './mutation.ts';

export function createSquadService(
  getApi: () => Pick<Api, 'deckEdit' | 'getUserInfo'>,
  getIdentity: () => LoginInfoReq,
) {
  return {
    edit: singleFlight(async (selection: Omit<DeckEditReq, 'loginInfo'>) => {
      const api = getApi();
      const loginInfo = [{ ...getIdentity() }] as const;
      await api.deckEdit({ ...selection, loginInfo });
      return api.getUserInfo({ loginInfo });
    }),
  };
}
