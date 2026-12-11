// Turn-based battle simulation following the original client's rules (UI-agnostic,
// deterministic with a seed). Every rule cites work/re/BATTLE_SPEC.md (§n), which
// lists the libgame.so functions/addresses it was read from. Items marked
// "assumed" there are assumptions, not confirmed code.
//
// Flow (§7): player phase — each living unit acts once, immediately (act());
// then the enemy phase (endPlayerPhase()). playTurn()/autoOrders() wrap both.

import { MonsterAi, searchTarget } from './ai.ts';
import { decodePassive } from './passives.ts';
import { PROC_REGISTRY } from './procs/index.ts';
import { fill, gaugeCapacity, heal, setEffect, stats, value, type Effect, type TimedEffect } from './procs/types.ts';
import type { ExtraPassiveSource } from './extra.ts';
import { inflict } from './procs/status.ts';

export type Element = 1 | 2 | 3 | 4 | 5 | 6;
// Attacker beats target when BEATS[attacker] === target (§1). Resisted when BEATS[target] === attacker.
const BEATS: Record<number, number> = { 1: 3, 3: 4, 4: 2, 2: 1 };

/** BattleUnit::getElementRevise / calcAttack element factor (§1). */
export function elementMult(attacker: number, target: number): number {
  if ((attacker === 5 && target === 6) || (attacker === 6 && target === 5)) return 1.5;
  if (BEATS[attacker] === target) return 1.5;
  if (BEATS[target] === attacker) return 0.5;
  return 1;
}

export interface Hit { frame: number; pct: number }
/** Strict number parse: blank or non-numeric text is NaN (Number('') would be 0). */
export function num(v: unknown): number {
  if (typeof v === 'number') return v;
  const t = String(v ?? '').trim();
  return t === '' ? NaN : Number(t);
}

/** damage_frame "frame:pct[:..],...". Entries with a non-finite frame or pct are dropped (§1). */
export function parseHits(damageFrame: string | undefined): Hit[] {
  const hits = (damageFrame ?? '').split(',').map((h) => h.split(':')).filter((p) => p.length >= 2)
    .map(([f, p]) => ({ frame: num(f), pct: num(p) }))
    .filter((h) => Number.isFinite(h.frame) && Number.isFinite(h.pct) && h.pct > 0);
  return hits.length ? hits : [{ frame: 0, pct: 100 }];
}

export interface BurstDef {
  tier?: 'bb' | 'sbb' | 'ubb';
  id: number; name: string;
  /** Gauge cost in BC (level_info cost / 100, §3); fractional, e.g. 1550 points = 15.5 BC. */
  cost: number;
  procs: { id: number; params: number[]; targetType?: number; targetAll?: boolean; hits?: Hit[] }[];
  hits: Hit[]; targetAll: boolean; element: number;
  /** BC drop checks per hit for this skill (SkillMst drop_check_cnt, §3). */
  dropChecks?: number;
  useCasterElement?: boolean;
}

/** One leader-skill passive (§6): stat % boosts, optionally limited to elements. */
export interface LeaderPassive {
  elements: number[]; atk: number; def: number; rec: number; crit: number; hp: number;
  /** Permanent battle effects (passives.ts), using the proc registry's effect keys. */
  effects?: { key: Effect; value: number; high?: number; chance?: number }[];
  /** Heal over time while the battle lasts (passive 33). */
  hot?: Fighter['hot'];
  /** BB gauge cost reduction in percent (passive 48). */
  bcCostPct?: number;
  /** Stats that apply only when at least this many distinct elements are in the squad (passive 41). */
  minElements?: number;
  stats?: { atk: number; def: number; rec: number; crit: number; hp: number };
}
/**
 * Leader skill (§6). The top-level fields are the legacy sum of all passives; when `passives` is present
 * it is authoritative: each passive keeps its own element filter and they are summed per fighter.
 */
export interface LeaderSkill extends LeaderPassive { passives?: LeaderPassive[] }

/** Thrown for malformed master data (bad numbers, missing rows); callers can show it as a setup error. */
export class BattleSetupError extends Error {
  constructor(message: string) { super(message); this.name = 'BattleSetupError'; }
}

export interface Fighter {
  /** Monsters without a unit model (raid bosses): their own cgg / sheet / cgs files under content/monster. */
  art?: { cgg: string; img: string; cgs: string };
  key: string; side: 'player' | 'enemy'; unitId: number; name: string; element: number;
  baseElement?: number;
  hpDamageResist?: number;
  /** Fixed screen slot (0..5) when it differs from the party order: the friend's helper unit is slot 5. */
  slot?: number;
  maxHp: number; hp: number; atk: number; def: number; rec: number;
  hits: Hit[]; dropChecks: number;
  /** BB gauge in BC (100 gauge points = 1 BC, §3). */
  bc: number; burst?: BurstDef;
  /** SBB segment, charged after the BB segment. */
  sbb?: BurstDef;
  /** Current buff % per stat; `turns` is the longest remaining duration (kept for display). */
  buffs: { atk: number; def: number; rec: number; turns: number; crit?: number };
  /** Remaining turns per stat buff; each stat expires on its own (§2 proc 5). */
  buffTurns?: { atk: number; def: number; rec: number; crit: number };
  /** Stat percentages from the party's leader skills and this fighter's eligible extra passives. */
  ls?: { atk: number; def: number; rec: number; crit: number };
  extraPassives?: LeaderPassive[];
  extraPassiveSource?: ExtraPassiveSource;
  /** Own leader skill, resolved for modes that can change the leader in battle. */
  leaderPassives?: LeaderPassive[];
  hot?: { lo: number; hi: number; recPct: number; turns: number };
  baseMaxHp?: number;
  maxHpBoost?: { flat: number; pct: number };
  extraHits?: { count: number; interval: number; damagePct: number; bcPct: number; hcPct: number; zelPct: number; turns: number };
  slipDamage?: { source: string; atkPct: number; atkAdd: number; dmgPct: number; useElement: boolean; turns: number };
  barrier?: { element: number; hp: number; def: number; absorb: number };
  effects?: Partial<Record<Effect, TimedEffect>>;
  /** Restore permanent grants when a timed proc using the same effect expires. */
  passiveEffects?: Partial<Record<Effect, TimedEffect>>;
  passiveHot?: Fighter['hot'];
  ailments?: Record<number, number>;
  guarding?: boolean;
  // AI applies to both Arena squads. Monster skills and actRate are from MonsterMst (§4/§7).
  ai?: MonsterAi; skills?: BurstDef[]; actRate?: number;
  zel?: number; karma?: number; zelDrops?: number; karmaDrops?: number;
  minAct?: number; maxAct?: number;
  pos?: { x: number; y: number };
}

export type Action = 'attack' | 'burst' | 'sbb' | 'guard';

export type BattleEvent =
  | { t: 'wave'; wave: number; enemies: Fighter[] }
  /** The active squad was wiped and the next one stepped in (Trials: three squads); `party` is the new squad. */
  | { t: 'squad'; index: number; party: Fighter[] }
  | { t: 'strategySwap'; outgoing: string; incoming: string; slot: number }
  | { t: 'strategyLeaders'; leader?: string; helper?: string }
  | { t: 'turn'; turn: number }
  | { t: 'attack'; actor: string; target: string; burst?: boolean }
  | { t: 'hit'; actor: string; target: string; dmg: number; crit: boolean; weak: boolean; resisted?: boolean; spark?: boolean; hitIndex: number; frame?: number }
  | { t: 'spark'; actor: string; target: string; frame: number }
  | { t: 'poison'; target: string; amount: number }
  | { t: 'ailment'; target: string; id: number; turns: number }
  | { t: 'guard'; target: string }
  | { t: 'heal'; target: string; amount: number }
  | { t: 'buff'; target: string; stat: 'atk' | 'def' | 'rec' | 'crit'; pct: number; turns: number }
  | { t: 'bc'; target: string; bc: number }
  | { t: 'crystal'; kind: 'bc' | 'hc'; from: string; to: string; amount: number }
  | { t: 'death'; target: string; tier?: BurstDef['tier']; weak?: boolean }
  | { t: 'skill'; actor: string; tier: NonNullable<BurstDef['tier']> }
  | { t: 'overkill'; actor: string; target: string; hits: number }
  | { t: 'drops'; zel: number; karma: number; bc: number; hc: number; from?: string }
  | { t: 'enemyPhase' }
  | { t: 'end'; win: boolean };

