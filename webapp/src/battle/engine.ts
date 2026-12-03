// Turn-based battle simulation following the original client's rules (UI-agnostic,
// deterministic with a seed). Every rule cites work/re/BATTLE_SPEC.md (§n), which
// lists the libgame.so functions/addresses it was read from. Items marked
// "assumed" there are assumptions, not confirmed code.
//
// Flow (§7): player phase — each living unit acts once, immediately (act());
// then the enemy phase (endPlayerPhase()). playTurn()/autoOrders() wrap both.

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
export function parseHits(damageFrame: string | undefined): Hit[] {
  const hits = (damageFrame ?? '').split(',').map((h) => h.split(':')).filter((p) => p.length >= 2)
    .map(([f, p]) => ({ frame: Number(f), pct: Number(p) })).filter((h) => h.pct > 0);
  return hits.length ? hits : [{ frame: 0, pct: 100 }];
}

export interface BurstDef {
  id: number; name: string;
  /** Gauge cost in BC (level_info cost / 100, §3). */
  cost: number;
  procs: { id: number; params: number[] }[];
  hits: Hit[]; targetAll: boolean; element: number;
  /** BC drop checks per hit for this skill (SkillMst drop_check_cnt, §3). */
  dropChecks?: number;
}

/** Leader skill passive (§6): stat % boosts, optionally limited to elements. */
export interface LeaderSkill { elements: number[]; atk: number; def: number; rec: number; crit: number; hp: number }

export interface Fighter {
  key: string; side: 'player' | 'enemy'; unitId: number; name: string; element: number;
  maxHp: number; hp: number; atk: number; def: number; rec: number;
  hits: Hit[]; dropChecks: number;
  /** BB gauge in BC (100 gauge points = 1 BC, §3). */
  bc: number; burst?: BurstDef;
  buffs: { atk: number; def: number; rec: number; turns: number; crit?: number };
  /** Leader-skill percentages applied by the Battle constructor. */
  ls?: { atk: number; def: number; rec: number; crit: number };
  hot?: { lo: number; hi: number; recPct: number; turns: number };
  guarding?: boolean;
  // Enemy-only (MonsterMst, §4/§7).
  zel?: number; karma?: number; zelDrops?: number; karmaDrops?: number;
  minAct?: number; maxAct?: number;
  pos?: { x: number; y: number };
}

export type Action = 'attack' | 'burst' | 'guard';

export type BattleEvent =
  | { t: 'wave'; wave: number; enemies: Fighter[] }
  | { t: 'turn'; turn: number }
  | { t: 'attack'; actor: string; target: string; burst?: boolean }
  | { t: 'hit'; actor: string; target: string; dmg: number; crit: boolean; weak: boolean; resisted?: boolean; spark?: boolean; hitIndex: number; frame?: number }
  | { t: 'spark'; actor: string; target: string; frame: number }
  | { t: 'guard'; target: string }
  | { t: 'heal'; target: string; amount: number }
  | { t: 'buff'; target: string; stat: 'atk' | 'def' | 'rec' | 'crit'; pct: number; turns: number }
  | { t: 'bc'; target: string; bc: number }
  | { t: 'crystal'; kind: 'bc' | 'hc'; from: string; to: string; amount: number }
  | { t: 'death'; target: string }
  | { t: 'drops'; zel: number; karma: number; bc: number; hc: number; from?: string }
  | { t: 'enemyPhase' }
  | { t: 'end'; win: boolean };

export interface BattleResult {
  win: boolean; turns: number; zel: number; karma: number; bcCollected: number; hcCollected: number;
  maxTurnDamage: number; oneAttackDamage: number; burstsUsed: number; sparks: number;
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
  guardMult: 0.5, // assumed (§7)
} as const;

/** Modifiers an action carries (proc 1 params, §2). */
export interface ActionMods { atkPct: number; atkAdd: number; critPct: number; bcPct: number; hcPct: number; dmgPct: number }
const NO_MODS: ActionMods = { atkPct: 0, atkAdd: 0, critPct: 0, bcPct: 0, hcPct: 0, dmgPct: 0 };

