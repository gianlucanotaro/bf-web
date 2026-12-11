import type { ApiReply, PermitPlace, PermitPlaceML, PermitPlaceSP, FriendInfo, ReinforcementInfo, UserArenaInfo, UserPartyDeckInfo, UserTeamArenaArchive } from '../api/generated.ts';
import type { Slices } from './store.ts';

// The mutable map stays private, including when a caller bypasses ReadonlyMap in JS.
function readonlyMap<K, V>(map: Map<K, V>): ReadonlyMap<K, V> {
  const view: ReadonlyMap<K, V> = Object.freeze({
    get size() { return map.size; },
    get: map.get.bind(map),
    has: map.has.bind(map),
    keys: map.keys.bind(map),
    values: map.values.bind(map),
    entries: map.entries.bind(map),
    [Symbol.iterator]: map[Symbol.iterator].bind(map),
    forEach(callback: (value: V, key: K, map: ReadonlyMap<K, V>) => void, thisArg?: unknown) {
      map.forEach((value, key) => callback.call(thisArg, value, key, view));
    },
  });
  return view;
}

// Decoded rows contain only plain objects, arrays and scalar values.
function freeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

function snapshot<T>(value: T): T {
  return freeze(structuredClone(value));
}

function equal(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object') return false;
  if (Array.isArray(left) !== Array.isArray(right)) return false;
  const entries = Object.entries(left);
  return entries.length === Object.keys(right).length && entries.every(([key, value]) =>
    Object.hasOwn(right, key) && equal(value, (right as Record<string, unknown>)[key]));
}

function merge<T extends object>(current: T, row?: T): T {
  const next = { ...current, ...row };
  return equal(current, next) ? current : snapshot(next);
}

function updateRows<K, V extends object>(
  current: ReadonlyMap<K, V>,
  rows: readonly V[] | undefined,
  keyOf: (row: V) => K,
  policy: 'snapshot' | 'insert' | 'merge',
): ReadonlyMap<K, V> {
  if (rows === undefined) return current;
  const next = policy === 'snapshot' ? new Map<K, V>() : new Map(current);
  for (const row of rows) {
    const key = keyOf(row);
    const existing = next.get(key);
    if (existing && policy === 'insert') continue;
    const updated = policy === 'merge' ? { ...existing, ...row } : row;
    const previous = current.get(key);
    next.set(key, previous && equal(previous, updated) ? previous : snapshot(updated));
  }
  if (next.size === current.size && [...next].every(([key, value]) => current.get(key) === value)) {
    return current;
  }
  return readonlyMap(next);
}

/** Permit channels replace independently: a channel that is absent from a reply keeps its previous contents. */
function permits(state: Slices, body: { permitPlace?: readonly PermitPlace[]; permitPlaceSP?: readonly PermitPlaceSP[]; permitPlaceML?: readonly PermitPlaceML[] }): Slices['permits'] {
  if (body.permitPlace === undefined && body.permitPlaceSP === undefined && body.permitPlaceML === undefined) return state.permits;
  return snapshot({
    loaded: true,
    at: Date.now(),
    permitPlace: body.permitPlace ?? state.permits.permitPlace,
    permitPlaceSP: body.permitPlaceSP ?? state.permits.permitPlaceSP,
    permitPlaceML: body.permitPlaceML ?? state.permits.permitPlaceML,
  });
}

function deckSlot(row: UserPartyDeckInfo): string {
  return [row.deck_type, row.deck_num, row.member_type, row.disp_order].join(':');
}

function social(state: Slices, friends?: readonly FriendInfo[], helpers?: readonly ReinforcementInfo[]) {
  return {
    friends: updateRows(state.friends, friends, row => row.user_id, 'snapshot'),
    helpers: helpers === undefined || equal(state.helpers, helpers) ? state.helpers : snapshot(helpers),
  };
}

