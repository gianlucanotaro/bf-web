import type { ArenaBattlePartyInfo, ArenaBattleStartResp } from '../api/generated.ts';
import { loadTable } from '../data/tables.ts';
import type { ArenaBattleReport } from '../game/services/arena.ts';
import { decodeAiRows, MonsterAi } from './ai.ts';
import { Battle, BattleSetupError, type BattleEvent, type Fighter, type LeaderPassive } from './engine.ts';
import { buildParty, type RosterUnit, type UnitMst } from './setup.ts';

export interface ArenaBattleOptions {
  /** Defaults to the server's battle ID, so replaying the same squads is deterministic. */
  seed?: number;
  /** Nominal 99 seconds at 60 ticks/s. Zero judges the opening state. */
  timeLimitTicks?: number;
  /** Cost of one side's full turn. Defaults to 60 ticks. */
  ticksPerSideTurn?: number;
  /** Optional judgment for modes that share this runner. */
  judgeTimeout?: (party: readonly Fighter[], rivals: readonly Fighter[], counters: Readonly<Record<Fighter['side'], ArenaSideCounters>>) => boolean;
  firstSide?: Fighter['side'];
}

export interface ArenaSideCounters {
  bcCollected: number;
  hcCollected: number;
  totalDamage: number;
  maxTurnDamage: number;
  totalHealing: number;
  sparks: number;
  maxTurnSparks: number;
  defeatedUnitIds: number[];
  bbKills: number;
  sbbKills: number;
  ubbKills: number;
  weakElementKills: number;
  skillUses: number;
  overkillCount: number;
  /** Total enemies downed on turns with at least two KOs. */
  multiKillCount: number;
  maxMultiKillCount: number;
}

type ArenaStats = NonNullable<ArenaBattleReport['stats']>;

export interface ArenaBattleResult extends ArenaBattleReport {
  stats: ArenaStats;
  timedOut: boolean;
  surrendered: boolean;
  flags: { allKnockdown: boolean; perfect: boolean };
  sideTurns: number;
  elapsedTicks: number;
  survivors: Record<Fighter['side'], number>;
  counters: Record<Fighter['side'], ArenaSideCounters>;
}

function emptyCounters(): ArenaSideCounters {
  return {
    bcCollected: 0, hcCollected: 0, totalDamage: 0, maxTurnDamage: 0, totalHealing: 0, sparks: 0, maxTurnSparks: 0,
    defeatedUnitIds: [], bbKills: 0, sbbKills: 0, ubbKills: 0, weakElementKills: 0, skillUses: 0,
    overkillCount: 0, multiKillCount: 0, maxMultiKillCount: 0,
  };
}

function endStats(c: ArenaSideCounters, perfect: boolean): ArenaStats {
  return {
    b_crystal_cnt: String(c.bcCollected),
    h_crystal_cnt: String(c.hcCollected),
    max_turn_damage: String(c.maxTurnDamage),
    max_turn_spark: String(c.maxTurnSparks),
    defeat_unit_cnt: String(c.defeatedUnitIds.length),
    defeated_unit_ids: c.defeatedUnitIds.join(','),
    perfect: perfect ? '1' : '0',
    overkill_count: String(c.overkillCount),
    bb_knockdown_count: String(c.bbKills + c.sbbKills + c.ubbKills),
    bb_kill_count: String(c.bbKills),
    sbb_kill_count: String(c.sbbKills),
    ubb_kill_count: String(c.ubbKills),
  };
}

export class ArenaBattle {
  readonly battleId: number;
  readonly party: readonly Fighter[];
  readonly rivals: readonly Fighter[];
  readonly timeLimitTicks: number;
  private readonly ticksPerSideTurn: number;
  private readonly battle: Battle;
  private readonly judgeTimeout: ArenaBattleOptions['judgeTimeout'];
  private readonly fighters: Map<string, Fighter>;
  private readonly counters = { player: emptyCounters(), enemy: emptyCounters() };
  private started = false;
  private turns = 0;
  private outcome?: ArenaBattleResult;

