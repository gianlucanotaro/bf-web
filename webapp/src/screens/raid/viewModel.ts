import type {
  FriendInfo, RaidChatLog, RaidFieldResp, RaidMissionEndResp, RaidMissionUserInfo, RaidRoomFriendGetResp,
  RaidRoomInfo, RaidRoomResp, RaidUserBagInfo, RaidUserInfo, RaidUserInfoResp, RaidUserPartyDeckInfo, RaidWorldInfo,
} from '../../api/generated.ts';
import type { ItemRow } from '../../battle/items.ts';
import { applyRaidFieldItem } from '../../battle/raid.ts';
import { loadTable } from '../../data/tables.ts';
import type { RaidRoomRef } from '../../game/services/raid.ts';

export const RAID_POLL_MS = 4_000;
export const RAID_FIELD_CHAT_POLL_MS = 5_000;
export const RAID_BAG_CAPACITY = 50;
const RAID_HEART_CAPACITY = 3;
const RAID_REFILL_COST = 1;

export interface RaidMissionMaster {
  id: number; name: string; rc_id: number; map_id: number; time_limit: number;
  unk1: number; unk2: number; description: string;
}
export interface RaidWorldMaster { id: number; name: string; interval_sec: number }
export interface RaidPointMaster { map_id: number; point_id: number; name: string; point_type: number; pos_x: number; pos_y: number }
export interface RaidRouteMaster { mission_id: number; unk1: number; unk2: number }
export interface RaidHarvestMaster { mission_id: number; point_id: number; count: number; item_info: string }
export interface RaidItemMaster extends ItemRow { max_stack: number }
export interface RaidRecipeMaster { id: number; item_id: number; materials: string; required_material_amount: number }

export async function loadRaidItemMasters() {
  const [items, recipes] = await Promise.all([
    loadTable<RaidItemMaster>('F_ITEM_MST', 'ItemMst'),
    loadTable<RaidRecipeMaster>('F_RECIPE_MST', 'ReceipeMst'),
  ]);
  return { items: new Map(items.map(item => [item.id, item])), recipes };
}

export async function loadRaidMasters() {
  const [worlds, missions, points, routes, harvests, playstyles, maps, bosses, encounters] = await Promise.all([
    loadTable<RaidWorldMaster>('F_RAID_WORLD_MST', 'RaidWorldMst'),
    loadTable<RaidMissionMaster>('F_RAID_MISSION_MST', 'RaidMissionMst'),
    loadTable<RaidPointMaster>('F_RAID_POINT_MST', 'RaidPointMst'),
    loadTable<RaidRouteMaster>('F_RAID_USER_ROUTE_MST', 'RaidUserRouteMst'),
    loadTable<RaidHarvestMaster>('F_RAID_MISSION_POINT_MST', 'RaidMissionPointMst'),
    loadTable<{ id: number; name: string }>('F_RAID_PLAYSTYLE_MST', 'RaidPlaystyleMst'),
    loadTable<{ map_id: number; name: string }>('F_RAID_MAP_MST', 'RaidMapMst'),
    loadTable<{ id: number; name: string }>('F_RAID_BOSS_MST', 'RaidBossMst'),
    loadTable<{ mission_id: number; mission_boss_id: number; boss_id: number }>('F_RAID_MISSION_BOSS_MST', 'RaidMissionBossMst'),
  ]);
  return { worlds, missions, points, routes, harvests, playstyles, maps, bosses, encounters };
}

export function raidEntry(user: RaidUserInfo) {
  if (user.agreement !== 1) return { kind: 'terms' } as const;
  if (user.open_flg !== 1) return { kind: 'closed' } as const;
  if (user.login_world_id && user.login_room_id) {
    return { kind: 'room', ref: { worldId: user.login_world_id, roomId: user.login_room_id } } as const;
  }
  return { kind: 'worlds' } as const;
}

