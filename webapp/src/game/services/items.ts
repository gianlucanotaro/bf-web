import type { Api, ItemEditReq, ItemFavoriteReq, ItemMixReq, ItemSellReq, LoginInfoReq } from '../../api/generated.ts';
import { singleFlight } from './mutation.ts';

type ItemApi = Pick<Api, 'itemSphereEqp' | 'itemFavorite' | 'itemEdit' | 'itemSell' | 'itemMix' | 'getUserInfo'>;

/** Item operations; each one is followed by GetUserInfo because the server acks with an empty body. */
export function createItemsService(getApi: () => ItemApi, getIdentity: () => LoginInfoReq) {
  const identity = () => [{ ...getIdentity() }] as const;
  return {
    /** `packed` = frame1:frame2:unit:item1:item2 segments joined by ',' (ItemSphereEqpNode.packed). */
    equipSpheres: singleFlight(async (packed: string) => {
      const api = getApi();
      const loginInfo = identity();
      await api.itemSphereEqp({ loginInfo, nodes: [{ packed }] });
      await api.getUserInfo({ loginInfo });
    }),
    /** The complete set of locked rows; the server clears the rest. */
    setFavorites: singleFlight(async (entries: ItemFavoriteReq['entries']) => {
      const api = getApi();
      const loginInfo = identity();
      await api.itemFavorite({ loginInfo, entries });
      await api.getUserInfo({ loginInfo });
    }),
    setLoadout: singleFlight(async (equipItems: ItemEditReq['equipItems'], bonusItems: ItemEditReq['bonusItems'] = []) => {
      const api = getApi();
      const loginInfo = identity();
      await api.itemEdit({ loginInfo, equipItems, bonusItems });
      await api.getUserInfo({ loginInfo });
    }),
    sell: singleFlight(async (entries: ItemSellReq['entries']) => {
      const api = getApi();
      const loginInfo = identity();
      await api.itemSell({ loginInfo, entries });
      await api.getUserInfo({ loginInfo });
    }),
    mix: singleFlight(async (recipeCsv: string) => {
      const api = getApi();
      const loginInfo = identity();
      await api.itemMix({ loginInfo, mix: [{ recipe_csv: recipeCsv }] });
      await api.getUserInfo({ loginInfo });
    }),
  };
}
export type ItemsService = ReturnType<typeof createItemsService>;
export type { ItemMixReq };