export const SKIPPED_PROCS = new Set<number>();

/** Apply a leader skill (§6) to the party: additive % on ATK/DEF/REC/crit, max HP boost. Idempotent per fighter. */
export function applyLeaderSkill(party: Fighter[], ls: LeaderSkill) {
  for (const f of party) {
    if (f.ls || (ls.elements.length && !ls.elements.includes(f.element))) continue;
    f.ls = { atk: ls.atk, def: ls.def, rec: ls.rec, crit: ls.crit };
    if (ls.hp) {
      const hp = Math.floor(f.maxHp * (1 + ls.hp / 100));
      f.hp = Math.min(hp, f.hp + (hp - f.maxHp));
      f.maxHp = hp;
    }
  }
}

/** LeaderSkillMst process_id/process_param -> LeaderSkill (§6). Only passives 1 and 2; others return undefined. */
export function parseLeaderSkill(processId: string, processParam: string): LeaderSkill | undefined {
  const ids = String(processId).split('@');
  const params = String(processParam).split('@').map((g) => g.split(',').map(Number));
  const out: LeaderSkill = { elements: [], atk: 0, def: 0, rec: 0, crit: 0, hp: 0 };
  let used = false;
  ids.forEach((id, i) => {
    const p = params[i] ?? [];
    if (id === '1') {
      const [atk = 0, def = 0, rec = 0, crit = 0, hp = 0] = p;
      Object.assign(out, { atk: out.atk + atk, def: out.def + def, rec: out.rec + rec, crit: out.crit + crit, hp: out.hp + hp });
      used = true;
    } else if (id === '2') {
      const [e1 = 0, e2 = 0, atk = 0, def = 0, rec = 0, crit = 0, hp = 0] = p;
      out.elements = [e1, e2].filter((e) => e > 0);
      Object.assign(out, { atk: out.atk + atk, def: out.def + def, rec: out.rec + rec, crit: out.crit + crit, hp: out.hp + hp });
      used = true;
    }
  });
  return used ? out : undefined;
}

export class Battle {
  readonly party: Fighter[];
  waves: Fighter[][];
  wave = 0;
  turn = 1;
  phase: 'player' | 'enemy' | 'over' = 'player';
  readonly acted = new Set<string>();
  readonly result: BattleResult = { win: false, turns: 0, zel: 0, karma: 0, bcCollected: 0, hcCollected: 0, maxTurnDamage: 0, oneAttackDamage: 0, burstsUsed: 0, sparks: 0 };
  private rand: () => number;
  private turnDamage = 0;
  /** Hits landed this player phase: target -> frames (for sparks, §5). */
  private hitLog = new Map<string, { actor: string; frame: number }[]>();

  constructor(party: Fighter[], waves: Fighter[][], seed = Date.now(), leader?: LeaderSkill) {
    this.party = party;
    this.waves = waves;
    this.rand = rng(seed);
    if (leader) applyLeaderSkill(this.party, leader);
  }

  // ---------- queries ----------
  get enemies(): Fighter[] { return this.waves[this.wave] ?? []; }
  alive(list: Fighter[]) { return list.filter((f) => f.hp > 0); }
  get over(): boolean { return this.phase === 'over' || this.alive(this.party).length === 0 || this.wave >= this.waves.length; }
  canBurst(f: Fighter): boolean { return !!f.burst && f.hp > 0 && f.bc >= f.burst.cost; }
  canAct(f: Fighter): boolean { return this.phase === 'player' && f.side === 'player' && f.hp > 0 && !this.acted.has(f.key); }
  /** True once every living party member has acted this turn. */
  get allActed(): boolean { return this.alive(this.party).every((p) => this.acted.has(p.key)); }

  start(): BattleEvent[] {
    return [{ t: 'wave', wave: 0, enemies: this.enemies }, { t: 'turn', turn: this.turn }];
  }

  // ---------- random helpers ----------
  private randf(min: number, max: number) { return min + this.rand() * (max - min); }
  private randi(min: number, max: number) { return min + Math.floor(this.rand() * (max - min + 1)); }
  private chance(pct: number) { return this.rand() * 100 < pct; }
  private pick<T>(list: T[]): T | undefined { return list[Math.floor(this.rand() * list.length)]; }