export interface BattleResult {
  win: boolean; turns: number; zel: number; karma: number; bcCollected: number; hcCollected: number;
  maxTurnDamage: number; oneAttackDamage: number; burstsUsed: number; sparks: number;
  /** Battle items spent, itemId -> count (MissionEnd use_item_log). */
  itemsUsed: Record<number, number>;
}

/** Small deterministic PRNG (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Constants read from the client (§1, §3, §4, §5). */
export const RULES = {
  critBase: 10, critMin: 1.5, critMax: 1.6, critCap: 7,
  varMin: 0.9, varMax: 1.0, flatDivMin: 25, flatDivMax: 32,
  bcChance: 35, hcChance: 10, zelChance: 10, karmaChance: 10,
  sparkMult: 1.5, sparkWindow: 4, // window assumed (§5)
  hcDivMin: 3.0, hcDivMax: 4.2,
  guardMult: 0.5, // BattleUnit::setDamage 0x1103fa8 (§7)
} as const;

/** Modifiers an action carries (proc 1 params, §2). */
export interface ActionMods { atkPct: number; atkAdd: number; critPct: number; bcPct: number; hcPct: number; dmgPct: number }
const NO_MODS: ActionMods = { atkPct: 0, atkAdd: 0, critPct: 0, bcPct: 0, hcPct: 0, dmgPct: 0 };

export const SKIPPED_PROCS = new Set<number>();

/** Apply shared leader bonuses and resolved extra skills together, so HP is scaled and rounded once. */
export function applyPartyPassives(party: Fighter[], shared: LeaderPassive[], lineup = party) {
  const elementCount = new Set(lineup.map((m) => m.element).filter(Boolean)).size;
  for (const f of party) {
    if (f.ls) continue;
    const passives = f.extraPassives ? shared.concat(f.extraPassives) : shared;
    const apply = passives.filter((p) => (!p.elements.length || p.elements.includes(f.element)) && (p.minElements ?? 0) <= elementCount);
    if (!apply.length) continue;
    // Conditional stat passives (41) contribute through `stats` once their element-count condition holds.
    const stat = (k: 'atk' | 'def' | 'rec' | 'crit' | 'hp') => apply.reduce((t, p) => t + p[k] + (p.stats?.[k] ?? 0), 0);
    f.ls = { atk: stat('atk'), def: stat('def'), rec: stat('rec'), crit: stat('crit') };
    const hpPct = stat('hp');
    if (hpPct) {
      f.baseMaxHp ??= f.maxHp;
      const hp = Math.floor(f.maxHp * (1 + hpPct / 100));
      f.hp = Math.min(hp, f.hp + (hp - f.maxHp));
      f.maxHp = hp;
    }
    for (const p of apply) {
      for (const e of p.effects ?? []) {
        const have = f.effects?.[e.key];
        setEffect(f, e.key, (have?.value ?? 0) + e.value, Infinity, e.high !== undefined || e.chance !== undefined ? { high: e.high, chance: e.chance } : undefined);
        (f.passiveEffects ??= {})[e.key] = f.effects![e.key];
      }
      if (p.hot) {
        f.hot = { ...p.hot };
        if (p.hot.turns === Infinity) f.passiveHot = f.hot;
      }
      if (p.bcCostPct) {
        for (const burst of [f.burst, f.sbb]) {
          if (burst) burst.cost = Math.max(0, burst.cost * (1 - p.bcCostPct / 100));
        }
      }
    }
  }
}

export function applyLeaderSkill(party: Fighter[], ls: LeaderSkill) {
  applyPartyPassives(party, ls.passives ?? [ls]);
}

/**
 * Parse a numeric parameter list "a,b,c". Absent (missing or blank) entries are undefined so the caller's
 * default applies; present but malformed entries throw a BattleSetupError.
 */
export function parseParams(group: string | undefined, what: string): (number | undefined)[] {
  if (group === undefined || group.trim() === '') return [];
  return group.split(',').map((t, i) => {
    if (t.trim() === '') return undefined;
    const v = num(t);
    if (!Number.isFinite(v)) throw new BattleSetupError(`${what}: parameter ${i} "${t}" is not a number`);
    return v;
  });
}

/**
 * LeaderSkillMst process_id/process_param -> LeaderSkill (§6). Passives 1 and 2 plus the ids in passives.ts; others are left out.
 * A passive with a malformed number (or element outside 0..6) is rejected (left out), never defaulted;
 * absent trailing params default to 0.
 */
export function parseLeaderSkill(processId: string, processParam: string): LeaderSkill | undefined {
  const ids = String(processId).split('@');
  const groups = String(processParam).split('@');
  const passives: LeaderPassive[] = [];
  ids.forEach((id, i) => {
    try {
      const p = parseParams(groups[i], `leader skill passive ${id}`);
      const passive = decodePassive(Number(id), p.map(v => v ?? 0));
      if (passive) passives.push(passive);
    } catch (err) {
      if (!(err instanceof BattleSetupError)) throw err;
    }
  });
  if (!passives.length) return undefined;
  const sum = (k: 'atk' | 'def' | 'rec' | 'crit' | 'hp') => passives.reduce((t, p) => t + p[k], 0);
  const elements = passives.find((p) => p.elements.length)?.elements ?? [];
  return { elements, atk: sum('atk'), def: sum('def'), rec: sum('rec'), crit: sum('crit'), hp: sum('hp'), passives };
}

/** Burst procs the engine runs (§2); params of other procs are never read. */
export const IMPLEMENTED_PROCS = new Set(PROC_REGISTRY.keys());

export function disableUnsupportedBurst(b: BurstDef, who: string): boolean {
  const unknown = b.procs.filter(p => !PROC_REGISTRY.has(p.id));
  if (!unknown.length) {
    for (const p of b.procs) {
      const why = PROC_REGISTRY.get(p.id)?.unsupported?.(p.params);
      if (why) {
        console.warn(`battle setup: ${who} skill ${b.id}: proc ${p.id}: ${why}; burst disabled`);
        return true;
      }
    }
    return false;
  }
  for (const p of unknown) SKIPPED_PROCS.add(p.id);
  console.warn(`battle setup: ${who} skill ${b.id}: unknown proc ${unknown.map(p => p.id).join(', ')}; burst disabled`);
  return true;
}

/** Throw a BattleSetupError unless the burst's cost, hits and implemented-proc params are finite and in range. */
export function validateBurst(b: BurstDef, who = `burst ${b.id}`, allowFree = false) {
  const bad = (field: string, v: unknown) => { throw new BattleSetupError(`${who}: invalid ${field} ${String(v)}`); };
  if (!Number.isFinite(b.cost) || b.cost < 0 || (!allowFree && b.cost === 0)) bad('cost', b.cost);
  if (b.dropChecks !== undefined && (!Number.isFinite(b.dropChecks) || b.dropChecks < 0)) bad('drop checks', b.dropChecks);
  for (const h of b.hits) if (!Number.isFinite(h.frame) || !Number.isFinite(h.pct)) bad('hit', `${h.frame}:${h.pct}`);
  for (const p of b.procs) {
    for (const h of p.hits ?? []) if (!Number.isFinite(h.frame) || !Number.isFinite(h.pct)) bad(`proc ${p.id} hit`, `${h.frame}:${h.pct}`);
    if (!PROC_REGISTRY.has(p.id)) continue;
    for (const v of p.params) if (!Number.isFinite(v)) bad(`proc ${p.id} param`, v);
  }
}

