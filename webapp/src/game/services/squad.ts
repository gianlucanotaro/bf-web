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
      const activeDeck = selection.teamInfo[0].activeDeck;
      await api.deckEdit({ ...selection, loginInfo });
      const refreshed = await api.getUserInfo({ loginInfo });
      if (refreshed.teamInfo?.[0].active_deck !== activeDeck) {
        throw new Error('Could not confirm the active deck after saving');
      }
      return refreshed;
    }),
  };
}