function arena(
  state: Slices,
  standing: Readonly<UserArenaInfo> | undefined = state.arena.standing,
  archive: Readonly<UserTeamArenaArchive> | undefined = state.arena.archive,
): Slices['arena'] {
  const current = state.arena;
  const nextStanding = equal(current.standing, standing) ? current.standing : snapshot(standing);
  const nextArchive = equal(current.archive, archive) ? current.archive : snapshot(archive);
  if (nextStanding === current.standing && nextArchive === current.archive) return current;
  return Object.freeze({ standing: nextStanding, archive: nextArchive });
}

export function emptySlices(): Slices {
  return {
    user: Object.freeze({}), team: Object.freeze({}), arena: Object.freeze({}),
    units: readonlyMap(new Map()), items: readonlyMap(new Map()), decks: readonlyMap(new Map()),
    clearMissions: readonlyMap(new Map()), friends: readonlyMap(new Map()),
    favorites: readonlyMap(new Map()), presents: readonlyMap(new Map()),
    dailyLogin: Object.freeze({}), loginCampaign: Object.freeze({}),
    helpers: Object.freeze([]), gifts: readonlyMap(new Map()), equip: readonlyMap(new Map()), recipes: readonlyMap(new Map()),
    townFacilities: readonlyMap(new Map()), townLocations: readonlyMap(new Map()),
    itemFavorites: readonlyMap(new Map()), townDetails: readonlyMap(new Map()), sounds: readonlyMap(new Map()), eventTokens: readonlyMap(new Map()),
    dungeonKeys: readonlyMap(new Map()), scenarios: Object.freeze(new Set<number>()), trialDecks: Object.freeze([]),
    permits: Object.freeze({ loaded: false, at: 0, permitPlace: Object.freeze([]), permitPlaceSP: Object.freeze([]), permitPlaceML: Object.freeze([]) }),
  };
}

