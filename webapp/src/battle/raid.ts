import type {
  FriendInfo, RaidBattleOpenResp, RaidBattleSummary, RaidEventInput, RaidFieldResp, RaidPartyInput,
  RaidUserPartyDeckInfo,
} from '../api/generated.ts';
import { activeParty } from '../game/party.ts';
import { singleFlight } from '../game/services/mutation.ts';
import type { RaidBattleRef, RaidRunRef, RaidService } from '../game/services/raid.ts';
import type { Store } from '../game/store.ts';
import { decodeAiRows } from './ai.ts';
import { applyPartyPassives, Battle, BattleSetupError, type Action, type BattleEvent, type BurstDef, type Fighter } from './engine.ts';
import type { ItemRow } from './items.ts';
import { attachEnemyBehaviour, buildParty, buildWaves, type RosterUnit } from './setup.ts';

export interface RaidHelper {
  info: FriendInfo;
  userUnitId?: string;
}

type RaidBattleApi = Pick<RaidService, 'updateBattle' | 'restartBattle' | 'endBattle'>;

function helperUnit({ info: h, userUnitId }: RaidHelper): RosterUnit {
  return {
    user_unit_id: Number(userUnitId ?? 0), unit_id: h.unit_id, unit_lvl: h.unit_lv, unit_type_id: h.unit_type_id,
    base_hp: h.base_hp, add_hp: h.add_hp, ext_hp: h.ext_hp, base_atk: h.base_atk, add_atk: h.add_atk, ext_atk: h.ext_atk,
    base_def: h.base_def, add_def: h.add_def, ext_def: h.ext_def, base_rec: h.base_heal, add_rec: h.add_heal, ext_rec: h.ext_heal,
    bb_id: h.skill_id, bb_lvl: h.skill_lv, sbb_id: h.extra_skill_id, sbb_lvl: h.extra_skill_lv,
    equipitem_id: Number(h.equipitem_id || 0), equipitem_id2: Number(h.equipitem_id2 || 0),
    extra_passive_skill_id: Number(h.extra_passive_skill_id || 0),
    extra_passive_skill_id2: Number(h.extra_passive_skill_id2 || 0), leader_skill_id: 0, exp: 0, is_new: '0',
  };
}

function rosterUnit(unit: Omit<RosterUnit, 'is_new'> & { is_new: boolean }): RosterUnit {
  return { ...unit, is_new: unit.is_new ? '1' : '0' };
}

/** Build the starting HP from the selected deck, spheres and passives before spending an orb. */
export async function buildRaidParty(
  store: Pick<Store, 'get'>, userId: string, deckNumber?: number, helper?: RaidHelper,
) {
  const active = activeParty(store);
  const inventory = store.get('units');
  const selected = deckNumber ?? active.deckNumber;
  const saved = [...store.get('decks').values()];
  const hasRaidDecks = saved.some(row => row.deck_type === 3);
  const deck = saved
    .filter(row => row.deck_type === (hasRaidDecks ? 3 : 1) && row.deck_num === selected)
    .sort((a, b) => a.member_type - b.member_type || a.disp_order - b.disp_order);
  const members = deck.length ? deck.flatMap(row => {
    const unit = inventory.get(String(row.user_unit_id));
    return unit ? [{ unit, leader: row.member_type === 0 }] : [];
  }) : (!hasRaidDecks && selected === active.deckNumber
    ? active.units.map((unit, index) => ({ unit, leader: index === 0 })) : []);
  const own = members.slice(0, 5);
  if (!own.length) throw new BattleSetupError('Select a raid deck with at least one unit');
  const friend = helper && helperUnit(helper);
  const fighters = await buildParty(own.map(({ unit }) => rosterUnit(unit)), friend, '', {
    includeSbb: true, leaderIndex: own.findIndex(row => row.leader),
  });
  applyPartyPassives(fighters, []);
  const rows = fighters.map((fighter, index): RaidPartyInput => {
    const member = own[index];
    const unit = member?.unit ?? friend!;
    return {
      user_id: userId, user_unit_id: String(unit.user_unit_id), unit_id: String(unit.unit_id), unit_lv: unit.unit_lvl,
      member_type: member?.leader ? 0 : 1, disp_order: member ? index : 5, hel: fighter.rec,
      now_hp: String(fighter.maxHp), friend_id: member ? '' : helper!.info.user_id,
      unit_type_id: String(unit.unit_type_id), img_type: member?.unit.unit_img_type ?? helper?.info.unit_img_type ?? 1,
    };
  });
  return { rows };
}