/** Throw a BattleSetupError unless every numeric field the engine computes with is finite and in range. */
export function validateFighter(f: Fighter, allowFreeBurst = false) {
  const bad = (field: string, v: unknown) => { throw new BattleSetupError(`${f.key}: invalid ${field} ${String(v)}`); };
  for (const k of ['maxHp', 'hp', 'atk', 'def', 'rec', 'bc', 'dropChecks'] as const) {
    if (!Number.isFinite(f[k]) || f[k] < 0) bad(k, f[k]);
  }
  for (const h of f.hits) if (!Number.isFinite(h.frame) || !Number.isFinite(h.pct)) bad('hit', `${h.frame}:${h.pct}`);
  for (const k of ['zel', 'karma', 'zelDrops', 'karmaDrops', 'minAct', 'maxAct'] as const) {
    const v = f[k];
    if (v !== undefined && (!Number.isFinite(v) || v < 0)) bad(k, v);
  }
  if (f.minAct !== undefined && f.maxAct !== undefined && f.maxAct < f.minAct) bad('act range', `${f.minAct}..${f.maxAct}`);
  if (f.ls) for (const [k, v] of Object.entries(f.ls)) if (!Number.isFinite(v)) bad(`leader ${k}`, v);
  for (const burst of [f.burst, f.sbb]) {
    if (burst) validateBurst(burst, `${f.key} burst ${burst.id}`, allowFreeBurst);
  }
}

export class Battle {
  readonly party: Fighter[];
  waves: Fighter[][];
  wave = 0;
  turn = 1;
  phase: 'player' | 'enemy' | 'over' = 'player';
  readonly acted = new Set<string>();
  /** Squads waiting behind the active one (Trial Zone: three squads share the battle, the enemies keep their state). */
  reserves: Fighter[][] = [];
  private squadIndex = 0;
  readonly result: BattleResult = { win: false, turns: 0, zel: 0, karma: 0, bcCollected: 0, hcCollected: 0, maxTurnDamage: 0, oneAttackDamage: 0, burstsUsed: 0, sparks: 0, itemsUsed: {} };
  private rand: () => number;
  private turnDamage = 0;
  /** Hits landed this player phase: target -> frames (for sparks, §5). */
  private hitLog = new Map<string, { actor: string; frame: number }[]>();
  /** Original zel/karma drop counts per enemy, so each payout slice stays max / count (§4). */
  private dropCounts = new WeakMap<Fighter, { zel: number; karma: number }>();
  private burstStreak = new WeakMap<Fighter, { id: number; repeat: number }>();
  private readonly arena: boolean;
  private readonly firstSide: Fighter['side'];

  /** Throws BattleSetupError on malformed fighters (non-finite stats, burst cost or params). */
  constructor(party: Fighter[], waves: Fighter[][], seed = Date.now(), leader?: LeaderSkill, mode: 'quest' | 'arena' = 'quest',
    firstSide: Fighter['side'] = 'player') {
    this.party = party;
    this.waves = waves;
    this.rand = rng(seed);
    this.arena = mode === 'arena';
    this.firstSide = firstSide;
    if (this.arena) this.phase = firstSide;
    applyPartyPassives(this.party, leader?.passives ?? (leader ? [leader] : []));
    if (this.arena) applyPartyPassives(this.enemies, []);
    for (const f of [...party, ...waves.flat()]) {
      if (f.burst && disableUnsupportedBurst(f.burst, f.key)) f.burst = undefined;
      if (f.sbb && disableUnsupportedBurst(f.sbb, f.key)) f.sbb = undefined;
      validateFighter(f, this.arena);
    }
    for (const e of waves.flat()) this.dropCounts.set(e, { zel: e.zelDrops ?? 0, karma: e.karmaDrops ?? 0 });
    // Waves with no living enemies are skipped (they would otherwise stall the battle).
    while (this.wave < this.waves.length && !this.alive(this.enemies).length) this.wave++;
  }

  /** Swap the next reserve squad in for a wiped one: the party array keeps its identity, nobody has acted yet. */
  private nextSquad(ev: BattleEvent[]): boolean {
    const next = this.reserves.shift();
    if (!next) return false;
    for (const f of next) { if (f.burst && disableUnsupportedBurst(f.burst, f.key)) f.burst = undefined; validateFighter(f); }
    this.party.splice(0, this.party.length, ...next);
    this.acted.clear();
    ev.push({ t: 'squad', index: ++this.squadIndex, party: this.party });
    return true;
  }
  get squadsLeft() { return this.reserves.length; }

  // ---------- queries ----------
  get enemies(): Fighter[] { return this.waves[this.wave] ?? []; }
  alive(list: Fighter[]) { return list.filter((f) => f.hp > 0); }
  protected canReplaceWipedParty(): boolean { return false; }
  protected onTurnCompleted(_events: BattleEvent[]): void {}
  protected onPartyHealthChanged(_events: BattleEvent[]): void {}
  get over(): boolean {
    return this.phase === 'over' || this.wave >= this.waves.length
      || (!this.alive(this.party).length && !this.canReplaceWipedParty());
  }
  canBurst(f: Fighter): boolean { return !!f.burst && !f.ailments?.[5] && f.hp > 0 && f.bc >= f.burst.cost; }
  canSbb(f: Fighter): boolean { return !!f.sbb && !f.ailments?.[5] && f.hp > 0 && f.bc >= gaugeCapacity(f)!; }
  canAct(f: Fighter): boolean { return this.phase === 'player' && !f.ailments?.[6] && f.side === 'player' && f.hp > 0 && !this.acted.has(f.key); }
  /** True once every living party member has acted this turn. */
  get allActed(): boolean { return this.alive(this.party).every((p) => !this.canAct(p)); }

  /**
   * Opening events. A battle that is already decided (no living party: loss; no wave with living
   * enemies: win) emits a single 'end' event instead.
   */
  start(): BattleEvent[] {
    const ev: BattleEvent[] = [];
    if (this.finishIfDecided(ev)) return ev;
    if (this.phase === 'over') return ev;
    return [{ t: 'wave', wave: this.wave, enemies: this.enemies }, { t: 'turn', turn: this.turn }];
  }

  /** A shared raid encounter can resolve while this player's battle is open. */
  settle(win: boolean): BattleEvent[] {
    const events: BattleEvent[] = [];
    if (this.phase !== 'over' || this.result.win !== win) this.finish(win, events);
    return events;
  }

  /** Emit the 'end' event once if the battle is decided but not yet finalized. */
  private finishIfDecided(ev: BattleEvent[]): boolean {
    if (this.phase === 'over') return false;
    if (!this.alive(this.party).length && !this.canReplaceWipedParty() && !this.nextSquad(ev)) { this.finish(false, ev); return true; }
    if (this.wave >= this.waves.length) { this.finish(true, ev); return true; }
    return false;
  }

  // ---------- random helpers ----------
  private randf(min: number, max: number) { return min + this.rand() * (max - min); }
  private randi(min: number, max: number) { return min + Math.floor(this.rand() * (max - min + 1)); }
  private range(lo: number, hi: number) { return this.randi(Math.min(lo, hi), Math.max(lo, hi)); }
  private trigger(f: Fighter, key: Effect) {
    const e = f.effects?.[key];
    if (!e || !this.chance(e.chance ?? 100)) return 0;
    return e.high === undefined ? e.value : this.range(e.value, e.high);
  }
  private chance(pct: number) { return this.rand() * 100 < pct; }
  private pick<T>(list: T[]): T | undefined { return list[Math.floor(this.rand() * list.length)]; }

