import type {
  ApiReply, DailyLoginRewardsUserInfo, FriendInfo, LoginInfoResp, ReinforcementInfo, UserClearMissionInfo,
  UserEquipItemInfo, UserFavorite, UserGiftInfo, UserLoginCampaignInfo, UserPresentInfo, UserPartyDeckInfo, UserTeamInfo, UserUnitInfo, UserWarehouseInfo,
} from '../api/generated.ts';
import { applyResponseSections, emptySlices } from './responseSections.ts';

export interface Slices {
  user: Readonly<Partial<LoginInfoResp>>;
  team: Readonly<Partial<UserTeamInfo>>;
  units: ReadonlyMap<string, Readonly<UserUnitInfo>>;
  items: ReadonlyMap<number, Readonly<UserWarehouseInfo>>;
  decks: ReadonlyMap<string, Readonly<UserPartyDeckInfo>>;
  clearMissions: ReadonlyMap<number, Readonly<UserClearMissionInfo>>;
  friends: ReadonlyMap<string, Readonly<FriendInfo>>;
  helpers: readonly ReinforcementInfo[];
  favorites: ReadonlyMap<string, Readonly<UserFavorite>>;
  presents: ReadonlyMap<string, Readonly<UserPresentInfo>>;
  dailyLogin: Readonly<Partial<DailyLoginRewardsUserInfo>>;
  loginCampaign: Readonly<Partial<UserLoginCampaignInfo>>;
  gifts: ReadonlyMap<number, Readonly<UserGiftInfo>>;
  /** The battle item bar (loadout), keyed by disp_order. */
  equip: ReadonlyMap<number, Readonly<UserEquipItemInfo>>;
}

export interface Store {
  get<K extends keyof Slices>(slice: K): Slices[K];
  subscribe<K extends keyof Slices>(slice: K, listener: (value: Slices[K]) => void): () => void;
  applyResponse(reply: ApiReply): void;
  reset(): void;
}

export function createStore(): Store {
  const empty = emptySlices();
  let state = empty;
  const listeners = new Map<keyof Slices, Set<() => void>>();

  function publish(next: Slices): void {
    const previous = state;
    state = next;
    for (const [slice, subscriptions] of listeners) {
      if (previous[slice] === next[slice]) continue;
      for (const notify of [...subscriptions]) {
        if (subscriptions.has(notify)) notify();
      }
    }
  }

  return {
    get: slice => state[slice],
    subscribe(slice, listener) {
      const subscriptions = listeners.get(slice) ?? new Set<() => void>();
      listeners.set(slice, subscriptions);
      const notify = () => listener(state[slice]);
      subscriptions.add(notify);
      return () => { subscriptions.delete(notify); };
    },
    applyResponse: reply => publish(applyResponseSections(state, reply)),
    reset() {
      const next = { ...state };
      function clear<K extends keyof Slices>(slice: K): void {
        // A different already-empty snapshot is still the current slice.
        const value = state[slice];
        const size = 'size' in value ? value.size : Object.keys(value).length;
        if (size > 0) next[slice] = empty[slice];
      }
      for (const slice of Object.keys(empty) as (keyof Slices)[]) clear(slice);
      publish(next);
    },
  };
}