function hp(value: string, what: string) {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 0) throw new BattleSetupError(`Invalid raid ${what} ${value}`);
  return number;
}

function meter(gauge: number, cost: number) {
  return cost > 0 ? Math.max(0, Math.min(100, Math.round(gauge * 100 / cost))) : 0;
}

function partySnapshot(rows: readonly RaidUserPartyDeckInfo[], fighters: readonly Fighter[]): RaidPartyInput[] {
  return rows.map(({ max_hp: _, ...row }, index) => {
    const fighter = fighters[index]!;
    const bbCost = fighter.burst?.cost ?? 0;
    return {
      ...row, now_hp: String(fighter.hp), bb_gauge: meter(fighter.bc, bbCost),
      sb_gauge: meter(fighter.bc - bbCost, fighter.sbb?.cost ?? 0),
    };
  });
}

/** Native field items use the target's REC and percentage-based raid gauges. */
export function applyRaidFieldItem(
  party: readonly RaidUserPartyDeckInfo[], item: Pick<ItemRow, 'target_area' | 'skill_type' | 'passive_skill_info'>,
  { targetSlot, skillTiers, random = Math.random }: {
    targetSlot?: number; skillTiers?: ReadonlyMap<number, 1 | 2>; random?: () => number;
  } = {},
): RaidPartyInput[] | undefined {
  const process = Number(item.skill_type);
  if (process !== 2 && process !== 4 && process !== 12) return undefined;
  const [low = 0, high = low, rec = 0, bonus = 0] = item.passive_skill_info.split(',').map(Number);
  if (![low, high, rec, bonus].every(Number.isFinite)) return undefined;
  let changed = false;
  const rows = party.map(({ max_hp, ...row }) => {
    if (Number(item.target_area) !== 2 && row.disp_order !== targetSlot) return row;
    const current = hp(row.now_hp, 'party HP');
    const max = hp(max_hp, 'max HP');
    if (process === 12 && current === 0 && max > 0) {
      changed = true;
      return { ...row, now_hp: String(Math.min(max, Math.max(1, Math.trunc(max * low / 100)))) };
    }
    if (process === 2 && current > 0 && current < max) {
      const amount = Math.floor(random() * (Math.abs(high - low) + 1)) + Math.min(low, high)
        + Math.trunc(row.hel * (1 + rec / 100) * (1 + bonus / 100) / 10 + row.hel);
      const next = Math.min(max, current + Math.max(0, amount));
      changed ||= next > current;
      return { ...row, now_hp: String(next) };
    }
    const tier = skillTiers?.get(row.disp_order);
    if (process === 4 && current > 0 && tier && (row.bb_gauge < 100 || (tier === 2 && row.sb_gauge < 100))) {
      changed = true;
      return { ...row, bb_gauge: 100, sb_gauge: tier === 2 ? 100 : row.sb_gauge };
    }
    return row;
  });
  return changed ? rows : undefined;
}

