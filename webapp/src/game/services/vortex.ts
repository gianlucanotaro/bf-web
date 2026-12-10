import type { Api, LoginInfoReq } from '../../api/generated.ts';
import { singleFlight } from './mutation.ts';

type VortexApi = Pick<Api, 'getDistributeDungeonKeyInfo' | 'dungeonKeyReceipt' | 'dungeonKeyUse' | 'updatePermitPlaceInfo' | 'getUserInfo'>;

/** The Vortex key economy: refresh the key counts, claim the daily key, spend keys to open a parade. */
export function createVortexService(getApi: () => VortexApi, getIdentity: () => LoginInfoReq) {
  const identity = () => [{ ...getIdentity() }] as const;
  return {
    refresh: async () => { await getApi().getDistributeDungeonKeyInfo({ loginInfo: identity() }); },
    receive: singleFlight(async (keyId: number) => {
      await getApi().dungeonKeyReceipt({ loginInfo: identity(), receipt: [{ unk: 0, dungeon_key_id: keyId }] });
    }),
    /** Spend `count` of a key; the reply replaces the key counts and the permit snapshot (the opened parade appears in it). */
    use: singleFlight(async ({ keyId, count }: { keyId: number; count: number }) => {
      await getApi().dungeonKeyUse({ loginInfo: identity(), use: [{ use_count: count, dungeon_key_id: keyId }] });
    }),
    permits: async () => { await getApi().updatePermitPlaceInfo({ login_info: identity() }); },
  };
}
export type VortexService = ReturnType<typeof createVortexService>;