export function raidWorlds(rows: readonly RaidWorldInfo[], masters: readonly RaidWorldMaster[]) {
  const byId = new Map(masters.map(row => [String(row.id), row]));
  return rows.map(row => {
    const master = byId.get(row.world_id);
    return {
      id: row.world_id, name: master?.name ?? `World ${row.world_id}`, open: row.open_flg === 1,
      crowded: row.crowded_percent, pollMs: master?.interval_sec ? master.interval_sec * 1_000 : RAID_POLL_MS,
    };
  });
}

export function raidMissions(reply: Pick<RaidUserInfoResp, 'permit' | 'clear'>, masters: readonly RaidMissionMaster[]) {
  const byId = new Map(masters.map(row => [String(row.id), row]));
  const cleared = new Set(reply.clear.map(row => row.mission_id));
  return reply.permit.map(row => ({
    id: row.mission_id, master: byId.get(row.mission_id), cleared: cleared.has(row.mission_id), timeLimit: row.time_limit,
  }));
}

/** A shared room reference for out-of-band invitations. Ask for the password separately. */
export function raidRoomCode(room: Pick<RaidRoomInfo, 'world_id' | 'room_id' | 'quick_start_flg'>) {
  return room.quick_start_flg === 1 ? undefined : `${room.world_id}:${room.room_id}`;
}

export function parseRaidRoomCode(input: string): RaidRoomRef | undefined {
  const match = /^([1-9]\d*):([1-9]\d*)$/.exec(input.trim());
  return match ? { worldId: match[1]!, roomId: match[2]! } : undefined;
}

export function raidLobby(reply: RaidRoomResp, userId: string) {
  const room = reply.rooms[0];
  const self = reply.members.find(row => row.user_id === userId);
  if (!room || !self) return { kind: 'gone' } as const;
  const ref = { worldId: room.world_id, roomId: room.room_id };
  if (self.kicked_flg === 1) return { kind: 'kicked', ref } as const;
  const run = { ...ref, runId: String(self.current_room_mission_id) };
  const isHost = room.master_user_id === userId;
  const active = room.mission_start_flg === 1;
  const canSortie = self.aube > 0;
  const action = self.mission_status >= 2 ? 'results'
    : self.mission_status === 1 ? 'sortie'
    : active ? (room.mission_joinable_rest_time > 0 && canSortie ? 'join-midway' : 'wait')
    : !canSortie ? 'refill'
    : isHost ? (room.mission_id && room.mission_id !== '0' ? 'start' : 'select-mission')
    : self.ready === 1 ? 'unready' : 'ready';
  return { kind: 'room', room, ref, self, run, isHost, action, members: reply.members.filter(row => row.kicked_flg !== 1) } as const;
}

function counts(csv: string) {
  const result = new Map<number, number>();
  for (const row of csv.split(',')) {
    const [id, count] = row.split(':').map(Number);
    if (id !== undefined && count !== undefined && id > 0 && count > 0) result.set(id, count);
  }
  return result;
}

export function raidField(reply: RaidFieldResp, userId: string, receivedAt: number, now = Date.now()) {
  const mission = reply.room_mission[0];
  const self = reply.mission_users.find(row => row.user_id === userId);
  const seconds = Math.max(0, Math.ceil(mission.rest_time - Math.max(0, now - receivedAt) / 1_000));
  const state = mission.result !== 1 ? 'results'
    : !self ? 'missing' : self.battle_num ? 'battle'
    : self.player_rest <= 0 ? 'no-hearts' : self.camp_flg === 1 ? 'camp' : 'field';
  const encounter = self && !self.boss_escape_limit && reply.bosses.find(row =>
    row.current_point === self.now_point && row.visible_flg === 1 && BigInt(row.now_hp) > 0n);
  return {
    mission, self, state, seconds, encounter: encounter || undefined,
    party: reply.party.filter(row => row.user_id === userId),
    bag: activeBagRows(reply.bag),
    harvests: counts(self?.search_info ?? ''),
  };
}

