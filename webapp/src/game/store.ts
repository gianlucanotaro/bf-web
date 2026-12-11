import type {
  ApiReply, DailyLoginRewardsUserInfo, FriendInfo, LoginInfoResp, ReinforcementInfo, UserArenaInfo, UserClearMissionInfo, UserTeamArenaArchive,
  EventTokenInfo, TrialDeckRow, UserScenarioInfo, ItemFavorite, PermitPlace, PermitPlaceML, PermitPlaceSP, UserDungeonKeyInfo, PermitReceipe, UserSoundInfo, UserTownLocationDetail, UserTownFacilityInfo, UserTownLocationInfo, UserEquipItemInfo, UserFavorite, UserGiftInfo, UserLoginCampaignInfo, UserPresentInfo, UserPartyDeckInfo, UserTeamInfo, UserUnitInfo, UserWarehouseInfo,
} from '../api/generated.ts';
import { applyResponseSections, emptySlices } from './responseSections.ts';

export interface Slices {
  user: Readonly<Partial<LoginInfoResp>>;
  team: Readonly<Partial<UserTeamInfo>>;
  arena: Readonly<{ standing?: Readonly<UserArenaInfo>; archive?: Readonly<UserTeamArenaArchive> }>;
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
  /** Synthesis recipes the town facilities have unlocked (PermitReceipe), keyed by recipe id. */
  recipes: ReadonlyMap<number, Readonly<PermitReceipe>>;
  /** My Town: facility levels and location levels (the update request resends both). */
  townFacilities: ReadonlyMap<number, Readonly<UserTownFacilityInfo>>;
  townLocations: ReadonlyMap<number, Readonly<UserTownLocationInfo>>;
  /** Locked warehouse rows (ItemFavorite), keyed by instance id; locked rows cannot be sold. */
  itemFavorites: ReadonlyMap<number, Readonly<ItemFavorite>>;
  /** Town resource tiles: remaining taps and the pre-rolled loot, keyed by location id. */
  townDetails: ReadonlyMap<number, Readonly<UserTownLocationDetail>>;
  /** Music House tracks you own, keyed by sound id. */
  sounds: ReadonlyMap<number, Readonly<UserSoundInfo>>;
  /** Event-token balances (Event Bazaar currencies); timeleft 0 = not featured now, -1 = permanent. */
  eventTokens: ReadonlyMap<number, Readonly<EventTokenInfo>>;
  /** The player's dungeon keys (Metal / Jewel / Imp), keyed by DungeonKeyMst id. */
  /** Story scenes (cutscenes) the player has seen, by scenario id. */
  scenarios: ReadonlySet<number>;
  /** The Trial Zone squads as the server stores them (deck_num 0-2; 10 and 99 belong to other trial kinds). */
  trialDecks: readonly TrialDeckRow[];
  dungeonKeys: ReadonlyMap<number, Readonly<UserDungeonKeyInfo>>;
  /** The server's current permit snapshot (the three channels replace independently); `loaded` once any arrived. */
  permits: Readonly<{ loaded: boolean; /** Date.now() when the snapshot arrived (time_limit counts down from here). */ at: number; permitPlace: readonly PermitPlace[]; permitPlaceSP: readonly PermitPlaceSP[]; permitPlaceML: readonly PermitPlaceML[] }>;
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
