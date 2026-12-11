import type {
  Api, FriendInfo, LoginInfoReq, RaidBattleSummary, RaidEventInput, RaidHelperInput,
  RaidPartyInput, RaidRoomInput, UserEquipItemInfo,
} from '../../api/generated.ts';
import { buildRaidParty, type RaidHelper } from '../../battle/raid.ts';
import type { Store } from '../store.ts';
import { singleFlight } from './mutation.ts';

export interface RaidRoomRef {
  worldId: string;
  roomId: string;
}

export interface RaidRunRef extends RaidRoomRef {
  runId: string;
}

export interface RaidBattleRef extends RaidRunRef {
  serial: string;
  bossId: string;
}

export interface RaidRoomSettings {
  missionId?: string;
  playstyleId?: string;
  comment?: string;
  password?: string;
  minRc?: number;
  minLevel?: number;
  autoJoin?: boolean;
  midway?: boolean;
  allowKick?: boolean;
}

export interface RaidBattleUpdate {
  battle: RaidBattleRef;
  events?: readonly RaidEventInput[];
  party?: readonly RaidPartyInput[];
}

function roomKey({ worldId, roomId }: RaidRoomRef) {
  return { world_id: worldId, room_id: roomId };
}

function runKey(ref: RaidRunRef) {
  return { room: [roomKey(ref)], run: [{ run_id: ref.runId }] } as const;
}

function battleKey(ref: RaidBattleRef) {
  return { ...runKey(ref), battle: [{ serial: ref.serial, boss_id: ref.bossId }] } as const;
}

function roomForm(settings: RaidRoomSettings): RaidRoomInput {
  return {
    mission_id: settings.missionId ?? '',
    playstyle_id: settings.playstyleId ?? '1',
    comment: settings.comment ?? '',
    min_rc: settings.minRc ?? 1,
    min_lv: String(settings.minLevel ?? 1),
    quick_matching_flg: Number(settings.autoJoin ?? false),
    midway_joinable_flg: Number(settings.midway ?? false),
    kick_flg: Number(settings.allowKick ?? false),
    ...(settings.password !== undefined && { password: settings.password, apply_password: 1 }),
  };
}