  // ---------- stats (§1, §6) ----------
  totalAtk(f: Fighter, mods: ActionMods = NO_MODS): number {
    return this.stat(f, 'atk', mods);
  }
  totalDef(f: Fighter) { return this.stat(f, 'def'); }
  totalRec(f: Fighter) { return this.stat(f, 'rec'); }
  private stat(f: Fighter, stat: 'atk' | 'def' | 'rec', mods = NO_MODS, convert = true): number {
    const ailment = { atk: 4, def: 2, rec: 3 }[stat];
    const pct = mods.atkPct + f.buffs[stat] + value(f, `self${stat}`) + (f.ls?.[stat] ?? 0) + value(f, `down${stat}`) - (f.ailments?.[ailment] ? 50 : 0);
    let amount = Math.floor((f[stat] + mods.atkAdd) * (1 + pct / 100));
    const conversion = convert && f.effects?.[`convert${stat}`];
    if (conversion) {
      const source = (['atk', 'def', 'rec'] as const)[(conversion.sourceStat ?? 0) - 1];
      const base = source ? this.stat(f, source, NO_MODS, false) : f.maxHp;
      amount += Math.trunc(base * conversion.value / 100);
    }
    return amount;
  }
  critChance(f: Fighter, mods: ActionMods = NO_MODS): number {
    return Math.min(100, RULES.critBase + mods.critPct + value(f, 'selfcrit') + (f.buffs.crit ?? 0) + (f.ls?.crit ?? 0));
  }

  /**
   * BattleUnit::calcAttack (§1): total damage of one action on one target, before the hit split.
   * damage = max(0, (ATK − DEF/3) × element × (crit ? rand(1.5,1.6) : rand(0.9,1.0)) + ATK / rand(25..32))
   *          × (1 + dmg%/100), min 1.
   */
  calcAttack(a: Fighter, d: Fighter, element: number, crit: boolean, mods: ActionMods = NO_MODS, consumeBarrier = false): number {
    const ailed = d.ailments && Object.values(d.ailments).some(t => t > 0) ? value(a, 'ailedDamage') : 0;
    const atk = this.totalAtk(a, ailed ? { ...mods, atkPct: mods.atkPct + ailed } : mods);
    const ignore = value(a, 'pierce');
    const def = ignore && this.chance(ignore) ? 0 : this.totalDef(d);
    const base = elementMult(element, d.element);
    const elem = base > 1 ? Math.max(1, base * (1 - value(d, 'elemBaseResist') / 100))
      + value(a, `weakBonus${a.element}`) * (1 - value(d, 'elemBuffResist') / 100)
      + value(d, 'elemVulnerability') / 100 : base;
    const mult = crit ? Math.min(RULES.critCap, Math.max(0.9, this.randf(RULES.critMin, RULES.critMax) * (1 - value(d, 'critBaseResist') / 100)
      + value(a, 'critDamage') * (1 - value(d, 'critBuffResist') / 100)
      + value(d, 'critVulnerability') / 100)) : this.randf(RULES.varMin, RULES.varMax);
    const flat = atk / this.randi(RULES.flatDivMin, RULES.flatDivMax);
    let dmg = Math.max(0, (atk - def / 3) * elem * mult + flat);
    if (d.barrier) {
      const b = d.barrier;
      const ownMatchup = elementMult(a.element, b.element);
      const barrierElem = ownMatchup > 1 ? Math.max(1, elementMult(element, b.element)) + value(a, `weakBonus${a.element}`)
        : elementMult(element, b.element);
      const barrierDamage = (atk - def / 3 - b.def / 3) * barrierElem * mult + flat;
      dmg *= 1 - this.absorbBarrier(d, barrierDamage, consumeBarrier);
    }
    dmg *= 1 + (mods.dmgPct - value(d, 'mitigation') - value(d, `mitigate${a.element}`)) / 100;
    const chanceMit = d.effects?.chanceMitigation;
    if (chanceMit && chanceMit.value && this.chance(chanceMit.chance ?? 0)) dmg *= Math.max(0, 1 - chanceMit.value / 100);
    if (d.guarding) dmg *= Math.max(0, RULES.guardMult - value(d, 'guardMitigation') / 100);
    return Math.max(1, Math.floor(dmg));
  }

  // ---------- player phase ----------
  /** One unit acts immediately (§7). Returns the events; does not start the enemy phase. */
  act(key: string, action: Action = 'attack', targetKey?: string, startFrame = 0): BattleEvent[] {
    const ev: BattleEvent[] = [];
    if (this.arena) return ev;
    if (this.finishIfDecided(ev)) return ev;
    const a = this.party.find((p) => p.key === key);
    if (!a || !this.canAct(a) || !this.alive(this.enemies).length) return ev;
    this.acted.add(key);
    if (action === 'guard') {
      this.burstStreak.delete(a);
      a.guarding = true;
      ev.push({ t: 'guard', target: key });
      const gain = a.effects?.guardFill;
      if (gain) fill(a, gain.value, gain.percentFill ?? 0, ev);
    } else if (action === 'sbb' && this.canSbb(a)) {
      this.lastAction.set(key, 'sbb_use');
      this.burst(a, ev, startFrame, targetKey, a.sbb);
    } else if (action === 'burst' && this.canBurst(a)) {
      this.lastAction.set(key, 'bb_use');
      this.burst(a, ev, startFrame, targetKey);
    } else {
      this.lastAction.set(key, 'attack');
      const target = this.enemies.find((e) => e.key === targetKey && e.hp > 0);
      this.attack(a, target, ev, NO_MODS, a.hits, a.element, false, startFrame, a.dropChecks);
    }
    this.result.maxTurnDamage = Math.max(this.result.maxTurnDamage, this.turnDamage);
    this.nextWaveIfCleared(ev);
    return ev;
  }

  /** Enemy phase (§7), then a new player turn. */
  endPlayerPhase(): BattleEvent[] {
    const ev: BattleEvent[] = [];
    if (this.arena) return ev;
    if (this.finishIfDecided(ev) || this.over || this.phase !== 'player' || !this.alive(this.party).length) return ev;
    this.tickSlipDamage(this.party, ev);
    if (this.finishIfDecided(ev)) return ev;
    this.phase = 'enemy';
    ev.push({ t: 'enemyPhase' });
    for (const e of this.alive(this.enemies)) {
      // rand(min_act_count, max_act_count) (§7); zero is valid, an absent max defaults to the min.
      if (e.ailments?.[6]) continue;
      const lo = Math.max(0, Math.floor(e.minAct ?? 1));
      const hi = Math.max(lo, Math.floor(e.maxAct ?? lo));
      if (e.ai) { this.enemyAiTurn(e, lo, hi, ev); continue; }
      const n = this.randi(lo, hi);
      for (let i = 0; i < n && this.alive(this.party).length; i++) {
        if (e.hp <= 0) break;
        this.attack(e, undefined, ev, NO_MODS, e.hits, e.element, false, 0, 0);
      }
    }
    this.tickSlipDamage(this.enemies, ev);
    this.result.maxTurnDamage = Math.max(this.result.maxTurnDamage, this.turnDamage);
    if (this.nextWaveIfCleared(ev)) return ev;
    this.onTurnCompleted(ev);
    if (this.finishIfDecided(ev)) return ev;
    this.newTurn(ev);
    return ev;
  }

  /** What each player unit did last (bb_use / attack): the AI's party conditions read it. */
  private readonly lastAction = new Map<string, string>();