function activeBagRows(rows: readonly RaidUserBagInfo[] = []) {
  return rows.filter(row => Number.isSafeInteger(Number(row.item_id)) && Number(row.item_id) > 0 && row.item_num > 0);
}

function bagTotals(rows: readonly RaidUserBagInfo[] | undefined) {
  const totals = new Map<number, number>();
  for (const row of activeBagRows(rows)) {
    const id = Number(row.item_id);
    totals.set(id, (totals.get(id) ?? 0) + row.item_num);
  }
  return totals;
}

export function raidBag(rows: readonly RaidUserBagInfo[] | undefined, items: ReadonlyMap<number, RaidItemMaster>) {
  const stacks = activeBagRows(rows).sort((a, b) => a.frame_id - b.frame_id).map(row => {
    const item = items.get(Number(row.item_id));
    const maxStack = item ? Math.max(1, item.max_stack) : undefined;
    return { ...row, item, maxStack, full: maxStack !== undefined && row.item_num >= maxStack };
  });
  return { stacks, used: stacks.length, capacity: RAID_BAG_CAPACITY, free: Math.max(0, RAID_BAG_CAPACITY - stacks.length) };
}

/** Compare complete owner bag snapshots. Frames may change when the server reuses slots. */
export function raidBagFinds(previous: readonly RaidUserBagInfo[] | undefined, current: readonly RaidUserBagInfo[] | undefined) {
  const before = bagTotals(previous);
  return [...bagTotals(current)].flatMap(([itemId, count]) => {
    const gained = count - (before.get(itemId) ?? 0);
    return gained > 0 ? [{ itemId, count: gained }] : [];
  });
}

function raidMaterialCosts(csv: string) {
  const costs = new Map<number, number>();
  for (const entry of csv.split(',')) {
    if (!entry) continue;
    if (!/^\d+:\d+$/.test(entry)) return undefined;
    const [id = 0, count = 0] = entry.split(':').map(Number);
    if (id <= 0 || count <= 0 || id > 0x7fffffff || count > 0x7fffffff) return undefined;
    costs.set(id, (costs.get(id) ?? 0) + count);
  }
  return costs;
}

/** Availability describes the next craft from this snapshot. RaidItemMix produces one item per craft. */
export function raidMixRecipes(
  masters: Awaited<ReturnType<typeof loadRaidItemMasters>>, permitted: ReadonlySet<number>,
  bag: readonly RaidUserBagInfo[] | undefined,
) {
  const stock = bagTotals(bag);
  const bagFull = activeBagRows(bag).length >= RAID_BAG_CAPACITY;
  return [...masters.recipes].sort((a, b) => a.id - b.id).flatMap(recipe => {
    if (!permitted.has(recipe.id) || recipe.required_material_amount > 0) return [];
    const product = masters.items.get(recipe.item_id);
    if (!product || (product.item_type !== 1 && product.item_type !== 2)) return [];
    const costs = raidMaterialCosts(recipe.materials);
    if (!costs?.size) return [];
    const materials = [...costs].map(([itemId, need]) => ({
      itemId, need, have: stock.get(itemId) ?? 0, item: masters.items.get(itemId),
    }));
    const available = !bagFull && materials.every(row => row.have >= row.need);
    return [{ recipe, product, count: 1, materials, bagFull, available }];
  });
}

/** A unit is eligible if the field effect can change its state on any roll. */
export function raidFieldItemTargets(
  party: readonly RaidUserPartyDeckInfo[],
  item: Pick<ItemRow, 'target_area' | 'skill_type' | 'passive_skill_info'>,
  skillTiers?: ReadonlyMap<number, 1 | 2>,
) {
  const scope = Number(item.target_area) === 2 ? 'party' : 'unit';
  const targets = party.filter(row => applyRaidFieldItem([row], item, {
    targetSlot: row.disp_order, skillTiers, random: () => 1 - Number.EPSILON,
  })).sort((a, b) => a.disp_order - b.disp_order);
  return { scope, targets, available: targets.length > 0 };
}