/** Build an independent local encounter from BattleStart or BattleRestart. */
export async function buildRaidBattle(
  api: RaidBattleApi, ref: RaidRunRef, userId: string, opening: RaidBattleOpenResp,
  options: { helper?: RaidHelper; seed?: number } = {},
): Promise<RaidBattleController> {
  const { battle_groups, battle_monster_groups, monsters, ais } = opening;
  const status = opening.battle_status?.[0];
  const info = opening.battle_info?.[0];
  if (!status || !info || !battle_groups || !battle_monster_groups || !monsters || !ais) {
    throw new BattleSetupError('Raid battle content is unavailable. Use the field result and open serial to recover.');
  }
  if (info.room_mission_id !== ref.runId) throw new BattleSetupError('Raid battle belongs to another run');
  const rows = opening.party.filter(row => row.user_id === userId).sort((a, b) => a.disp_order - b.disp_order);
  const own = rows.filter(row => !row.friend_id || row.friend_id === '0');
  const friends = rows.filter(row => row.friend_id && row.friend_id !== '0');
  const friend = friends[0];
  const helper = options.helper ?? (opening.helper?.[0] && { info: opening.helper[0] });
  if (!own.length || own.length > 5 || friends.length > 1 || (friend && helper?.info.user_id !== friend.friend_id)) {
    throw new BattleSetupError('Invalid raid party or missing selected helper');
  }
  const units = new Map(opening.units?.map(unit => [String(unit.user_unit_id), unit]));
  const roster = own.map(row => {
    const unit = units.get(row.user_unit_id);
    if (!unit) throw new BattleSetupError(`Raid battle is missing unit ${row.user_unit_id}`);
    return rosterUnit(unit);
  });
  const partyRows = [...own, ...friends];
  const party = await buildParty(roster, friend && helper && helperUnit(helper), '', {
    includeSbb: true, leaderIndex: own.findIndex(row => row.member_type === 0),
  });
  const waves = buildWaves({ groups: battle_groups, monsterGroups: battle_monster_groups, monsters });
  await attachEnemyBehaviour(waves, decodeAiRows(ais), opening.battle_skills);
  const enemies = new Map<string, { fighter: Fighter; monsterId: string }>();
  const groups = [...battle_groups].sort((a, b) => a.battle_order - b.battle_order);
  for (const [index, wave] of waves.entries()) {
    const group = battle_monster_groups.filter(row => row.battle_monster_group_id === groups[index]!.battle_monster_group_id)
      .sort((a, b) => a.group_order - b.group_order);
    for (const [slot, fighter] of wave.entries()) {
      enemies.set(fighter.key, { fighter, monsterId: String(group[slot]!.monster_id) });
    }
  }

  const parts = new Map(opening.boss_parts?.map(part => [part.monster_id, part]));
  const body = opening.boss_parts?.find(part => part.body_flg === 1)?.monster_id;
  if (info.boss_id && !body) throw new BattleSetupError('Raid boss battle has no main body');
  for (const { fighter, monsterId } of enemies.values()) {
    const part = parts.get(monsterId);
    if (part) fighter.hp = hp(part.now_hp, 'boss HP');
  }
  const battle = new Battle(party, waves, options.seed ?? Number(status.serial));
  for (const [index, fighter] of party.entries()) {
    const row = partyRows[index]!;
    fighter.maxHp = hp(row.max_hp, 'max HP');
    fighter.hp = Math.min(fighter.maxHp, hp(row.now_hp, 'party HP'));
    fighter.bc = (row.bb_gauge * (fighter.burst?.cost ?? 0) + row.sb_gauge * (fighter.sbb?.cost ?? 0)) / 100;
  }
  return raidController(api, { ...ref, serial: status.serial, bossId: info.boss_id }, battle, partyRows, enemies,
    body, opening, BigInt(status.next_event_id));
}

