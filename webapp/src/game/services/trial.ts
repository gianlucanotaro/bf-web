import type { Api, LoginInfoReq, TrialDeckRow } from '../../api/generated.ts';
import { singleFlight } from './mutation.ts';

/** Trial Zone squads: TrialDeckGet returns them (a player with none gets the active normal squad as squad 1), TrialDeckEdit replaces them. */
export function createTrialService(getApi: () => Pick<Api, 'trialDeckGet' | 'trialDeckEdit'>, getIdentity: () => LoginInfoReq) {
  const identity = () => [{ ...getIdentity() }] as const;
  return {
    load: async () => { await getApi().trialDeckGet({ loginInfo: identity() }); },
    /** The client sends TrialDeckEdit before every trial MissionStart; the reply is the stored squads. */
    save: singleFlight(async (decks: readonly TrialDeckRow[]) => {
      await getApi().trialDeckEdit({ loginInfo: identity(), decks });
      await getApi().trialDeckGet({ loginInfo: identity() });
    }),
  };
}
export type TrialService = ReturnType<typeof createTrialService>;