/** Keep selectable friends. Favorites come first, then most recent logins, with server order for ties. */
export function raidHelpers(
  reply: RaidRoomFriendGetResp, userId: string, blocked: ReadonlySet<string> = new Set(),
): FriendInfo[] {
  return reply.friends.filter(row => row.friend_type === 1 && row.user_id && row.user_id !== '0'
    && row.user_id !== userId && row.unit_id > 0 && !blocked.has(row.user_id))
    .sort((a, b) => b.favorite - a.favorite || b.last_login_date - a.last_login_date);
}

export function raidPurchaseStates(
  user: Pick<RaidUserInfo, 'aube' | 'aube_max' | 'rest_timer'>, gems: number,
  run?: { result: number; self?: Pick<RaidMissionUserInfo, 'player_rest'> },
) {
  const make = (type: 100 | 101, current: number, max: number, restores: number, active: boolean) => {
    const state = !active ? 'unavailable' : current >= max ? 'full'
      : gems < RAID_REFILL_COST ? 'insufficient-gems' : 'available';
    return { type, current, max, restores, cost: restores > 0 ? RAID_REFILL_COST : 0, state } as const;
  };
  const hearts = run?.self?.player_rest ?? 0;
  const inRun = run?.result === 1 && run.self !== undefined;
  return {
    orbs: { ...make(100, user.aube, user.aube_max, Math.max(0, user.aube_max - user.aube), true), restTimer: user.rest_timer },
    hearts: make(101, hearts, RAID_HEART_CAPACITY, Number(inRun && hearts < RAID_HEART_CAPACITY), inRun),
  };
}

export function raidMap(
  mission: RaidMissionMaster, masters: Pick<Awaited<ReturnType<typeof loadRaidMasters>>, 'points' | 'routes' | 'harvests'>,
  from: number, harvested: ReadonlyMap<number, number>,
) {
  const connections = masters.routes.filter(row => row.mission_id === mission.id && row.unk1 !== row.unk2)
    .map(row => ({ from: row.unk1, to: row.unk2 }));
  const picks = new Map(masters.harvests.filter(row => row.mission_id === mission.id).map(row => [row.point_id, row.count]));
  const reachable = new Set<number>([from]);
  const queue = [from];
  for (const point of queue) {
    for (const edge of connections) {
      if (edge.from !== point || reachable.has(edge.to)) continue;
      reachable.add(edge.to);
      queue.push(edge.to);
    }
  }
  return {
    connections,
    points: masters.points.filter(row => row.map_id === mission.map_id).map(row => ({
      id: row.point_id, name: row.name, x: row.pos_x, y: row.pos_y, camp: row.point_type === 1,
      current: row.point_id === from, canMove: row.point_id !== from && reachable.has(row.point_id),
      picksLeft: Math.max(0, (picks.get(row.point_id) ?? 0) - (harvested.get(row.point_id) ?? 0)),
    })),
  };
}

export function raidChat(previous: readonly RaidChatLog[], incoming: readonly RaidChatLog[] = []) {
  const byId = new Map([...previous, ...incoming].map(row => [row.log_id, row]));
  const messages = [...byId.values()].sort((a, b) => {
    const left = BigInt(a.log_id), right = BigInt(b.log_id);
    return left === right ? 0 : left < right ? -1 : 1;
  }).slice(-200);
  return { messages, cursor: messages.at(-1)?.log_id ?? '0' };
}

export function raidResult(reply: RaidMissionEndResp) {
  return {
    outcome: reply.room_mission[0].result, firstClear: reply.result[0].first_clear_flg === 1,
    finishedBoss: reply.result[0].boss_finished,
    newClass: reply.rc_up[0].rc_up_flg === 1 ? reply.user[0].rc : undefined,
    rewards: (reply.rewards ?? []).map(row => ({
      ...row, destination: row.reward_type === 1 && (row.present_type === 3 || row.present_type === 11) ? 'wallet' : 'present-box',
    })),
  };
}
