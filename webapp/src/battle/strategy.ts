import { applyPartyPassives, Battle, BattleSetupError, disableUnsupportedBurst, validateFighter,
  type BattleEvent, type Fighter, type LeaderPassive } from './engine.ts';
import { boostMaxHp, fill, gaugeCapacity, heal, type Effect, type TimedEffect } from './procs/types.ts';
import { buildParty, type RosterUnit } from './setup.ts';
import { resolveExtraPassives } from './extra.ts';

export interface StrategyRules {
  maxReserves: number;
  maxHelpers: number;
  restTurns: number;
  hpRecoveryPct: number;
  bbRecoveryPct: number;
  leaderChangeWaves: readonly number[];
}

// F_TRIAL_MISSION_MST v72 (F9fGSe42), numerical prefix of ZC0msu2L.
const strategyMaster = new Map<number, readonly [number, number, number, number, number, number]>([
  [2100000, [5, 2, 3, 5, 5, 0]],
  [2100001, [7, 3, 3, 10, 5, 0]],
  [2100002, [7, 3, 3, 5, 15, 0]],
  [2100003, [8, 3, 3, 10, 5, 2]],
  [2100004, [8, 3, 3, 10, 5, 2]],
  [2100005, [10, 3, 3, 10, 5, 2]],
  [2100006, [10, 3, 3, 10, 5, 2]],
  [2100007, [10, 3, 3, 10, 5, 2]],
  [82100001, [5, 2, 3, 5, 5, 0]],
  [82100002, [10, 3, 3, 10, 5, 2]],
]);

export function strategyRulesForMission(missionId: number): StrategyRules | undefined {
  const row = strategyMaster.get(missionId);
  if (!row) return undefined;
  const [maxReserves, maxHelpers, restTurns, hpRecoveryPct, bbRecoveryPct, wave] = row;
  return { maxReserves, maxHelpers, restTurns, hpRecoveryPct, bbRecoveryPct, leaderChangeWaves: wave ? [wave] : [] };
}

export interface StrategyRoster<T = Fighter> {
  /** Own units in field order, with the starting leader first. */
  main: readonly T[];
  reserves: readonly T[];
  /** The first helper starts in slot 5, the others wait on the helper bench. */
  helpers?: readonly T[];
}

/** Build the complete roster with its individual leader skills ready for StrategyBattle. */
export async function buildStrategyRoster(roster: StrategyRoster<RosterUnit>): Promise<StrategyRoster> {
  if (!roster.main.length || roster.main.length > 5) throw new BattleSetupError('Strategy Zone needs one to five owned field units');
  const options = { includeSbb: true, deferPassives: true };
  const reserveGroups: RosterUnit[][] = [];
  for (let i = 0; i < roster.reserves.length; i += 5) reserveGroups.push(roster.reserves.slice(i, i + 5));
  const [main, reserves, helpers] = await Promise.all([
    buildParty(roster.main, undefined, '', options),
    Promise.all(reserveGroups.map((group, i) => buildParty(group, undefined, `r${i}-`, options))),
    Promise.all((roster.helpers ?? []).map(async (helper, i) => (await buildParty([], helper, `h${i}-`, options))[0]!)),
  ]);
  return { main, reserves: reserves.flat(), helpers };
}

interface Member {
  fighter: Fighter;
  helper: boolean;
  rest: number;
  maxHp: number;
  bbCost?: number;
  sbbCost?: number;
  extraPassives?: LeaderPassive[];
}

/** One mission's mutable field and bench. Every fighter keeps its identity through swaps and waves. */
export class StrategyBattle extends Battle {
  private readonly rules: StrategyRules;
  private readonly members: Map<string, Member>;
  private readonly bench: Fighter[];
  private leader: Fighter;
  private helper?: Fighter;
  private shared: Fighter[] = [];
  private waveStartTurn = 1;

