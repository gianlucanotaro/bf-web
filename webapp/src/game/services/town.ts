import type { Api, LoginInfoReq } from '../../api/generated.ts';
import type { Store } from '../store.ts';
import { singleFlight } from './mutation.ts';

type TownApi = Pick<Api, 'townFacilityUpdate' | 'townUpdate' | 'getUserInfo'>;
interface Level { facility_id: number; lv: number; karma: number }

/** My Town: facility / location upgrades (TownFacilityUpdate), tile harvesting and Music House purchases (TownUpdate). */
export function createTownService(getApi: () => TownApi, getIdentity: () => LoginInfoReq, store: Store) {
  const identity = () => [{ ...getIdentity() }] as const;
  return {
    /**
     * Upgrade facilities and / or locations. TownFacilityUpdate resends the COMPLETE lists, so unchanged rows are
     * filled in from the store; `spent` is the karma injected in this batch.
     */
    upgrade: singleFlight(async ({ changes = [], locationChanges = [], spent }: { changes?: readonly Level[]; locationChanges?: readonly Level[]; spent: number }) => {
      const api = getApi();
      const loginInfo = identity();
      const facilities = new Map([...store.get('townFacilities').values()].map(f => [f.facility_id, { facility_id: f.facility_id, lv: f.lv, karma: f.karma }]));
      for (const c of changes) facilities.set(c.facility_id, c);
      const locations = new Map([...store.get('townLocations').values()].map(l => [l.location_id, { location_id: l.location_id, lv: l.lv, karma: l.karma }]));
      for (const c of locationChanges) locations.set(c.facility_id, { location_id: c.facility_id, lv: c.lv, karma: c.karma });
      await api.townFacilityUpdate({ loginInfo, karmaPayment: [{ karma: String(spent) }], facilities: [...facilities.values()], locations: [...locations.values()] });
      await api.getUserInfo({ loginInfo });
    }),
    /** Report taps on resource tiles ("<locationId>:<taps>,...") and Music House purchases, then re-read the account. */
    report: singleFlight(async ({ taps = {}, soundIds = [] }: { taps?: Readonly<Record<number, number>>; soundIds?: readonly number[] }) => {
      const api = getApi();
      const loginInfo = identity();
      const collect_log = Object.entries(taps).filter(([, n]) => n > 0).map(([id, n]) => `${id}:${n}`).join(',');
      await api.townUpdate({ loginInfo, collect: [{ collect_log, bought_sound_ids: soundIds }] });
      await api.getUserInfo({ loginInfo });
    }),
  };
}
export type TownService = ReturnType<typeof createTownService>;