  /**
   * One monster's turn under its AI (ai.ts): the action budget is act_min plus a roll per extra action up to
   * act_max at act_rate percent (MonsterUnit::initTurnChild); each decision is an attack, a monster skill (the
   * ordinary skill's procs, sides swapped), a guard, a wait or the end of the turn.
   */
  private enemyAiTurn(e: Fighter, lo: number, hi: number, ev: BattleEvent[]) {
    let budget = lo;
    for (let i = lo; i < hi; i++) if (this.rand() * 100 < (e.actRate ?? 100)) budget++;
    const targetPool = (pool: number) => this.alive(pool === 1 ? this.enemies : this.party);
    const env = {
      hpPct: e.maxHp ? (e.hp / e.maxHp) * 100 : 0,
      opposing: new Set(this.lastAction.values()) as ReadonlySet<string>,
      skillFree: (slot: number) => slot === 0 ? !!e.skills?.length : !!e.skills?.[slot - 1],
      targetAvailable: (row: { t: number; s: string }) => {
        if (row.s !== 'target_mark' && row.s !== 'target_mark_off') return true;
        return targetPool(row.t).some(f => !!value(f, 'targetMark') === (row.s === 'target_mark'));
      },
      random: () => this.rand(),
    };
    for (const d of e.ai!.turn(this.turn, budget, env)) {
      const foes = this.alive(this.party);
      if (!foes.length || e.hp <= 0) break;
      const pool = targetPool(d.pool);
      const view = pool.map(f => ({
        hp: f.hp, maxHp: f.maxHp, atk: f.atk, def: f.def, element: f.element, bc: f.bc,
        cost: f.burst?.cost ?? 0, ailed: Object.keys(f.ailments ?? {}).length > 0, marked: !!value(f, 'targetMark'),
      }));
      const target = pool[searchTarget(d.term, view, e.element, () => this.rand())];
      if (d.type === 'guard') { this.burstStreak.delete(e); e.guarding = true; ev.push({ t: 'guard', target: e.key }); continue; }
      if (d.type === 'skill' && e.skills?.length) {
        const skill = d.skill ? e.skills[d.skill - 1] : this.pick(e.skills);
        if (skill) { this.burst(e, ev, 0, target?.key, skill, target); continue; }
      }
      if (d.type === 'attack' || d.type === 'skill') this.attack(e, d.pool === 1 ? undefined : target, ev, NO_MODS, e.hits, e.element, false, 0, 0);
    }
  }

  /** Run one Arena side turn. The Arena controller applies the clock and settles the result. */
  stepArenaTurn(): BattleEvent[] {
    const ev: BattleEvent[] = [];
    if (!this.arena || this.finishIfDecided(ev) || this.phase === 'over') return ev;
    const player = this.phase === 'player';
    const allies = player ? this.party : this.enemies;
    const foes = player ? this.enemies : this.party;
    this.hitLog.clear();
    this.turnDamage = 0;
    if (!player) ev.push({ t: 'enemyPhase' });
    if (this.turn > 1) {
      for (const f of allies) this.tickRecovery(f, ev);
      for (const f of allies) this.tickEffects(f, ev);
    }
    const opposing = new Set(foes.flatMap(f => this.lastAction.get(f.key) ?? []));
    if (['bb_use', 'sbb_use', 'ubb_use'].some(term => opposing.has(term))) opposing.add('skill_use');
    for (const f of allies) this.lastAction.delete(f.key);
    for (const f of this.alive(allies)) {
      if (f.hp <= 0 || f.ailments?.[6] || !this.alive(foes).length) continue;
      this.arenaAiTurn(f, allies, foes, opposing, ev);
    }
    this.tickSlipDamage(allies, ev);
    this.result.maxTurnDamage = Math.max(this.result.maxTurnDamage, this.turnDamage);
    if (!this.alive(this.party).length) this.finish(false, ev);
    else if (!this.alive(this.enemies).length) this.finish(true, ev);
    else {
      this.phase = player ? 'enemy' : 'player';
      if (this.phase === this.firstSide) ev.push({ t: 'turn', turn: ++this.turn });
    }
    return ev;
  }

  private arenaAiTurn(actor: Fighter, allies: Fighter[], foes: Fighter[], opposing: ReadonlySet<string>, ev: BattleEvent[]) {
    const targetIn = (pool: number, term: string, random: () => number) => {
      const units = this.alive(pool === 1 ? allies : foes);
      const candidates = units.map(f => ({
        hp: f.hp, maxHp: f.maxHp, atk: this.totalAtk(f), def: this.totalDef(f), element: f.element,
        bc: f.bc, cost: f.burst?.cost ?? f.sbb?.cost ?? 0, ailed: Object.keys(f.ailments ?? {}).length > 0,
        marked: !!value(f, 'targetMark'),
      }));
      return units[searchTarget(term, candidates, actor.element, random, false)];
    };
    const decisions = actor.ai?.decisions(this.turn, 1, {
      get hpPct() { return actor.hp / actor.maxHp * 100; },
      opposing,
      skillFree: slot => ((slot === 0 || slot === 2) && this.canSbb(actor))
        || ((slot === 0 || slot === 1) && this.canBurst(actor)),
      random: this.rand,
      targetAvailable: row => !['attack', 'skill'].includes(row.a[0]) || !!targetIn(row.t, row.s, () => 0),
    }) ?? [{ type: 'attack', pool: 2, term: 'random' }];
    for (const d of decisions) {
      if (!this.alive(foes).length) break;
      if (d.type === 'guard') {
        this.burstStreak.delete(actor);
        actor.guarding = true;
        ev.push({ t: 'guard', target: actor.key });
        const gain = actor.effects?.guardFill;
        if (gain) fill(actor, gain.value, gain.percentFill ?? 0, ev);
      } else if (d.type === 'skill' && this.canSbb(actor)) {
        this.lastAction.set(actor.key, 'sbb_use');
        this.burst(actor, ev, 0, undefined, actor.sbb);
      } else if (d.type === 'skill' && this.canBurst(actor)) {
        this.lastAction.set(actor.key, 'bb_use');
        this.burst(actor, ev, 0);
      } else if (d.type === 'attack' || d.type === 'skill') {
        this.lastAction.set(actor.key, 'attack');
        const target = d.pool === 1 ? undefined : targetIn(d.pool, d.term, this.rand);
        this.attack(actor, target, ev, NO_MODS, actor.hits, actor.element, false, 0, actor.dropChecks);
      }
    }
  }

  /** Convenience: run the given orders, then the enemy phase. */
  playTurn(orders: { key: string; action: Action; target?: string }[]): BattleEvent[] {
    const ev: BattleEvent[] = [];
    if (this.finishIfDecided(ev) || this.over) return ev;
    const waveAtStart = this.wave;
    // Orders given together start together, so their hits can spark (§5).
    for (const o of orders) {
      if (this.over || this.wave !== waveAtStart) break;
      ev.push(...this.act(o.key, o.action, o.target, 0));
    }
    if (!this.over && this.wave === waveAtStart) ev.push(...this.endPlayerPhase());
    return ev;
  }

  /** Auto battle: burst when full, else attack; everyone targets the same enemy so hits can spark. */
  autoOrders(): { key: string; action: 'attack' | 'burst'; target?: string }[] {
    const target = this.alive(this.enemies)[0]?.key;
    return this.alive(this.party).filter((p) => this.canAct(p))
      .map((p) => ({ key: p.key, action: this.canBurst(p) ? 'burst' as const : 'attack' as const, target }));
  }