  // ---------- stats (§1, §6) ----------
  totalAtk(f: Fighter, mods: ActionMods = NO_MODS): number {
    const pct = mods.atkPct + f.buffs.atk + (f.ls?.atk ?? 0);
    return Math.floor((f.atk + mods.atkAdd) * (1 + pct / 100));
  }
  totalDef(f: Fighter): number { return Math.floor(f.def * (1 + (f.buffs.def + (f.ls?.def ?? 0)) / 100)); }
  totalRec(f: Fighter): number { return Math.floor(f.rec * (1 + (f.buffs.rec + (f.ls?.rec ?? 0)) / 100)); }
  critChance(f: Fighter, mods: ActionMods = NO_MODS): number {
    return Math.min(100, RULES.critBase + mods.critPct + (f.buffs.crit ?? 0) + (f.ls?.crit ?? 0));
  }

  /**
   * BattleUnit::calcAttack (§1): total damage of one action on one target, before the hit split.
   * damage = max(0, (ATK − DEF/3) × element × (crit ? rand(1.5,1.6) : rand(0.9,1.0)) + ATK / rand(25..32))
   *          × (1 + dmg%/100), min 1.
   */
  calcAttack(a: Fighter, d: Fighter, element: number, crit: boolean, mods: ActionMods = NO_MODS): number {
    const atk = this.totalAtk(a, mods);
    const def = this.totalDef(d);
    const elem = elementMult(element, d.element);
    const mult = crit ? Math.min(RULES.critCap, Math.max(0.9, this.randf(RULES.critMin, RULES.critMax))) : this.randf(RULES.varMin, RULES.varMax);
    const flat = atk / this.randi(RULES.flatDivMin, RULES.flatDivMax);
    let dmg = Math.max(0, (atk - def / 3) * elem * mult + flat);
    dmg *= 1 + mods.dmgPct / 100;
    if (d.guarding) dmg *= RULES.guardMult;
    return Math.max(1, Math.floor(dmg));
  }