export function applyResponseSections(state: Slices, reply: ApiReply): Slices {
  switch (reply.requestClass) {
    case 'InitializeRequest':
      // Progression remains on the Initialize reply for header consumers.
      return { ...state, user: merge(state.user, reply.body.loginInfo[0]),
        dailyLogin: merge(state.dailyLogin, reply.body.dailyLoginRewards) };
    case 'GetUserInfoRequest': {
      const body = reply.body;
      return {
        ...state,
        user: merge(state.user, body.loginInfo?.[0]),
        team: merge(state.team, body.teamInfo?.[0]),
        arena: arena(state, body.arenaInfo?.[0], body.arena_archive?.[0]),
        units: updateRows(state.units, body.unitInfo, row => String(row.user_unit_id), 'snapshot'),
        items: updateRows(state.items, body.warehouseInfo, row => row.instance_id, 'snapshot'),
        decks: updateRows(state.decks, body.partyDeckInfo, deckSlot, 'snapshot'),
        clearMissions: updateRows(state.clearMissions, body.clearMissionInfo, row => row.mission_id, 'snapshot'),
        favorites: updateRows(state.favorites, body.favorite, row => String(row.user_unit_id), 'snapshot'),
        loginCampaign: merge(state.loginCampaign, body.campaignInfo?.[0]),
        gifts: updateRows(state.gifts, body.giftInfo, row => row.gift_identify_id, 'snapshot'),
        equip: updateRows(state.equip, body.equipInfo, row => row.disp_order, 'snapshot'),
        recipes: updateRows(state.recipes, body.permitReceipes, row => row.recipe_id, 'snapshot'),
        townFacilities: updateRows(state.townFacilities, body.townFacilityInfo, row => row.facility_id, 'snapshot'),
        townLocations: updateRows(state.townLocations, body.townLocationInfo, row => row.location_id, 'snapshot'),
        itemFavorites: updateRows(state.itemFavorites, body.itemFavorite, row => row.instance_id, 'snapshot'),
        townDetails: updateRows(state.townDetails, body.townLocationDetail, row => row.location_id, 'snapshot'),
        sounds: updateRows(state.sounds, body.soundInfo, row => row.sound_id, 'snapshot'),
        eventTokens: updateRows(state.eventTokens, body.eventTokenInfo, row => row.token_id, 'snapshot'),
        dungeonKeys: updateRows(state.dungeonKeys, body.dungeonKeyInfo, row => row.dungeon_key_id, 'snapshot'),
        permits: permits(state, body),
      };
    }
    case 'ArenaInfoRequest':
      return {
        ...state,
        team: merge(state.team, reply.body.team_info[0]),
        arena: arena(state, reply.body.arena_info[0]),
      };
    case 'ArenaBattleEndRequest': {
      const standing = reply.body.arena_info[0];
      const entries = state.arena.standing?.battle_cnt ?? -1;
      // A settled battle can return a cached wallet and orb snapshot on a retry.
      if (standing && entries > standing.battle_cnt) return state;
      return {
        ...state,
        team: standing && entries === standing.battle_cnt ? state.team : merge(state.team, reply.body.team_info[0]),
        arena: arena(state, standing, reply.body.arena_archive[0]),
      };
    }
    case 'ArenaStartRequest':
    case 'ArenaRetireRequest':
      return { ...state, arena: arena(state, reply.body.arena_info?.[0]) };
    case 'ArenaBattleStartRequest':
    case 'ArenaBattleRestartRequest':
    case 'ColosseumBattleStartRequest':
    case 'ColosseumBattleRestartRequest':
    case 'ShopUseRequest':
      return { ...state, team: merge(state.team, reply.body.team_info[0]) };
    case 'MissionEndRequest': {
      const body = reply.body;
      return {
        ...state,
        user: merge(state.user, body.loginInfo?.[0]),
        team: merge(state.team, body.team_info?.[0]),
        units: updateRows(state.units, body.unit_info, row => String(row.user_unit_id), 'insert'),
        items: updateRows(state.items, body.warehouse_info, row => row.instance_id, 'snapshot'),
        clearMissions: updateRows(state.clearMissions, body.clear_mission_info, row => row.mission_id, 'merge'),
        equip: updateRows(state.equip, body.equip_info, row => row.disp_order, 'snapshot'),
        recipes: updateRows(state.recipes, body.permit_receipes, row => row.recipe_id, 'snapshot'),
        itemFavorites: updateRows(state.itemFavorites, body.item_favorite, row => row.instance_id, 'snapshot'),
        permits: permits(state, body),
      };
    }
    case 'TownFacilityUpdateRequest':
      return {
        ...state,
        team: merge(state.team, reply.body.team_info?.[0]),
        recipes: updateRows(state.recipes, reply.body.permitReceipes, row => row.recipe_id, 'snapshot'),
        townDetails: updateRows(state.townDetails, reply.body.townLocationDetail, row => row.location_id, 'snapshot'),
      };
    case 'TrialDeckGetRequest':
      return { ...state, trialDecks: Object.freeze([...(reply.body.decks ?? [])]) };
    case 'TrialDeckEditRequest': // the edit's reply may be an empty ack: then the stored squads stay as they were until the next Get
      return reply.body.decks ? { ...state, trialDecks: Object.freeze([...reply.body.decks]) } : state;
    case 'GetScenarioPlayingInfoRequest':
      return { ...state, scenarios: Object.freeze(new Set(reply.body.scenarios.map(s => s.scenario_id))) };
    case 'GetDistributeDungeonKeyInfoRequest':
    case 'DungeonKeyReceiptRequest':
      return { ...state, dungeonKeys: updateRows(state.dungeonKeys, reply.body.keys, row => row.dungeon_key_id, 'snapshot') };
    case 'DungeonKeyUseRequest':
      return { ...state, dungeonKeys: updateRows(state.dungeonKeys, reply.body.keys, row => row.dungeon_key_id, 'snapshot'), permits: permits(state, reply.body) };
    case 'UpdatePermitPlaceInfoRequest':
      return { ...state, permits: permits(state, reply.body) };
    case 'EventTokenInfoRequest':
      return { ...state, eventTokens: updateRows(state.eventTokens, reply.body.event_token_info, row => row.token_id, 'snapshot') };
    case 'EventTokenExchangeInfoRequest':
    case 'EventTokenExchangePurchaseRequest':
      return {
        ...state,
        team: merge(state.team, reply.body.team_info?.[0]),
        eventTokens: updateRows(state.eventTokens, reply.body.event_token_info, row => row.token_id, 'snapshot'),
      };
    case 'GuildTradeRequest':
      return {
        ...state,
        team: merge(state.team, reply.body.team_info?.[0]),
        units: updateRows(state.units, reply.body.unit_info, row => String(row.user_unit_id), 'insert'),
        items: updateRows(state.items, reply.body.warehouse_info, row => row.instance_id, 'snapshot'),
        itemFavorites: updateRows(state.itemFavorites, reply.body.item_favorite, row => row.instance_id, 'snapshot'),
      };
    case 'GachaActionRequest':
      return {
        ...state,
        team: merge(state.team, reply.body.team_info?.[0]),
        units: updateRows(state.units, reply.body.unit_info, row => String(row.user_unit_id), 'insert'),
      };
    case 'PresentListRequest':
      return {
        ...state,
        presents: updateRows(state.presents, reply.body.presents, row => row.present_id, 'snapshot'),
      };
    case 'PresentReceiptRequest': {
      const body = reply.body;
      return {
        ...state,
        presents: updateRows(state.presents, body.presents, row => row.present_id, 'snapshot'),
        team: merge(state.team, body.teamInfo[0]),
        units: updateRows(state.units, body.unit_info, row => String(row.user_unit_id), 'insert'),
        items: updateRows(state.items, body.warehouse_info, row => row.instance_id, 'snapshot'),
      };
    }
    case 'FriendGetRequest':
      return { ...state, ...social(state, reply.body.friend_info, reply.body.reinforce_info) };
    case 'FriendSearchRequest':
    case 'FriendGetAgreeRequest':
    case 'FriendApplyRequest':
    case 'FriendAgreeRequest':
    case 'FriendRefuseRequest':
    case 'FriendDeleteRequest':
      return { ...state, ...social(state, reply.body.friend_info) };
    case 'UnitMixRequest':
    case 'UnitEvoRequest': {
      const body = reply.body;
      return {
        ...state,
        ...social(state, body.helper_friends, body.helper_list),
        team: merge(state.team, body.team_info[0]),
        units: body.unit_refresh !== undefined
          ? updateRows(state.units, body.unit_refresh, row => String(row.user_unit_id), 'snapshot')
          : updateRows(state.units, reply.requestClass === 'UnitMixRequest' ? reply.body.unit_update : undefined,
            row => String(row.user_unit_id), 'insert'),
        items: updateRows(state.items, body.warehouse_info, row => row.instance_id, 'snapshot'),
      };
    }
    case 'UnitFavoriteRequest':
      // The reply echoes requested flags. GetUserInfo reads the persisted locks and unit art.
      return { ...state, ...social(state, reply.body.helper_friends, reply.body.helper_list) };
    case 'UnitSellRequest':
      return {
        ...state,
        team: merge(state.team, reply.body.team_info[0]),
        items: updateRows(state.items, reply.body.warehouse_info, row => row.instance_id, 'snapshot'),
      };
    case 'GetGiftInfoRequest':
    case 'FixGiftInfoRequest':
      return {
        ...state,
        gifts: updateRows(state.gifts, reply.body.giftInfo, row => row.gift_identify_id, 'snapshot'),
      };
    case 'DailyLoginRequest':
      return {
        ...state,
        dailyLogin: merge(state.dailyLogin, reply.body.dailyLoginRewards),
        team: merge(state.team, reply.body.team_info[0]),
        units: updateRows(state.units, reply.body.unit_info, row => String(row.user_unit_id), 'insert'),
        items: updateRows(state.items, reply.body.warehouse_info, row => row.instance_id, 'snapshot'),
      };
    case 'UserLoginCampaignInfoRequest':
      return { ...state, loginCampaign: merge(state.loginCampaign, reply.body.campaign_info?.[0]) };
    default:
      return state;
  }
}