  // ---------- internals ----------
  private attack(a: Fighter, target: Fighter | undefined, ev: BattleEvent[], mods: ActionMods, hits: Hit[], element: number,
    targetAll: boolean, startFrame: number, dropChecks: number, options: {
      elements?: number[]; drain?: [number, number]; tier?: BurstDef['tier'];
      overrideDamage?: (target: Fighter) => number | undefined; randomStrike?: { index: number; count: number };
    } = {}) {
    const { elements = [], drain, tier, overrideDamage, randomStrike } = options;
    const foes = this.alive(a.side === 'player' ? this.enemies : this.party);
    const targets = targetAll ? foes : [target && target.hp > 0 ? target : this.pick(foes)].filter((x): x is Fighter => !!x);
    if (!targets.length) return;
    if (mods === NO_MODS) this.burstStreak.delete(a);
    if (!randomStrike || randomStrike.index === 0) {
      ev.push({ t: 'attack', actor: a.key, target: targets[0]!.key, burst: targetAll || mods !== NO_MODS });
    }
    const crit = randomStrike === undefined && this.chance(this.critChance(a, mods)); // proc 13 never crits
    const attackElements = [element, ...elements.filter(Boolean)];
    for (let e = 1; e <= 6; e++) if (value(a, `element${e}`)) attackElements.push(e);
    const extra = mods === NO_MODS ? a.extraHits : undefined;
    const hitFrames: (Hit & { extra?: Fighter['extraHits'] })[] = extra
      ? hits.flatMap(h => [h, ...Array.from({ length: extra.count }, (_, i) =>
        ({ frame: h.frame + (i + 1) * extra.interval, pct: h.pct, extra }))])
        .sort((left, right) => left.frame - right.frame)
      : hits;
    let actionDamage = 0;
    const reflections: { actor: Fighter; damage: number }[] = [];
    for (const d of targets) {
      const effective = attackElements.reduce((best, e) => elementMult(e, d.element) > elementMult(best, d.element) ? e : best);
      const fixed = overrideDamage?.(d);
      const total = fixed === undefined ? Math.trunc(this.calcAttack(a, d, effective, crit, mods, true) / (randomStrike?.count ?? 1))
        : Math.trunc(fixed * (1 - this.absorbBarrier(d, fixed, true))
          * Math.max(0, 1 - value(d, 'mitigation') / 100));
      const weak = fixed === undefined && elementMult(effective, d.element) > 1;
      const resisted = fixed === undefined && elementMult(effective, d.element) < 1;
      let dealt = 0;
      let overkillHits = 0;
      let reraised = false;
      hitFrames.forEach((h, i) => {
        if (d.hp <= 0 || reraised) { overkillHits++; return; }
        const frame = startFrame + h.frame;
        const bonusHit = h.extra;
        const damage = Math.floor(total * h.pct / 100);
        let dmg = Math.max(1, Math.trunc(damage * (1 + (bonusHit?.damagePct ?? 0) / 100)));
        const spark = (this.arena || a.side === 'player') && this.isSpark(a.key, d.key, frame);
        if (spark) {
          const bonus = value(a, 'sparkDamage') + value(a, 'selfSpark') + value(d, 'sparkVulnerability') + this.trigger(a, 'sparkCrit');
          const mult = RULES.sparkMult - 0.5 * value(d, 'sparkBaseResist') / 100 + bonus * (1 - value(d, 'sparkBuffResist') / 100) / 100;
          dmg = Math.floor(dmg * Math.max(1, mult));
          if (a.side === 'player') this.result.sparks++;
          ev.push({ t: 'spark', actor: a.key, target: d.key, frame });
        }
        d.hp = Math.max(0, d.hp - dmg);
        dealt += dmg;
        this.turnDamage += a.side === 'player' ? dmg : 0;
        ev.push({ t: 'hit', actor: a.key, target: d.key, dmg, crit: fixed === undefined && crit, weak, resisted, spark,
          hitIndex: (randomStrike?.index ?? 0) * hits.length + i, frame });
        if (!d.hp) reraised = this.reraise(d, ev);
        if (this.arena || a.side === 'player') this.hitDrops(a, d, dropChecks, mods, spark, ev, bonusHit);
        if (spark) {
          const bc = this.trigger(a, 'bcSpark'), hp = this.trigger(a, 'healSpark');
          if (bc) fill(a, bc, 0, ev);
          if (hp) heal(a, hp, ev);
        }
      });
      if (d.hp > 0) {
        const reflected = Math.floor(dealt * this.trigger(d, 'reflectDamage') / 100);
        if (reflected) reflections.push({ actor: d, damage: reflected });
        for (let id = 1; id <= 6; id++) inflict(a, id, value(d, `counterAilment${id}`), pct => this.chance(pct), ev);
        const hp = this.trigger(d, 'healHit'), bc = this.trigger(d, 'bcHit');
        if (hp) heal(d, Math.floor(dealt * hp / 100), ev);
        if (bc) fill(d, bc, 0, ev);
        for (let i = 0; i < 3; i++) {
          const stat = stats[i]!;
          const reduction = a.effects?.[`attackDown${stat}`];
          if (reduction && this.chance((reduction.chance ?? 0) * (1 - value(d, `resist${i + 7}`) / 100))) {
            setEffect(d, `down${stat}`, reduction.value, reduction.debuffTurns ?? 1);
          }
        }
        for (let id = 1; id <= 6; id++) inflict(d, id, value(a, `inflict${id}`), pct => this.chance(pct), ev);
      }
      actionDamage += dealt;
      if (a.side === 'player') this.result.oneAttackDamage = Math.max(this.result.oneAttackDamage, dealt);
      if (d.hp <= 0) {
        d.guarding = false;
        ev.push(this.arena ? { t: 'death', target: d.key, tier, weak } : { t: 'death', target: d.key });
        if (this.arena && overkillHits) ev.push({ t: 'overkill', actor: a.key, target: d.key, hits: overkillHits });
      }
    }
    // exitAction uses the actor's entire damage log, including every AoE target.
    const absorb = (drain ? this.range(...drain) : 0) + this.trigger(a, 'drain');
    if (absorb) heal(a, Math.floor(actionDamage * absorb / 100), ev);
    for (const { actor, damage } of reflections) {
      // Native reflected damage clears DamageData's death flag.
      a.hp = Math.max(1, a.hp - damage);
      ev.push({ t: 'hit', actor: actor.key, target: a.key, dmg: damage, crit: false, weak: false, hitIndex: 0 });
    }
    if (a.side === 'enemy') this.onPartyHealthChanged(ev);
  }

  /** Spark (§5): another party unit hit the same target within the window this phase. */
  private isSpark(actor: string, target: string, frame: number): boolean {
    const log = this.hitLog.get(target) ?? [];
    const spark = log.some((h) => h.actor !== actor && Math.abs(h.frame - frame) <= RULES.sparkWindow);
    log.push({ actor, frame });
    this.hitLog.set(target, log);
    return spark;
  }