  /** Takes ownership of the fresh fighter state for this fight. */
  constructor(battleId: number, party: Fighter[], rivals: Fighter[], options: ArenaBattleOptions = {}) {
    this.battleId = battleId;
    this.party = party;
    this.rivals = rivals;
    this.timeLimitTicks = options.timeLimitTicks ?? 99 * 60;
    this.ticksPerSideTurn = options.ticksPerSideTurn ?? 60;
    if (!Number.isSafeInteger(this.timeLimitTicks) || this.timeLimitTicks < 0
      || !Number.isSafeInteger(this.ticksPerSideTurn) || this.ticksPerSideTurn < 1) {
      throw new BattleSetupError('Arena: invalid tick budget');
    }
    if (party.some(f => f.side !== 'player') || rivals.some(f => f.side !== 'enemy')) {
      throw new BattleSetupError('Arena: fighter on the wrong side');
    }
    const units = [...party, ...rivals];
    this.fighters = new Map(units.map(f => [f.key, f]));
    if (this.fighters.size !== units.length) throw new BattleSetupError('Arena: duplicate fighter key');
    this.judgeTimeout = options.judgeTimeout;
    this.battle = new Battle(party, [rivals], options.seed ?? battleId, undefined, 'arena', options.firstSide);
  }

  get phase(): Battle['phase'] { return this.outcome ? 'over' : this.battle.phase; }
  get turn(): number { return this.outcome ? Math.max(1, Math.ceil(this.turns / 2)) : this.battle.turn; }
  get result(): ArenaBattleResult | undefined { return this.outcome; }
  get elapsedTicks(): number { return Math.min(this.turns * this.ticksPerSideTurn, this.timeLimitTicks); }
  get remainingTicks(): number { return this.timeLimitTicks - this.elapsedTicks; }

  /** Opening events, or the outcome if a squad starts defeated or the budget is zero. */
  start(): BattleEvent[] {
    if (this.started || this.outcome) return [];
    this.started = true;
    const events = this.battle.start();
    const end = events.find(e => e.t === 'end');
    if (end) this.finish(end.win);
    else if (!this.remainingTicks) return this.timeout();
    return events;
  }

  /** Autoplay the next side turn. A partial final time slice still resolves one whole side turn. */
  step(): BattleEvent[] {
    const opening = this.start();
    if (this.outcome) return opening;
    const events = this.battle.stepArenaTurn();
    this.turns++;
    this.record(events);
    const end = events.find(e => e.t === 'end');
    if (end) this.finish(end.win);
    else if (!this.remainingTicks) {
      if (events.at(-1)?.t === 'turn') events.pop();
      events.push(...this.timeout());
    }
    return [...opening, ...events];
  }

  surrender(): BattleEvent[] {
    if (this.outcome) return [];
    this.finish(false, false, true);
    return [{ t: 'end', win: false }];
  }

  private record(events: BattleEvent[]) {
    const turn = { player: { damage: 0, sparks: 0, kos: 0 }, enemy: { damage: 0, sparks: 0, kos: 0 } };
    const sideOf = (key: string) => this.fighters.get(key)!.side;
    for (const event of events) {
      switch (event.t) {
        case 'hit': turn[sideOf(event.actor)].damage += event.dmg; break;
        case 'spark': turn[sideOf(event.actor)].sparks++; break;
        case 'heal': this.counters[sideOf(event.target)].totalHealing += event.amount; break;
        case 'skill': this.counters[sideOf(event.actor)].skillUses++; break;
        case 'overkill': this.counters[sideOf(event.actor)].overkillCount += event.hits; break;
        case 'crystal': {
          const stats = this.counters[sideOf(event.to)];
          if (event.kind === 'bc') stats.bcCollected += event.amount;
          else stats.hcCollected += event.amount;
          break;
        }
        case 'death': {
          const defeated = this.fighters.get(event.target)!;
          const side = defeated.side === 'player' ? 'enemy' : 'player';
          const stats = this.counters[side];
          stats.defeatedUnitIds.push(defeated.unitId);
          if (event.tier === 'bb') stats.bbKills++;
          if (event.tier === 'sbb') stats.sbbKills++;
          if (event.tier === 'ubb') stats.ubbKills++;
          if (event.weak) stats.weakElementKills++;
          turn[side].kos++;
          break;
        }
      }
    }
    for (const side of ['player', 'enemy'] as const) {
      const { damage, sparks, kos } = turn[side];
      const stats = this.counters[side];
      stats.totalDamage += damage;
      stats.maxTurnDamage = Math.max(stats.maxTurnDamage, damage);
      stats.sparks += sparks;
      stats.maxTurnSparks = Math.max(stats.maxTurnSparks, sparks);
      if (kos >= 2) {
        stats.multiKillCount += kos;
        stats.maxMultiKillCount = Math.max(stats.maxMultiKillCount, kos);
      }
    }
  }

