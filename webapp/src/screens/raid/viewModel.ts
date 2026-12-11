import type {
  RaidChatLog, RaidFieldResp, RaidMissionEndResp, RaidRoomInfo, RaidRoomResp, RaidUserInfo, RaidUserInfoResp,
  RaidWorldInfo,
} from '../../api/generated.ts';
import { loadTable } from '../../data/tables.ts';
import type { RaidRoomRef } from '../../game/services/raid.ts';

export const RAID_POLL_MS = 4_000;
export const RAID_FIELD_CHAT_POLL_MS = 5_000;

export interface RaidMissionMaster {
  id: number; name: string; rc_id: number; map_id: number; time_limit: number;
  unk1: number; unk2: number; description: string;
}
export interface RaidWorldMaster { id: number; name: string; interval_sec: number }
export interface RaidPointMaster { map_id: number; point_id: number; name: string; point_type: number; pos_x: number; pos_y: number }
export interface RaidRouteMaster { mission_id: number; unk1: number; unk2: number }
export interface RaidHarvestMaster { mission_id: number; point_id: number; count: number }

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
    bag: (reply.bag ?? []).filter(row => row.item_id && row.item_num > 0),
    harvests: counts(self?.search_info ?? ''),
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