  /** Per-hit BC / HC / zel / karma drops (§3, §4). */
  private hitDrops(a: Fighter, d: Fighter, checks: number, mods: ActionMods, spark: boolean, ev: BattleEvent[], extra?: Fighter['extraHits']) {
    const x2 = spark ? 2 : 1;
    const mine = a.side === 'player';
    const allies = mine ? this.party : this.enemies;
    let bc = 0;
    const bcChance = (RULES.bcChance + mods.bcPct) * (1 - value(d, 'bcBaseDropResist') / 100)
      + value(a, 'bcDrop') * (1 - value(d, 'bcBonusDropResist') / 100);
    for (let i = 0; i < checks; i++) if (this.chance(bcChance * x2 + (extra?.bcPct ?? 0))) bc++;
    for (let i = 0; i < bc; i++) {
      const to = this.pick(this.alive(allies));
      if (!to) break;
      const gain = to.ailments?.[5] ? 0 : Math.max(0, 1 + value(to, 'bcEfficacy') / 100);
      const gainPct = value(to, 'bcGain');
      const adjusted = gainPct ? Math.trunc(gain * Math.max(0, 100 + gainPct)) / 100 : gain;
      to.bc = Math.min(gaugeCapacity(to) ?? Infinity, to.bc + adjusted);
      if (mine) this.result.bcCollected++;
      ev.push({ t: 'crystal', kind: 'bc', from: d.key, to: to.key, amount: 1 }, { t: 'bc', target: to.key, bc: to.bc });
    }
    let hc = 0;
    const hcChance = (RULES.hcChance + mods.hcPct) * (1 - value(d, 'hcBaseDropResist') / 100)
      + value(a, 'hcDrop') * (1 - value(d, 'hcBonusDropResist') / 100);
    if (this.chance(hcChance * x2 + (extra?.hcPct ?? 0))) {
      const hurt = this.alive(allies).filter((p) => p.hp < p.maxHp);
      const to = this.pick(hurt.length ? hurt : this.alive(allies));
      if (to) {
        const amount = Math.max(1, Math.floor(this.totalRec(to) / this.randf(RULES.hcDivMin, RULES.hcDivMax) * Math.max(0, 1 + value(to, 'hcEfficacy') / 100)));
        to.hp = Math.min(to.maxHp, to.hp + amount);
        hc = 1;
        if (mine) this.result.hcCollected++;
        ev.push({ t: 'crystal', kind: 'hc', from: d.key, to: to.key, amount: 1 }, { t: 'heal', target: to.key, amount });
      }
    }
    let zel = 0, karma = 0;
    // Each drop is max / original drop count (§4), so the total never exceeds the max.
    const counts = this.dropCounts.get(d) ?? { zel: d.zelDrops ?? 0, karma: d.karmaDrops ?? 0 };
    if (!this.arena && (d.zelDrops ?? 0) > 0 && this.chance(RULES.zelChance * x2 + (extra?.zelPct ?? 0))) {
      zel = Math.floor((d.zel ?? 0) / Math.max(1, counts.zel));
      d.zelDrops!--;
    }
    if (!this.arena && (d.karmaDrops ?? 0) > 0 && this.chance(RULES.karmaChance * x2)) {
      karma = Math.floor((d.karma ?? 0) / Math.max(1, counts.karma));
      d.karmaDrops!--;
    }
    this.result.zel += zel;
    this.result.karma += karma;
    if (bc || hc || zel || karma) ev.push({ t: 'drops', zel, karma, bc, hc, from: d.key });
  }

  /** Brave Burst (§2): spend the gauge, run the procs in order. */
  private burst(a: Fighter, ev: BattleEvent[], startFrame: number, targetKey?: string, skill?: BurstDef, chosen?: Fighter, item = false) {
    // A player's burst spends gauge; a monster skill (enemy AI) is free and runs the same procs with the sides swapped.
    const b = skill ?? a.burst!;
    const mine = a.side === 'player';
    const alliesOf = mine ? this.party : this.enemies;
    const foesOf = mine ? this.enemies : this.party;
    const tier = b === a.sbb ? 'sbb' : b.tier ?? 'bb';
    const last = this.burstStreak.get(a);
    const repeatCount = last?.id === b.id ? last.repeat + 1 : 0;
    if (!item) this.burstStreak.set(a, { id: b.id, repeat: repeatCount });
    if (!skill || (mine && !item) || (this.arena && !item)) {
      a.bc -= tier === 'sbb' && b === a.sbb ? gaugeCapacity(a)! : b.cost;
      if (mine) this.result.burstsUsed++;
      ev.push({ t: 'bc', target: a.key, bc: a.bc });
      if (this.arena) ev.push({ t: 'skill', actor: a.key, tier });
    }
    let attacked = item;
    const announce = () => {
      if (!attacked) ev.push({ t: 'attack', actor: a.key, target: a.key, burst: true });
      attacked = true;
    };
    const selected = chosen ?? foesOf.find(f => f.key === targetKey && f.hp > 0);
    for (const p of b.procs) {
      const element = b.useCasterElement ? a.element : b.element || a.element;
      const targets = (side: 'ally' | 'enemy', dead = false) => {
        const ally = p.targetType === undefined ? side === 'ally' : p.targetType !== 2;
        const group = p.targetType === 3 ? [a] : ally ? alliesOf : foesOf;
        const valid = group.filter(f => dead ? f.hp <= 0 : f.hp > 0);
        if (p.targetAll ?? (ally || b.targetAll)) return valid;
        const target = selected && valid.includes(selected) ? selected : ally && valid.includes(a) ? a : this.pick(valid);
        return target ? [target] : [];
      };
      PROC_REGISTRY.get(p.id)!.apply({
        actor: a, params: p.params, events: ev, announce, repeatCount,
        // A single-target item (target_area 1) affects only the chosen ally, even for procs that always hit all allies.
        allies: () => (item && !p.targetAll ? this.alive([a]) : this.alive(alliesOf)),
        totalRec: f => this.totalRec(f), buffTurns: f => this.buffTurns(f),
        random: (lo, hi) => this.range(lo, hi), chance: pct => this.chance(pct),
        targets, dispel: f => this.dispel(f, ev),
        attack: (mods, elements, drain, overrideDamage) => {
          mods.atkPct += value(a, `${tier}Atk`) + value(a, `${tier}AtkDown`);
          this.attack(a, selected, ev, mods, p.hits ?? b.hits, element,
            p.targetAll ?? b.targetAll, startFrame, b.dropChecks ?? a.dropChecks, { elements, drain, tier, overrideDamage });
          attacked = true;
        },
        randomAttack: (mods, strikes, delay, interval) => {
          const foes = this.alive(foesOf);
          const count = Math.trunc(strikes);
          if (count < 1 || !foes.length) return;
          const queued = Array.from({ length: count }, () => this.pick(foes)!);
          const hits = p.hits ?? b.hits;
          mods.atkPct += value(a, `${tier}Atk`) + value(a, `${tier}AtkDown`);
          queued.forEach((f, i) => {
            if (f.hp > 0) this.attack(a, f, ev, mods, hits, element, false,
              startFrame + delay + i * interval, b.dropChecks ?? a.dropChecks, { tier, randomStrike: { index: i, count } });
          });
          attacked = true;
        },
        specialAttack: (damage, options) => {
          const fighters = targets('enemy');
          if (!fighters.length) return;
          if (!attacked) ev.push({ t: 'attack', actor: a.key, target: fighters[0]!.key, burst: true });
          attacked = true;
          const hits = options?.frame === undefined ? p.hits ?? b.hits : [{ frame: options.frame, pct: 100 }];
          for (const f of fighters) {
            const base = damage(f);
            const total = base > 0 && options?.barrier ? Math.trunc(base * (1 - this.absorbBarrier(f, base, true))) : base;
            if (total <= 0) continue;
            let dealt = 0;
            for (const [i, h] of hits.entries()) {
              if (f.hp <= 0) break;
              const dmg = Math.trunc(total * h.pct / 100);
              if (dmg <= 0) continue;
              this.specialHit(a, f, dmg, ev, i, startFrame + h.frame + (options?.delay ?? 0), tier, options?.instantKill);
              dealt += dmg;
            }
            if (mine) this.result.oneAttackDamage = Math.max(this.result.oneAttackDamage, dealt);
          }
        },
      });
    }
    if (!attacked) ev.push({ t: 'attack', actor: a.key, target: a.key, burst: true });
    this.onPartyHealthChanged(ev);
  }