  private timeout(): BattleEvent[] {
    const player = this.party.filter(f => f.hp > 0);
    const enemy = this.rivals.filter(f => f.hp > 0);
    const hp = (list: Fighter[]) => list.reduce((sum, f) => sum + f.hp, 0);
    const difference = player.length - enemy.length || hp(player) - hp(enemy)
      || this.counters.player.totalDamage - this.counters.enemy.totalDamage;
    const won = this.judgeTimeout?.(this.party, this.rivals, this.counters) ?? difference >= 0;
    this.finish(won, true);
    return [{ t: 'end', win: won }];
  }

  private finish(won: boolean, timedOut = false, surrendered = false) {
    const survivors = { player: this.party.filter(f => f.hp > 0).length, enemy: this.rivals.filter(f => f.hp > 0).length };
    const flags = { allKnockdown: won && survivors.enemy === 0, perfect: won && !timedOut && survivors.player === this.party.length };
    this.outcome = {
      battleId: this.battleId, won, timedOut, surrendered, flags, survivors,
      sideTurns: this.turns, elapsedTicks: this.elapsedTicks, counters: this.counters,
      stats: endStats(this.counters.player, flags.perfect),
    };
  }
}

type SnapshotRow = Record<string, unknown>;

function parseJson(raw: string, field: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    throw new BattleSetupError(`Arena: invalid ${field} JSON`);
  }
}

