import type { ApiReply, UserPartyDeckInfo } from '../api/generated.ts';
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

function deckSlot(row: UserPartyDeckInfo): string {
  return [row.deck_type, row.deck_num, row.member_type, row.disp_order].join(':');
}

export function emptySlices(): Slices {
  return {
    user: Object.freeze({}), team: Object.freeze({}),
    units: readonlyMap(new Map()), items: readonlyMap(new Map()), decks: readonlyMap(new Map()),
    clearMissions: readonlyMap(new Map()), friends: readonlyMap(new Map()),
    helpers: Object.freeze([]), gifts: readonlyMap(new Map()),
  };
}

export function applyResponseSections(state: Slices, reply: ApiReply): Slices {
  switch (reply.requestClass) {
    case 'InitializeRequest':
      // Progression remains on the Initialize reply for header consumers.
      return { ...state, user: merge(state.user, reply.body.loginInfo[0]) };
    case 'GetUserInfoRequest': {
      const body = reply.body;
      return {
        ...state,
        user: merge(state.user, body.loginInfo?.[0]),
        team: merge(state.team, body.teamInfo?.[0]),
        units: updateRows(state.units, body.unitInfo, row => String(row.user_unit_id), 'snapshot'),
        items: updateRows(state.items, body.warehouseInfo, row => row.instance_id, 'snapshot'),
        decks: updateRows(state.decks, body.partyDeckInfo, deckSlot, 'snapshot'),
        clearMissions: updateRows(state.clearMissions, body.clearMissionInfo, row => row.mission_id, 'snapshot'),
        gifts: updateRows(state.gifts, body.giftInfo, row => row.gift_identify_id, 'snapshot'),
      };
    }
    case 'MissionEndRequest': {
      const body = reply.body;
      return {
        ...state,
        user: merge(state.user, body.loginInfo?.[0]),
        team: merge(state.team, body.team_info?.[0]),
        units: updateRows(state.units, body.unit_info, row => String(row.user_unit_id), 'insert'),
        items: updateRows(state.items, body.warehouse_info, row => row.instance_id, 'snapshot'),
        clearMissions: updateRows(state.clearMissions, body.clear_mission_info, row => row.mission_id, 'merge'),
      };
    }
    case 'GachaActionRequest':
      return {
        ...state,
        team: merge(state.team, reply.body.team_info?.[0]),
        units: updateRows(state.units, reply.body.unit_info, row => String(row.user_unit_id), 'insert'),
      };
    case 'PresentReceiptRequest': {
      // Paid presents: HUD currency, new units, and the complete warehouse when items were paid.
      const body = reply.body;
      return {
        ...state,
        team: merge(state.team, body.teamInfo[0]),
        units: updateRows(state.units, body.unit_info, row => String(row.user_unit_id), 'insert'),
        items: updateRows(state.items, body.warehouse_info, row => row.instance_id, 'snapshot'),
      };
    }
    case 'FriendGetRequest': {
      const body = reply.body;
      return {
        ...state,
        friends: updateRows(state.friends, body.friend_info, row => row.user_id, 'snapshot'),
        helpers: body.reinforce_info === undefined || equal(state.helpers, body.reinforce_info)
          ? state.helpers : snapshot(body.reinforce_info),
      };
    }
    // The typed API does not yet expose UnitMix/UnitEvo unit_refresh or
    // GetGiftInfo giftInfo. Both are snapshot policies once those joins are enabled.
    // Reconcile UnitSell and DeckEdit with GetUserInfo. FriendDelete needs its
    // returned social snapshot or FriendGet. None supplies a generic tombstone.
    default:
      return state;
  }
}
