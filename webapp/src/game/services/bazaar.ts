import type { Api, EventExchangeOffer, EventExchangeResult, LoginInfoReq } from '../../api/generated.ts';
import { singleFlight } from './mutation.ts';

type BazaarApi = Pick<Api, 'eventTokenInfo' | 'eventTokenExchangeInfo' | 'eventTokenExchangePurchase' | 'getUserInfo'>;

/** Event Bazaar: the featured events' tokens and what they buy. */
export function createBazaarService(getApi: () => BazaarApi, getIdentity: () => LoginInfoReq) {
  const identity = () => [{ ...getIdentity() }] as const;
  return {
    /** Refresh the token balances (the store keeps them). */
    tokens: async () => { await getApi().eventTokenInfo({ loginInfo: identity() }); },
    /** The offers one token buys (stock already reduced by what you bought this run). */
    offers: async (tokenId: number): Promise<readonly EventExchangeOffer[]> =>
      (await getApi().eventTokenExchangeInfo({ login_info: identity(), tokens: [{ token_id: String(tokenId) }] })).offers ?? [],
    /** Buy `count` of one offer; returns the server's verdict. The warehouse / units refresh afterwards. */
    buy: singleFlight(async ({ tokenId, offerId, count }: { tokenId: number; offerId: string; count: number }): Promise<EventExchangeResult | undefined> => {
      const api = getApi();
      const loginInfo = identity();
      const reply = await api.eventTokenExchangePurchase({ login_info: loginInfo, nodes: [{ id: offerId, count, token_id: String(tokenId) }] });
      await api.getUserInfo({ loginInfo });
      return reply.results?.[0];
    }),
  };
}
export type BazaarService = ReturnType<typeof createBazaarService>;