function isRow(value: unknown): value is SnapshotRow {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function snapshotRows(raw: string, field: string): SnapshotRow[] {
  const rows = parseJson(raw, field);
  if (!Array.isArray(rows) || !rows.every(isRow)) throw new BattleSetupError(`Arena: invalid ${field} rows`);
  return rows;
}

function snapshotNumber(row: SnapshotRow, key: string, fallback?: number): number {
  const value = row[key];
  if ((value === undefined || value === '') && fallback !== undefined) return fallback;
  const parsed = typeof value === 'string' && value.trim() ? Number(value) : value;
  if (typeof parsed !== 'number' || !Number.isSafeInteger(parsed)) {
    throw new BattleSetupError(`Arena: invalid snapshot field ${key}`);
  }
  return parsed;
}

function rosterUnit(row: SnapshotRow, unitId: number): RosterUnit {
  const n = (key: string, fallback?: number) => snapshotNumber(row, `P_${key}`, fallback);
  return {
    user_unit_id: n('USER_UNIT_ID'), unit_id: unitId, unit_type_id: n('UNIT_TYPE_ID', 0), unit_lvl: n('LV', 1),
    exp: 0, is_new: '0', leader_skill_id: 0,
    base_hp: n('HP'), add_hp: n('ADD_HP', 0), ext_hp: n('EXT_HP', 0),
    base_atk: n('ATK'), add_atk: n('ADD_ATK', 0), ext_atk: n('EXT_ATK', 0),
    base_def: n('DEF'), add_def: n('ADD_DEF', 0), ext_def: n('EXT_DEF', 0),
    base_rec: n('HEL'), add_rec: n('ADD_HEL', 0), ext_rec: n('EXT_HEL', 0),
    bb_id: String(n('SKILL_ID', 0)), bb_lvl: n('SKILL_LV', 0),
    sbb_id: String(n('EXTRA_SKILL_ID', 0)), sbb_lvl: n('EXTRA_SKILL_LV', 0),
    extra_passive_skill_id: n('EXTRA_PASSIVE_SKILL_ID', 0), extra_passive_skill_id2: n('EXTRA_PASSIVE_SKILL_ID2', 0),
    equipitem_id: n('EQP_ITEM_ID', 0), equipitem_id2: n('EQP_ITEM_ID2', 0),
  };
}

export async function buildSnapshotParty(
  snapshot: ArenaBattlePartyInfo, masters: ReadonlyMap<number, UnitMst>, side: Fighter['side'],
  options: { slotLimit?: number; passives?: (slot: number) => LeaderPassive[] } = {},
) {
  const rows = snapshotRows(snapshot.units, 'units');
  const units = new Map(rows.map(row => [snapshotNumber(row, 'P_USER_UNIT_ID'), row]));
  const members = snapshotRows(snapshot.party, 'party').flatMap(row => {
    const slot = snapshotNumber(row, 'P_DISPORDER');
    if (options.slotLimit !== undefined && (slot < 0 || slot >= options.slotLimit)) return [];
    const unit = units.get(snapshotNumber(row, 'P_USER_UNIT_ID'));
    if (!unit) return [];
    const unitId = snapshotNumber(unit, 'P_UNIT_ID');
    if (!masters.has(unitId)) return [];
    return [{
      unit: rosterUnit(unit, unitId), slot,
      leader: snapshotNumber(row, 'P_MEMBER_TYPE') === 0,
    }];
  }).sort((a, b) => a.slot - b.slot);
  if (!members.length) throw new BattleSetupError(`Arena: no usable ${side} snapshot units`);
  const fighters = await buildParty(members.map(m => m.unit), undefined, side === 'enemy' ? 'rival-' : '', {
    includeSbb: true, leaderIndex: members.findIndex(m => m.leader),
    extraPassives: options.passives && (index => options.passives!(members[index]!.slot)),
  });
  for (const [i, fighter] of fighters.entries()) {
    fighter.side = side;
    fighter.slot = members[i]!.slot;
  }
  return fighters;
}

/** Build both sides from a decoded ArenaBattleStart/Restart reply and the local saved deck in leader-first order. */
export async function buildArenaBattle(
  reply: Pick<ArenaBattleStartResp, 'enemy_info' | 'party_info' | 'ais'>, units: readonly RosterUnit[],
  options: ArenaBattleOptions = {},
): Promise<ArenaBattle> {
  const enemy = reply.enemy_info[0];
  if (!enemy) throw new BattleSetupError('Arena: missing enemy snapshot');
  if (!isRow(parseJson(enemy.team, 'team'))) throw new BattleSetupError('Arena: invalid team snapshot');

  const masters = new Map((await loadTable<UnitMst>('F_UNIT_MST', 'UnitMst')).map(m => [m.id, m]));
  const own = reply.party_info?.[0];
  const [party, rivals] = await Promise.all([
    own ? buildSnapshotParty(own, masters, 'player') : buildParty(units, undefined, '', { includeSbb: true }),
    buildSnapshotParty(enemy, masters, 'enemy'),
  ]);
  applyArenaAi([...party, ...rivals], masters, reply.ais);
  return new ArenaBattle(enemy.battle_id, party, rivals, options);
}

export function applyArenaAi(fighters: readonly Fighter[], masters: ReadonlyMap<number, UnitMst>, ais: ArenaBattleStartResp['ais']) {
  const table = decodeAiRows(ais);
  for (const f of fighters) {
    const rows = table[masters.get(f.unitId)?.ai_id ?? 0];
    if (rows?.length) f.ai = new MonsterAi(rows);
  }
}