  constructor(roster: StrategyRoster, waves: Fighter[][], rules: StrategyRules, seed?: number) {
    const helpers = roster.helpers ?? [];
    const all = [...roster.main, ...roster.reserves, ...helpers];
    if (!roster.main.length || roster.main.length > 5 || roster.reserves.length > rules.maxReserves
      || helpers.length > rules.maxHelpers || new Set(all.map(f => f.key)).size !== all.length
      || all.some(f => f.side !== 'player' || f.ls || f.passiveEffects || f.passiveHot || f.baseMaxHp !== undefined)) {
      throw new BattleSetupError('Strategy Zone requires an unscaled, uniquely keyed player roster within the mission limits');
    }
    const members = all.map((fighter): [string, Member] => [fighter.key, {
      fighter, helper: helpers.includes(fighter), rest: 0, maxHp: fighter.maxHp,
      bbCost: fighter.burst?.cost, sbbCost: fighter.sbb?.cost, extraPassives: fighter.extraPassives,
    }]);
    for (const f of all) {
      if (f.burst) f.burst = { ...f.burst };
      if (f.sbb) f.sbb = { ...f.sbb };
    }
    const party = [...roster.main, ...helpers.slice(0, 1)];
    super(party, waves, seed);
    this.rules = rules;
    this.members = new Map(members);
    this.bench = [...roster.reserves, ...helpers.slice(1)];
    this.leader = roster.main[0]!;
    this.helper = helpers[0];
    party.forEach((f, i) => { f.slot = f === this.helper ? 5 : i; });
    for (const f of this.bench) {
      f.slot = undefined;
      if (f.burst && disableUnsupportedBurst(f.burst, f.key)) f.burst = undefined;
      if (f.sbb && disableUnsupportedBurst(f.sbb, f.key)) f.sbb = undefined;
      validateFighter(f);
    }
    this.refreshPassives();
  }

  get reserveUnits(): readonly Fighter[] { return this.bench; }
  get leaderKey(): string { return this.leader.key; }
  get helperLeaderKey(): string | undefined { return this.helper?.key; }
  get needsReserve(): boolean { return !this.over && this.phase === 'player' && this.party.every(f => f.hp <= 0); }
  override get allActed(): boolean { return !this.needsReserve && super.allActed; }
  get canChangeLeaders(): boolean {
    return !this.over && !this.needsReserve && this.phase === 'player' && !this.acted.size
      && this.turn === this.waveStartTurn && this.rules.leaderChangeWaves.includes(this.wave + 1);
  }

  restTurnsLeft(key: string): number | undefined { return this.members.get(key)?.rest; }
  private ready(f: Fighter): boolean { return f.hp > 0 && this.members.get(f.key)!.rest === 0; }

  protected override canReplaceWipedParty(): boolean { return this.bench.some(f => this.ready(f)); }
  override canAct(f: Fighter): boolean { return this.party.includes(f) && super.canAct(f); }

  canSwap(outgoing: string, incoming: string): boolean {
    const from = this.members.get(outgoing);
    const to = this.members.get(incoming);
    return this.phase === 'player' && !this.over && !this.acted.size
      && !!from && !!to && from.helper === to.helper
      && this.party.includes(from.fighter) && this.bench.includes(to.fighter) && this.ready(to.fighter);
  }

  swap(outgoing: string, incoming: string): BattleEvent[] {
    if (!this.canSwap(outgoing, incoming)) return [];
    const from = this.members.get(outgoing)!;
    const to = this.members.get(incoming)!;
    const slot = from.fighter.slot!;
    this.party[this.party.indexOf(from.fighter)] = to.fighter;
    this.bench[this.bench.indexOf(to.fighter)] = from.fighter;
    from.fighter.slot = undefined;
    to.fighter.slot = slot;
    if (from.fighter.hp > 0) {
      from.rest = this.rules.restTurns;
      from.fighter.buffs = { atk: 0, def: 0, rec: 0, crit: 0, turns: 0 };
      from.fighter.buffTurns = undefined;
      from.fighter.effects = { ...from.fighter.passiveEffects };
      from.fighter.hot = from.fighter.passiveHot;
      from.fighter.ailments = undefined;
      delete from.fighter.extraHits;
      delete from.fighter.slipDamage;
      delete from.fighter.barrier;
      from.fighter.guarding = false;
    }
    this.refreshPassives();
    return [{ t: 'strategySwap', outgoing, incoming, slot }];
  }