  // ---------- player phase ----------
  /** One unit acts immediately (§7). Returns the events; does not start the enemy phase. */
  act(key: string, action: Action = 'attack', targetKey?: string, startFrame = 0): BattleEvent[] {
    const ev: BattleEvent[] = [];
    const a = this.party.find((p) => p.key === key);
    if (!a || !this.canAct(a) || !this.alive(this.enemies).length) return ev;
    this.acted.add(key);
    if (action === 'guard') {
      a.guarding = true;
      ev.push({ t: 'guard', target: key });
    } else if (action === 'burst' && this.canBurst(a)) {
      this.burst(a, ev, startFrame);
    } else {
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
    if (this.over || this.phase !== 'player') return ev;
    this.phase = 'enemy';
    ev.push({ t: 'enemyPhase' });
    for (const e of this.alive(this.enemies)) {
      const n = this.randi(Math.max(1, e.minAct ?? 1), Math.max(1, e.maxAct ?? e.minAct ?? 1));
      for (let i = 0; i < n && this.alive(this.party).length; i++) {
        this.attack(e, undefined, ev, NO_MODS, e.hits, e.element, false, 0, 0);
      }
    }
    if (!this.alive(this.party).length) { this.finish(false, ev); return ev; }
    this.newTurn(ev);
    return ev;
  }

  /** Convenience: run the given orders, then the enemy phase. */
  playTurn(orders: { key: string; action: Action; target?: string }[]): BattleEvent[] {
    const ev: BattleEvent[] = [];
    if (this.over) return ev;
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
    return this.alive(this.party).filter((p) => !this.acted.has(p.key))
      .map((p) => ({ key: p.key, action: this.canBurst(p) ? 'burst' as const : 'attack' as const, target }));
  }

  // ---------- internals ----------
  private attack(a: Fighter, target: Fighter | undefined, ev: BattleEvent[], mods: ActionMods, hits: Hit[], element: number,
    targetAll: boolean, startFrame: number, dropChecks: number) {
    const foes = this.alive(a.side === 'player' ? this.enemies : this.party);
    const targets = targetAll ? foes : [target && target.hp > 0 ? target : this.pick(foes)].filter((x): x is Fighter => !!x);
    if (!targets.length) return;
    ev.push({ t: 'attack', actor: a.key, target: targets[0]!.key, burst: targetAll || mods !== NO_MODS });
    const crit = this.chance(this.critChance(a, mods)); // rolled once per action (procCommand, §1)
    for (const d of targets) {
      const total = this.calcAttack(a, d, element, crit, mods);
      const weak = elementMult(element, d.element) > 1;
      const resisted = elementMult(element, d.element) < 1;
      let dealt = 0;
      hits.forEach((h, i) => {
        if (d.hp <= 0) return;
        const frame = startFrame + h.frame;
        let dmg = Math.max(1, Math.floor((total * h.pct) / 100));
        const spark = a.side === 'player' && this.isSpark(a.key, d.key, frame);
        if (spark) { dmg = Math.floor(dmg * RULES.sparkMult); this.result.sparks++; ev.push({ t: 'spark', actor: a.key, target: d.key, frame }); }
        d.hp = Math.max(0, d.hp - dmg);
        dealt += dmg;
        this.turnDamage += a.side === 'player' ? dmg : 0;
        ev.push({ t: 'hit', actor: a.key, target: d.key, dmg, crit, weak, resisted, spark, hitIndex: i, frame });
        if (a.side === 'player') this.hitDrops(d, dropChecks, mods, spark, ev);
      });
      if (a.side === 'player') this.result.oneAttackDamage = Math.max(this.result.oneAttackDamage, dealt);
      if (d.hp <= 0) { d.guarding = false; ev.push({ t: 'death', target: d.key }); }
    }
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
  private hitDrops(d: Fighter, checks: number, mods: ActionMods, spark: boolean, ev: BattleEvent[]) {
    const x2 = spark ? 2 : 1;
    let bc = 0;
    for (let i = 0; i < checks; i++) if (this.chance((RULES.bcChance + mods.bcPct) * x2)) bc++;
    for (let i = 0; i < bc; i++) {
      const to = this.pick(this.alive(this.party));
      if (!to) break;
      to.bc = to.burst ? Math.min(to.burst.cost, to.bc + 1) : to.bc + 1;
      this.result.bcCollected++;
      ev.push({ t: 'crystal', kind: 'bc', from: d.key, to: to.key, amount: 1 }, { t: 'bc', target: to.key, bc: to.bc });
    }
    let hc = 0;
    if (this.chance((RULES.hcChance + mods.hcPct) * x2)) {
      const hurt = this.alive(this.party).filter((p) => p.hp < p.maxHp);
      const to = this.pick(hurt.length ? hurt : this.alive(this.party));
      if (to) {
        const amount = Math.max(1, Math.floor(this.totalRec(to) / this.randf(RULES.hcDivMin, RULES.hcDivMax)));
        to.hp = Math.min(to.maxHp, to.hp + amount);
        hc = 1;
        this.result.hcCollected++;
        ev.push({ t: 'crystal', kind: 'hc', from: d.key, to: to.key, amount: 1 }, { t: 'heal', target: to.key, amount });
      }
    }
    let zel = 0, karma = 0;
    if ((d.zelDrops ?? 0) > 0 && this.chance(RULES.zelChance * x2)) {
      zel = Math.floor((d.zel ?? 0) / Math.max(1, d.zelDrops!));
      d.zelDrops!--;
    }
    if ((d.karmaDrops ?? 0) > 0 && this.chance(RULES.karmaChance * x2)) {
      karma = Math.floor((d.karma ?? 0) / Math.max(1, d.karmaDrops!));
      d.karmaDrops!--;
    }
    this.result.zel += zel;
    this.result.karma += karma;
    if (bc || hc || zel || karma) ev.push({ t: 'drops', zel, karma, bc, hc, from: d.key });
  }

  /** Brave Burst (§2): spend the gauge, run the procs in order. */
  private burst(a: Fighter, ev: BattleEvent[], startFrame: number) {
    const b = a.burst!;
    a.bc -= b.cost;
    this.result.burstsUsed++;
    ev.push({ t: 'bc', target: a.key, bc: a.bc });
    let attacked = false;
    for (const p of b.procs) {
      const P = p.params;
      if (p.id === 1) {
        const mods: ActionMods = { atkPct: P[0] ?? 0, atkAdd: P[1] ?? 0, critPct: P[2] ?? 0, bcPct: P[3] ?? 0, hcPct: P[4] ?? 0, dmgPct: P[5] ?? 0 };
        this.attack(a, undefined, ev, mods, b.hits, b.element || a.element, b.targetAll, startFrame, b.dropChecks ?? a.dropChecks);
        attacked = true;
      } else if (p.id === 2) {
        if (!attacked) { ev.push({ t: 'attack', actor: a.key, target: a.key, burst: true }); attacked = true; }
        const [lo = 0, hi = lo, recPct = 0, recPct2 = 0] = P;
        for (const f of this.alive(this.party)) {
          const amount = this.randi(Math.min(lo, hi), Math.max(lo, hi)) + Math.floor((this.totalRec(a) * (1 + recPct / 100) * (1 + recPct2 / 100)) / 10);
          f.hp = Math.min(f.maxHp, f.hp + amount);
          ev.push({ t: 'heal', target: f.key, amount });
        }
      } else if (p.id === 3) {
        const [lo = 0, hi = lo, recPct = 0, turns = 1] = P;
        for (const f of this.alive(this.party)) f.hot = { lo: Math.min(lo, hi), hi: Math.max(lo, hi), recPct, turns: Math.max(1, turns) };
      } else if (p.id === 5) {
        if (!attacked) { ev.push({ t: 'attack', actor: a.key, target: a.key, burst: true }); attacked = true; }
        const [elem = 0, atk = 0, def = 0, rec = 0, crit = 0, turns = 1] = P;
        for (const f of this.alive(this.party)) {
          if (elem && f.element !== elem) continue;
          // Buffs last through the next enemy phase: turns counts player turns from the next one.
          f.buffs = { atk: Math.max(f.buffs.atk, atk), def: Math.max(f.buffs.def, def), rec: Math.max(f.buffs.rec, rec), crit: Math.max(f.buffs.crit ?? 0, crit), turns: Math.max(f.buffs.turns, turns + 1) };
          for (const [stat, pct] of [['atk', atk], ['def', def], ['rec', rec], ['crit', crit]] as const) {
            if (pct) ev.push({ t: 'buff', target: f.key, stat, pct, turns });
          }
        }
      } else {
        SKIPPED_PROCS.add(p.id);
      }
    }
    if (!attacked) ev.push({ t: 'attack', actor: a.key, target: a.key, burst: true });
  }

  private newTurn(ev: BattleEvent[]) {
    this.turn++;
    this.phase = 'player';
    this.acted.clear();
    this.hitLog.clear();
    this.turnDamage = 0;
    for (const p of this.party) {
      p.guarding = false;
      if (p.buffs.turns > 0 && --p.buffs.turns === 0) p.buffs = { atk: 0, def: 0, rec: 0, crit: 0, turns: 0 };
      if (p.hot && p.hp > 0) {
        const amount = this.randi(p.hot.lo, p.hot.hi) + Math.floor((this.totalRec(p) * (1 + p.hot.recPct / 100)) / 10);
        p.hp = Math.min(p.maxHp, p.hp + amount);
        ev.push({ t: 'heal', target: p.key, amount });
        if (--p.hot.turns <= 0) p.hot = undefined;
      }
    }
    for (const e of this.enemies) e.guarding = false;
    ev.push({ t: 'turn', turn: this.turn });
  }

  private nextWaveIfCleared(ev: BattleEvent[]): boolean {
    if (this.alive(this.enemies).length) return false;
    this.wave++;
    if (this.wave >= this.waves.length) { this.finish(true, ev); return true; }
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