export function createRaidService(
  getApi: () => Api,
  getIdentity: () => LoginInfoReq,
  store: Pick<Store, 'get'>,
) {
  const login = () => ({ login_info: [{ ...getIdentity() }] } as const);
  const userId = () => {
    const id = getIdentity().user_id;
    if (!id) throw new Error('Raid requires a player profile');
    return id;
  };
  const room = (ref: RaidRoomRef) => ({ ...login(), room: [roomKey(ref)] } as const);
  const run = (ref: RaidRunRef) => ({ ...login(), ...runKey(ref) });
  const closeRun = (ref: RaidRunRef & { quick?: boolean }) =>
    ({ ...run(ref), quick: [{ quick_start: Number(ref.quick ?? false) }] } as const);
  const cursor = (after: string) => ({ cursor: [{ log_id: after }] } as const);

  const saveRoom = singleFlight((input: RaidRoomInput) =>
    getApi().raidUpDataRoomInfo({ ...login(), room: [input] }));
  const pollRoom = singleFlight(({ ref, after }: { ref: RaidRoomRef; after: string }) =>
    getApi().raidRoomInfo({ ...room(ref), ...cursor(after) }));
  const pollField = singleFlight(({ ref, after, point }: { ref: RaidRunRef; after: string; point?: number }) =>
    getApi().raidMissionInfo({
      ...run(ref), ...cursor(after), ...(point !== undefined && { move: [{ now_point: point }] }),
    }));
  const start = singleFlight(async (input: RaidRoomRef & {
    masterId: string; deckNumber?: number; helper?: RaidHelper; resume?: boolean; party?: readonly RaidPartyInput[];
  }) => {
    const id = userId();
    const api = getApi();
    const body = room(input);
    const party = input.party ?? (input.resume ? [] : (await buildRaidParty(store, id, input.deckNumber, input.helper)).rows);
    return api.raidMissionStart({ ...body, room: [{ ...roomKey(input), master_user_id: input.masterId }], party });
  });
  const camp = singleFlight(({ ref, step }: { ref: RaidRunRef; step: 'start' | 'rest' | 'end' }) => {
    const api = getApi();
    const body = run(ref);
    switch (step) {
      case 'start': return api.raidCampRestStart(body);
      case 'rest': return api.raidCampRestGet(body);
      case 'end': return api.raidCampRestEnd(body);
    }
  });

  return {
    info: () => getApi().raidUserInfo(login()),
    acceptTerms: singleFlight((_input: void) => getApi().raidAgreement(login())),
    worlds: () => getApi().raidWorloInfo(login()),
    searchRooms: async (filters: RaidRoomInput = {}) => {
      const reply = await getApi().raidRoomList({
        ...login(), room: [{ kick_flg: -1, midway_joinable_flg: -1, search_type: 1, ...filters }],
      });
      return reply.rooms.filter(row => row.room_id !== '' && row.room_id !== '0' && row.enterable_flg === 1);
    },
    createRoom: (worldId: string, settings: RaidRoomSettings) =>
      saveRoom({ ...roomForm(settings), world_id: worldId, ope_type: 1 }),
    editRoom: (ref: RaidRoomRef, settings: RaidRoomSettings) =>
      saveRoom({ ...roomForm(settings), ...roomKey(ref), ope_type: 2 }),
    joinRoom: singleFlight((ref: RaidRoomRef & { password?: string }) =>
      getApi().raidEnter({ ...login(), room: [{ ...roomKey(ref), password: ref.password ?? '' }] })),
    pollRoom: (ref: RaidRoomRef, after = '0') => pollRoom({ ref, after }),
    leaveRoom: singleFlight((ref: RaidRoomRef) => getApi().raidExit(room(ref))),
    dissolveRoom: singleFlight((ref: RaidRoomRef) => getApi().raidRoomDissolve(room(ref))),
    selectMission: singleFlight((ref: RaidRoomRef & { missionId: string; masterId: string }) =>
      getApi().raidMissionSelect({
        ...login(), room: [{ ...roomKey(ref), mission_id: ref.missionId, master_user_id: ref.masterId }],
      })),
    setReady: singleFlight(({ ref, ready }: { ref: RaidRoomRef; ready: 0 | 1 | 2 }) =>
      getApi().raidUpDataUserReady({ ...room(ref), member: [{ user_id: userId(), ready }] })),
    kick: singleFlight(({ ref, targetId }: { ref: RaidRoomRef; targetId: string }) =>
      getApi().raidRoomKick({ ...room(ref), member: [{ user_id: targetId }] })),
    helpers: (worldId: string) => getApi().raidRoomFriendGet({ ...login(), room: [{ world_id: worldId }] }),
    selectHelper: singleFlight(({ ref, helper }: { ref: RaidRoomRef; helper: RaidHelperInput }) =>
      getApi().raidFrlendSelect({ ...room(ref), helper: [helper] })),
    removeHelper: singleFlight((ref: RaidRoomRef) => getApi().raidFriendRemove(room(ref))),
    quickStart: singleFlight(({ worldId, missionId, helper }: { worldId: string; missionId: string; helper?: FriendInfo }) =>
      getApi().raidQuickStart({
        ...login(), room: [{ world_id: worldId, mission_id: missionId }], ...(helper && { helper: [helper] }),
      })),
    getChat: (ref: RaidRoomRef, after = '0') => getApi().raidGetChatLog({ ...room(ref), ...cursor(after) }),
    sendStamp: singleFlight(({ ref, stampId, type = '2', after = '0' }: {
      ref: RaidRoomRef; stampId: number; type?: '2' | '5'; after?: string;
    }) => getApi().raidSendChat({ ...room(ref), ...cursor(after), stamp: [{ chat_type: type, content: String(stampId) }] })),
    setBlocked: singleFlight(({ targetId, blocked }: { targetId: string; blocked: boolean }) =>
      getApi().raidUpdateBlackList({ ...login(), target: [{ target_id: targetId, op: blocked ? 1 : 3 }] })),
    records: () => getApi().raidGetPlayerInfo(login()),
    start,
    pollField: (ref: RaidRunRef, after = '0') => pollField({ ref, after }),
    move: (ref: RaidRunRef, point: number, after = '0') => pollField({ ref, after, point }),
    pollOverlay: (ref: RaidRunRef) => getApi().raidMissionInfoLight(run(ref)),
    startBattle: singleFlight((ref: RaidRunRef & { missionId: string; point: number; bossId?: string }) =>
      getApi().raidMissionBattleStart({
        ...room(ref), start: [{ user_id: userId(), mission_id: ref.missionId }],
        plan: [{ run_id: ref.runId, point_num: ref.point, boss_id: ref.bossId ?? '' }],
      })),
    restartBattle: singleFlight((ref: RaidBattleRef) => getApi().raidMissionBattleRestart({
      ...login(), ...battleKey(ref),
    })),
    updateBattle: singleFlight(({ battle, ...report }: RaidBattleUpdate) =>
      getApi().raidUpdateProgress({ ...login(), ...battleKey(battle), ...report })),
    updateFieldParty: singleFlight(({ ref, party }: { ref: RaidRunRef; party: readonly RaidPartyInput[] }) =>
      getApi().raidUpdateProgress({ ...run(ref), party })),
    endBattle: singleFlight(({ battle, summary, ...report }: RaidBattleUpdate & { summary?: RaidBattleSummary }) =>
      getApi().raidMissionBattleEnd({ ...login(), ...battleKey(battle), ...report, ...(summary && { summary: [summary] }) })),
    collect: singleFlight((ref: RaidRunRef & { quick?: boolean }) => getApi().raidMissionEnd(closeRun(ref))),
    retire: singleFlight((ref: RaidRunRef & { quick?: boolean }) => getApi().raidMissionExit(closeRun(ref))),
    camp,
    harvest: singleFlight(({ ref, point }: { ref: RaidRunRef; point: number }) =>
      getApi().raidMissionHarvest({ ...run(ref), move: [{ search_info: `${point}:1` }] })),
    saveRoomItems: singleFlight(({ itemSet, reserve }: {
      itemSet: readonly UserEquipItemInfo[]; reserve: readonly UserEquipItemInfo[];
    }) => getApi().raidRoonItemEdit({ ...login(), item_set: itemSet, item_reserve: reserve })),
    saveFieldItems: singleFlight(({ ref, itemSet }: { ref: RaidRunRef; itemSet: readonly UserEquipItemInfo[] }) =>
      getApi().raidItemEdit({ ...run(ref), item_set: itemSet })),
    mixItems: singleFlight(({ ref, orders }: { ref: RaidRunRef; orders: readonly { recipeId: number; count: number }[] }) =>
      getApi().raidItemMix({ ...run(ref), mix: [{ recipes: orders.map(o => `${o.recipeId}:${o.count}`).join(',') }] })),
    discardItem: singleFlight(({ ref, frameId, count }: { ref: RaidRunRef; frameId: number; count: number }) =>
      getApi().raidItemDelete({ ...run(ref), delete: [{ frame_id: frameId, item_num: count }] })),
    useItem: singleFlight(({ ref, itemId, fromBag, targetOrCount = 1, fieldEffect, party }: {
      ref: RaidRunRef; itemId: string; fromBag: boolean; targetOrCount?: number;
      fieldEffect?: boolean; party?: readonly RaidPartyInput[];
    }) => {
      const api = getApi();
      const body = {
        ...run(ref), ...(party && { party }),
        item: [{ item_id: itemId, user_id: userId(), from_bag: Number(fromBag), target_or_count: targetOrCount }],
      } as const;
      return fieldEffect ? api.raidLimitedUseItem(body) : api.raidMissionUseItem(body);
    }),
    refill: singleFlight((input: { kind: 'orbs'; cost: number } | { kind: 'hearts'; cost: number; ref: RaidRunRef }) =>
      getApi().raidShopUse({
        ...login(), ...(input.kind === 'hearts' && runKey(input.ref)),
        purchase: [{ type: input.kind === 'orbs' ? 100 : 101, cost: input.cost }],
      })),
    // Refresh account slices after collecting, exchanging items with the warehouse, or buying refills.
    refreshAccount: () => getApi().getUserInfo({ loginInfo: login().login_info }),
  };
}

export type RaidService = ReturnType<typeof createRaidService>;
