import type { Api, FixGiftInfoNode, LoginInfoReq } from '../../api/generated.ts';
import { singleFlight } from './mutation.ts';

export function createGiftsService(
  getApi: () => Pick<Api, 'presentList' | 'presentReceipt' | 'getGiftInfo' | 'fixGiftInfo' | 'dailyLogin' | 'userLoginCampaignInfo' | 'getUserInfo'>,
  getIdentity: () => LoginInfoReq,
) {
  const identity = () => [{ ...getIdentity() }] as const;
  return {
    listPresents: () => getApi().presentList({ loginInfo: identity() }),
    claimPresents: singleFlight(async (presentIds: readonly string[] | 'all') => {
      if (presentIds !== 'all' && !presentIds.length) throw new Error('Select at least one present');
      return getApi().presentReceipt({
        loginInfo: identity(),
        nodes: presentIds === 'all'
          ? [{ receipt_type: 2 }]
          : presentIds.map(present_id => ({ receipt_type: 1, present_id })),
      });
    }),
    listGifts: () => getApi().getGiftInfo({ loginInfo: identity() }),
    updateGifts: singleFlight(async (selection: FixGiftInfoNode) => {
      const api = getApi();
      const loginInfo = identity();
      const result = await api.fixGiftInfo({ loginInfo, nodes: [selection] });
      await api.getUserInfo({ loginInfo });
      return result;
    }),
    spinDailyLogin: singleFlight(async () => getApi().dailyLogin({ loginInfo: identity() })),
    checkLoginCampaign: singleFlight(async () => {
      const api = getApi();
      const loginInfo = identity();
      const result = await api.userLoginCampaignInfo({ loginInfo });
      if (result.campaign_info?.[0].first_for_the_day) {
        await api.getUserInfo({ loginInfo });
        await api.presentList({ loginInfo });
      }
      return result;
    }),
  };
}