  /** Change the source of a leader skill. A living benched unit can still supply its skill. */
  changeLeader(role: 'own' | 'helper', key: string): BattleEvent[] {
    const member = this.members.get(key);
    if (!this.canChangeLeaders || !member || member.fighter.hp <= 0 || member.helper !== (role === 'helper')) return [];
    if (role === 'own') this.leader = member.fighter;
    else this.helper = member.fighter;
    this.refreshPassives();
    return [{ t: 'strategyLeaders', leader: this.leaderKey, helper: this.helperLeaderKey }];
  }

  protected override onTurnCompleted(events: BattleEvent[]): void {
    if (this.phase === 'player') this.waveStartTurn = this.turn + 1;
    for (const f of this.bench) {
      const member = this.members.get(f.key)!;
      member.rest = Math.max(0, member.rest - 1);
      if (f.hp <= 0) continue;
      const amount = Math.min(f.maxHp - f.hp, Math.floor(f.maxHp * this.rules.hpRecoveryPct / 100));
      if (amount > 0) heal(f, amount, events);
      if (f.bc < (gaugeCapacity(f) ?? 0) && this.rules.bbRecoveryPct > 0) fill(f, 0, this.rules.bbRecoveryPct, events);
    }
  }

  protected override onPartyHealthChanged(events: BattleEvent[]): void {
    const alive = this.livingLeaders();
    if (alive.length === this.shared.length && alive.every((f, i) => f === this.shared[i])) return;
    this.refreshPassives();
    events.push({ t: 'strategyLeaders', leader: this.leaderKey, helper: this.helperLeaderKey });
  }

  private livingLeaders(): Fighter[] {
    return [this.leader, this.helper].filter((f): f is Fighter => !!f && f.hp > 0);
  }

  private refreshPassives(): void {
    this.shared = this.livingLeaders();
    const passives: LeaderPassive[] = this.shared.flatMap(f => f.leaderPassives ?? []);
    const lineup = [...this.party, ...this.bench];
    const grants = resolveExtraPassives(lineup.map(f => f.extraPassiveSource ?? {
      sbbLevel: 0, unitType: 0, sphereIds: [], sphereTypes: [], skills: [],
    }), this.party.length);
    for (const [i, f] of lineup.entries()) {
      const { maxHp, bbCost, sbbCost, extraPassives } = this.members.get(f.key)!;
      const temporary = Object.fromEntries(Object.entries(f.effects ?? {}).filter(([key, effect]) =>
        effect !== f.passiveEffects?.[key as Effect])) as Partial<Record<Effect, TimedEffect>>;
      const oldMax = f.maxHp;
      const maxHpBoost = f.maxHpBoost;
      const hot = f.hot === f.passiveHot ? undefined : f.hot;
      f.ls = undefined;
      f.effects = undefined;
      f.passiveEffects = undefined;
      f.hot = undefined;
      f.passiveHot = undefined;
      f.baseMaxHp = undefined;
      delete f.maxHpBoost;
      f.maxHp = maxHp;
      f.extraPassives = [...(extraPassives ?? []), ...grants[i]!];
      if (f.burst && bbCost !== undefined) f.burst = { ...f.burst, cost: bbCost };
      if (f.sbb && sbbCost !== undefined) f.sbb = { ...f.sbb, cost: sbbCost };
      const hp = f.hp;
      applyPartyPassives([f], passives, this.party);
      if (maxHpBoost) boostMaxHp(f, maxHpBoost.flat, maxHpBoost.pct);
      f.hp = hp <= 0 ? 0 : Math.max(1, Math.min(f.maxHp, hp + f.maxHp - oldMax));
      f.bc = Math.min(f.bc, gaugeCapacity(f) ?? Infinity);
      if (Object.keys(temporary).length) f.effects = Object.assign(f.effects ?? {}, temporary);
      if (hot) f.hot = hot;
    }
  }
}