  /**
   * Use a battle item (ItemMst skill_type = proc id, params in 2Smu5Mtq): runs its proc on the chosen ally
   * (or all allies) without spending gauge or the unit's action. Returns [] when it cannot be used.
   */
  useItem(itemId: number, def: BurstDef, targetKey?: string): BattleEvent[] {
    if (this.arena || this.over || !this.alive(this.party).length) return [];
    const target = this.party.find(f => f.key === targetKey) ?? this.alive(this.party)[0];
    if (!target) return [];
    const ev: BattleEvent[] = [];
    this.burst(target, ev, 0, target.key, def, undefined, true);
    this.result.itemsUsed[itemId] = (this.result.itemsUsed[itemId] ?? 0) + 1;
    this.finishIfDecided(ev);
    return ev;
  }

  /** Per-stat buff timers; fighters created with only `buffs.turns` inherit it for their active stats. */
  private buffTurns(f: Fighter) {
    if (!f.buffTurns) {
      const t = (k: 'atk' | 'def' | 'rec' | 'crit') => ((f.buffs[k] ?? 0) ? f.buffs.turns : 0);
      f.buffTurns = { atk: t('atk'), def: t('def'), rec: t('rec'), crit: t('crit') };
    }
    return f.buffTurns;
  }

  private newTurn(ev: BattleEvent[]) {
    this.turn++;
    this.phase = 'player';
    this.acted.clear();
    this.hitLog.clear();
    this.turnDamage = 0;
    for (const p of this.party) this.tickRecovery(p, ev);
    for (const f of [...this.party, ...this.enemies]) this.tickEffects(f, ev);
    ev.push({ t: 'turn', turn: this.turn });
  }

  private tickRecovery(f: Fighter, ev: BattleEvent[]) {
    f.guarding = false;
    if (f.buffs.turns > 0) {
      const bt = this.buffTurns(f);
      for (const k of ['atk', 'def', 'rec', 'crit'] as const) {
        if (bt[k] > 0 && --bt[k] === 0) f.buffs[k] = 0;
      }
      f.buffs.turns = Math.max(bt.atk, bt.def, bt.rec, bt.crit);
    }
    if (f.hot && f.hp > 0) {
      const amount = this.randi(f.hot.lo, f.hot.hi) + Math.floor((this.totalRec(f) * (1 + f.hot.recPct / 100)) / 10);
      f.hp = Math.min(f.maxHp, f.hp + amount);
      ev.push({ t: 'heal', target: f.key, amount });
      if (--f.hot.turns <= 0) f.hot = f.passiveHot;
    }
  }

  private tickEffects(f: Fighter, ev: BattleEvent[]) {
    f.guarding = false;
    if (f.hp > 0 && f.ailments?.[1]) {
      const loss = Math.min(f.hp - 1, Math.floor(f.maxHp / 10));
      f.hp -= loss;
      ev.push({ t: 'poison', target: f.key, amount: loss });
    }
    if (f.hp > 0 && value(f, 'bcTurn')) fill(f, value(f, 'bcTurn'), 0, ev);
    if (f.extraHits && --f.extraHits.turns <= 0) delete f.extraHits;
    for (const [id, turns] of Object.entries(f.ailments ?? {})) {
      if (turns <= 1) delete f.ailments![+id];
      else f.ailments![+id] = turns - 1;
    }
    for (const key of Object.keys(f.effects ?? {}) as Effect[]) {
      if (--f.effects![key]!.turns <= 0) {
        const permanent = f.passiveEffects?.[key];
        if (permanent) f.effects![key] = permanent;
        else delete f.effects![key];
      }
    }
  }

  private dispel(f: Fighter, ev: BattleEvent[]) {
    for (const stat of stats) {
      if (f.buffs[stat]) ev.push({ t: 'buff', target: f.key, stat, pct: 0, turns: 0 });
      f.buffs[stat] = 0;
    }
    f.buffs.turns = 0;
    delete f.buffTurns;
    f.hot = f.passiveHot;
    delete f.extraHits;
    for (const key of Object.keys(f.effects ?? {}) as Effect[]) {
      if (key.startsWith('down') || key.endsWith('Vulnerability') || key.endsWith('AtkDown')
        || key === 'bcGain' || key === 'reraiseChance' || key === 'targetMark') continue;
      const passive = f.passiveEffects?.[key];
      if (passive) f.effects![key] = passive;
      else delete f.effects![key];
    }
  }

  private absorbBarrier(f: Fighter, damage: number, consume: boolean): number {
    const barrier = f.barrier;
    if (!barrier || barrier.hp <= 0) return 0;
    const fraction = barrier.absorb / 100;
    const cost = Math.max(1, damage * fraction);
    const absorbed = fraction * Math.min(1, barrier.hp / cost);
    if (consume) {
      barrier.hp = Math.max(0, Math.trunc(barrier.hp - cost));
      if (!barrier.hp) delete f.barrier;
    }
    return absorbed;
  }

  private reraise(f: Fighter, ev: BattleEvent[]): boolean {
    const guaranteed = f.effects?.reraise;
    const rolled = f.effects?.reraiseChance;
    const effect = guaranteed ?? rolled;
    if (!effect || (!guaranteed && !this.chance(effect.chance ?? 0))) return false;
    delete f.effects!.reraise;
    delete f.effects!.reraiseChance;
    heal(f, Math.max(1, Math.trunc(f.maxHp * effect.value / 100)), ev);
    return true;
  }

  private specialHit(a: Fighter, d: Fighter, dmg: number, ev: BattleEvent[], hitIndex: number, frame: number,
    tier?: BurstDef['tier'], instantKill = false) {
    d.hp = instantKill ? 0 : Math.max(0, d.hp - dmg);
    ev.push({ t: 'hit', actor: a.key, target: d.key, dmg, crit: false, weak: false, hitIndex, frame });
    if (a.side === 'player' && d.side === 'enemy') this.turnDamage += dmg;
    if (d.hp <= 0 && (instantKill || !this.reraise(d, ev))) {
      d.guarding = false;
      ev.push(this.arena ? { t: 'death', target: d.key, tier } : { t: 'death', target: d.key });
    }
  }

  private tickSlipDamage(targets: Fighter[], ev: BattleEvent[]) {
    for (const target of this.alive(targets)) {
      const effect = target.slipDamage;
      if (!effect) continue;
      const foes = target.side === 'player' ? this.enemies : this.party;
      const source = foes.find(f => f.key === effect.source);
      if (source) {
        // calcSlipDamage uses the source's raw ATK twice and subtracts the full raw DEF.
        const atk = Math.trunc(source.atk * (1 + effect.atkPct / 100)) + effect.atkAdd;
        const element = effect.useElement ? elementMult(source.element, target.element) : 1;
        const raw = (atk - target.def) * element * this.randf(RULES.varMin, RULES.varMax)
          + Math.trunc(atk / this.randi(RULES.flatDivMin, RULES.flatDivMax));
        const damage = Math.trunc(raw * (1 + effect.dmgPct / 100));
        const mitigated = Math.max(1, Math.trunc(damage * (1 - value(target, 'slipMitigation') / 100)));
        this.specialHit(source, target, mitigated, ev, 0, 0);
        if (target.side === 'player') this.onPartyHealthChanged(ev);
      }
      if (--effect.turns <= 0) delete target.slipDamage;
    }
  }

  private nextWaveIfCleared(ev: BattleEvent[]): boolean {
    if (this.alive(this.enemies).length) return false;
    this.wave++;
    // Skip waves that have no living enemies.
    while (this.wave < this.waves.length && !this.alive(this.enemies).length) this.wave++;
    if (this.wave >= this.waves.length) { this.finish(true, ev); return true; }
    this.onTurnCompleted(ev);
    ev.push({ t: 'wave', wave: this.wave, enemies: this.enemies });
    this.newTurn(ev);
    return true;
  }

  private finish(win: boolean, ev: BattleEvent[]) {
    this.phase = 'over';
    this.result.win = win;
    this.result.turns = this.turn;
    ev.push({ t: 'end', win });
  }
}