function raidController(
  api: RaidBattleApi, ref: RaidBattleRef, battle: Battle, partyRows: readonly RaidUserPartyDeckInfo[],
  enemies: ReadonlyMap<string, { fighter: Fighter; monsterId: string }>, body: string | undefined,
  opening: RaidBattleOpenResp, nextEvent: bigint,
) {
  const bodyFighter = [...enemies.values()].find(row => row.monsterId === body)?.fighter;
  const bodyDefeated = () => bodyFighter?.hp === 0;
  const pending = new Map<string, RaidEventInput>();
  const kills = new Map<string, number>();
  const itemCounts = new Map<number, number>();
  for (const item of opening.item_set ?? []) itemCounts.set(item.item_id, (itemCounts.get(item.item_id) ?? 0) + item.item_num);

  let field: RaidFieldResp = opening;
  let busy = false;
  let closed = false;
  let turnEvents: BattleEvent[] | undefined;
  let enemyPhaseDone = false;
  let damage = 0n;
  let overkills = 0;
  let maxSparks = 0;
  let turnSparks = 0;
  let closingSummary: RaidBattleSummary | undefined;

  function queue(type: number, params: string) {
    const event_id = String(nextEvent++);
    pending.set(event_id, { event_id, type, params });
  }

  function record(action: () => BattleEvent[]) {
    const before = new Map([...enemies].map(([key, { fighter }]) => [key, fighter.hp]));
    const events = action();
    const partDamage = [];
    for (const [key, { fighter, monsterId }] of enemies) {
      const lost = before.get(key)! - fighter.hp;
      if (body && lost > 0) partDamage.push(`${ref.bossId}:${monsterId}:${lost}`);
      if (lost > 0 && fighter.hp === 0) kills.set(monsterId, (kills.get(monsterId) ?? 0) + 1);
    }
    if (partDamage.length) queue(1, partDamage.join(','));
    for (const event of events) {
      if (event.t === 'hit' && enemies.has(event.target) && event.dmg > 0) damage += BigInt(event.dmg);
      if (event.t === 'overkill' && enemies.has(event.target)) overkills += event.hits;
      if (event.t === 'spark') maxSparks = Math.max(maxSparks, ++turnSparks);
      if (event.t === 'turn') turnSparks = 0;
    }
    if (bodyDefeated()) events.push(...battle.settle(true));
    return events;
  }

  function applySharedState(snapshot: RaidFieldResp, parts?: RaidBattleOpenResp['boss_parts']) {
    field = snapshot;
    const mission = snapshot.room_mission[0];
    const boss = body && snapshot.bosses.find(row => row.mission_boss_id === ref.bossId);
    const defeated = (boss && boss.now_hp === '0') || mission.result === 2;
    const failed = mission.result === 3 || mission.result === 4;
    const newest = new Map(parts?.map(part => [part.monster_id, part.now_hp]));
    for (const { fighter, monsterId } of enemies.values()) {
      // When Restart omits a side part from the encounter, it has broken.
      const newHp = monsterId === body && boss ? boss.now_hp : parts && (newest.get(monsterId) ?? '0');
      if (defeated) fighter.hp = 0;
      else if (newHp !== undefined) fighter.hp = hp(newHp, 'shared boss HP');
    }
    return defeated || failed ? battle.settle(Boolean(defeated)) : [];
  }

  async function sync(events: BattleEvent[], refreshParts: boolean) {
    const ack = await api.updateBattle({ battle: ref, events: [...pending.values()], party: partySnapshot(partyRows, battle.party) });
    for (const { event_id } of ack.acks ?? []) pending.delete(event_id);
    if (pending.size) throw new Error('Raid turn is waiting for event acknowledgements');
    events.push(...applySharedState(ack));
    // Progress has the shared main body HP. Restart is a read of the same
    // open encounter and also gives the other parts' persisted HP.
    if (refreshParts && body && battle.phase !== 'over') {
      const fresh = await api.restartBattle(ref);
      events.push(...applySharedState(fresh, fresh.boss_parts));
    }
  }

  const command = singleFlight(async (operation: 'sync' | 'turn' | 'finish' | 'retreat') => {
    if (closed) return { events: [], field };
    if (closingSummary && (operation === 'sync' || operation === 'turn')) throw new Error('Retry closing the raid battle first');
    busy = true;
    try {
      if (operation === 'turn') {
        turnEvents ??= [];
        if (!enemyPhaseDone) {
          await sync(turnEvents, true);
          turnEvents.push(...record(() => battle.endPlayerPhase()));
          enemyPhaseDone = true;
        }
        await sync(turnEvents, false);
        const events = turnEvents;
        turnEvents = undefined;
        enemyPhaseDone = false;
        return { events, field };
      }
      if (turnEvents) throw new Error('Retry the pending raid turn first');
      const events: BattleEvent[] = [];
      if (operation === 'sync') {
        await sync(events, true);
        return { events, field };
      }
      if (!closingSummary) {
        await sync(events, false);
        if (operation === 'finish' && !battle.over) throw new Error('This raid battle is still running. Use retreat to leave it.');
        closingSummary = {
          state: 2, kills: [...kills].map(([id, count]) => `${id}:${count}`).join(','),
          damage: String(damage), max_turn_damage: String(battle.result.maxTurnDamage),
          max_sparks: maxSparks, sparks: battle.result.sparks, skills: battle.result.burstsUsed,
          overkills, battle_crystals: battle.result.bcCollected, heart_crystals: battle.result.hcCollected,
          escapes: Number(operation === 'retreat'),
        };
      }
      field = await api.endBattle({ battle: ref, summary: closingSummary, party: partySnapshot(partyRows, battle.party) });
      closed = true;
      return { events, field };
    } finally {
      busy = false;
    }
  });

  const canPlay = () => !closed && !busy && !turnEvents && !closingSummary && !battle.over;
  return {
    battle,
    ref,
    get field() { return field; },
    get busy() { return busy; },
    get closed() { return closed; },
    start: () => bodyDefeated() ? battle.settle(true) : battle.start(),
    act: (key: string, action: Action, target?: string, startFrame?: number) =>
      canPlay() ? record(() => battle.act(key, action, target, startFrame)) : [],
    itemCount: (itemId: number) => itemCounts.get(itemId) ?? 0,
    useItem: (itemId: number, def: BurstDef, target?: string) => {
      const count = itemCounts.get(itemId) ?? 0;
      if (!canPlay() || count <= 0) return [];
      const previous = battle.result.itemsUsed[itemId] ?? 0;
      const events = record(() => battle.useItem(itemId, def, target));
      if ((battle.result.itemsUsed[itemId] ?? 0) > previous) {
        itemCounts.set(itemId, count - 1);
        queue(2, `0:${itemId}:1`);
      }
      return events;
    },
    sync: () => command('sync'),
    endTurn: () => command('turn'),
    finish: (retreat = false) => command(retreat ? 'retreat' : 'finish'),
  };
}

export type RaidBattleController = ReturnType<typeof raidController>;
