// Turn-based battle simulation (UI-agnostic, deterministic with a seed).
//
// Model, simplified from Brave Frontier's rules as documented by the community
// (BF wiki damage page; BluuArc/bfmt-utilities proc ids, MIT) and the data the
// server/tables provide:
//  - Normal attack: damage = max(1, ATK − DEF/3) × element × crit × variance,
//    split over the unit's damage_frame hits ("frame:percent:..").
//  - Element wheel: fire>earth>thunder>water>fire, light<->dark: ×1.5 when weak.
//  - Crits: 10% chance, ×1.5.  Variance: ×0.9–1.1.
//  - Brave Crystals: each hit drops `drop_check_count` BC into the attacker's gauge;
//    a Brave Burst costs skill-level cost/100 BC.  Heart Crystals heal 5% max HP
//    (party-wide, collected on kills).
//  - Brave Burst procs supported: 1 (attack), 2 (heal), 3 (heal over time, as an
//    instant heal), 5 (ATK/DEF/REC boost for the burst's duration). Others: logged
//    and ignored (see SKIPPED_PROCS).
//  - Enemies: AI "attack random" (the default AI); each enemy acts once per turn.
// Gaps vs the original: guard, sparks, status ailments, leader skills, item use.

export type Element = 1 | 2 | 3 | 4 | 5 | 6;
// Attacker beats target when BEATS[attacker] === target.
const BEATS: Record<number, number> = { 1: 3, 3: 4, 4: 2, 2: 1, 5: 6, 6: 5 };

export function elementMult(attacker: number, target: number): number {
  return BEATS[attacker] === target ? 1.5 : 1;
}

export interface Hit { frame: number; pct: number }
export function parseHits(damageFrame: string | undefined): Hit[] {
  const hits = (damageFrame ?? '').split(',').map((h) => h.split(':')).filter((p) => p.length >= 2)
    .map(([f, p]) => ({ frame: Number(f), pct: Number(p) })).filter((h) => h.pct > 0);
  return hits.length ? hits : [{ frame: 0, pct: 100 }];
}

export interface BurstDef {
  id: number; name: string; cost: number; // BC
  procs: { id: number; params: number[] }[];
  hits: Hit[]; targetAll: boolean; element: number;
}

export interface Fighter {
  key: string; side: 'player' | 'enemy'; unitId: number; name: string; element: number;
  maxHp: number; hp: number; atk: number; def: number; rec: number;
  hits: Hit[]; dropChecks: number;
  bc: number; burst?: BurstDef;
  buffs: { atk: number; def: number; rec: number; turns: number };
  zel?: number; karma?: number; // enemy drop pool
  pos?: { x: number; y: number };
}

export type BattleEvent =
  | { t: 'wave'; wave: number; enemies: Fighter[] }
  | { t: 'attack'; actor: string; target: string; burst?: boolean }
  | { t: 'hit'; actor: string; target: string; dmg: number; crit: boolean; weak: boolean; hitIndex: number }
  | { t: 'heal'; target: string; amount: number }
  | { t: 'buff'; target: string; stat: 'atk' | 'def' | 'rec'; pct: number; turns: number }
  | { t: 'bc'; target: string; bc: number }
  | { t: 'death'; target: string }
  | { t: 'drops'; zel: number; karma: number; bc: number; hc: number }
  | { t: 'end'; win: boolean };

export interface BattleResult {
  win: boolean; turns: number; zel: number; karma: number; bcCollected: number; hcCollected: number;
  maxTurnDamage: number; oneAttackDamage: number; burstsUsed: number;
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

export const SKIPPED_PROCS = new Set<number>();

export class Battle {
  readonly party: Fighter[];
  waves: Fighter[][];
  wave = 0;
  turn = 1;
  readonly result: BattleResult = { win: false, turns: 0, zel: 0, karma: 0, bcCollected: 0, hcCollected: 0, maxTurnDamage: 0, oneAttackDamage: 0, burstsUsed: 0 };
  private rand: () => number;
  private turnDamage = 0;

  constructor(party: Fighter[], waves: Fighter[][], seed = Date.now()) {
    this.party = party;
    this.waves = waves;
    this.rand = rng(seed);
  }

  get enemies(): Fighter[] { return this.waves[this.wave] ?? []; }
  alive(list: Fighter[]) { return list.filter((f) => f.hp > 0); }
  get over(): boolean { return this.alive(this.party).length === 0 || this.wave >= this.waves.length; }

  start(): BattleEvent[] {
    return [{ t: 'wave', wave: 0, enemies: this.enemies }];
  }

  canBurst(f: Fighter): boolean { return !!f.burst && f.hp > 0 && f.bc >= f.burst.cost; }

  private damage(a: Fighter, d: Fighter, mult: number, pct: number, ev: BattleEvent[], hitIndex: number) {
    const atk = a.atk * (1 + a.buffs.atk / 100);
    const def = d.def * (1 + d.buffs.def / 100);
    const crit = this.rand() < 0.1;
    const weak = elementMult(a.element, d.element) > 1;
    const base = Math.max(1, atk - def / 3);
    const dmg = Math.max(1, Math.floor(base * mult * (pct / 100) * (weak ? 1.5 : 1) * (crit ? 1.5 : 1) * (0.9 + this.rand() * 0.2)));
    d.hp = Math.max(0, d.hp - dmg);
    this.turnDamage += dmg;
    ev.push({ t: 'hit', actor: a.key, target: d.key, dmg, crit, weak, hitIndex });
    if (a.side === 'player') {
      a.bc += a.dropChecks;
      this.result.bcCollected += a.dropChecks;
      ev.push({ t: 'bc', target: a.key, bc: a.bc });
    }
    return dmg;
  }

  private kill(d: Fighter, ev: BattleEvent[]) {
    ev.push({ t: 'death', target: d.key });
    if (d.side === 'enemy') {
      const zel = Math.floor((d.zel ?? 0) * (0.5 + this.rand() * 0.5));
      const karma = Math.floor((d.karma ?? 0) * (0.5 + this.rand() * 0.5));
      const hc = this.rand() < 0.5 ? 1 : 0;
      this.result.zel += zel;
      this.result.karma += karma;
      this.result.hcCollected += hc;
      if (hc) for (const p of this.alive(this.party)) {
        const amount = Math.floor(p.maxHp * 0.05);
        p.hp = Math.min(p.maxHp, p.hp + amount);
        ev.push({ t: 'heal', target: p.key, amount });
      }
      ev.push({ t: 'drops', zel, karma, bc: 0, hc });
    }
  }

  private normalAttack(a: Fighter, target: Fighter | undefined, ev: BattleEvent[]) {
    const foes = this.alive(a.side === 'player' ? this.enemies : this.party);
    const d = target && target.hp > 0 ? target : foes[Math.floor(this.rand() * foes.length)];
    if (!d) return;
    ev.push({ t: 'attack', actor: a.key, target: d.key });
    let total = 0;
    a.hits.forEach((h, i) => { if (d.hp > 0) total += this.damage(a, d, 1, h.pct, ev, i); });
    this.result.oneAttackDamage = Math.max(this.result.oneAttackDamage, total);
    if (d.hp <= 0) this.kill(d, ev);
  }

  private burst(a: Fighter, ev: BattleEvent[]) {
    const b = a.burst!;
    a.bc -= b.cost;
    this.result.burstsUsed++;
    ev.push({ t: 'bc', target: a.key, bc: a.bc });
    const foes = this.alive(this.enemies);
    ev.push({ t: 'attack', actor: a.key, target: foes[0]?.key ?? '', burst: true });
    for (const p of b.procs) {
      if (p.id === 1) {
        const mod = 1 + (p.params[0] ?? 0) / 100;
        for (const d of b.targetAll ? foes : foes.slice(0, 1)) {
          b.hits.forEach((h, i) => { if (d.hp > 0) this.damage(a, d, mod, h.pct, ev, i); });
          if (d.hp <= 0) this.kill(d, ev);
        }
      } else if (p.id === 2 || p.id === 3) {
        const [lo = 0, hi = lo] = p.params;
        for (const f of this.alive(this.party)) {
          const amount = Math.floor((lo + this.rand() * (hi - lo)) + a.rec * 0.2);
          f.hp = Math.min(f.maxHp, f.hp + amount);
          ev.push({ t: 'heal', target: f.key, amount });
        }
      } else if (p.id === 5) {
        // proc 5 params: element, atk%, def%, rec%, crit%, turns (bfmt-utilities "regular passive stat buff")
        const [, atk = 0, def = 0, rec = 0, , turns = 2] = p.params;
        for (const f of this.alive(this.party)) {
          f.buffs = { atk: Math.max(f.buffs.atk, atk), def: Math.max(f.buffs.def, def), rec: Math.max(f.buffs.rec, rec), turns };
          if (atk) ev.push({ t: 'buff', target: f.key, stat: 'atk', pct: atk, turns });
          if (def) ev.push({ t: 'buff', target: f.key, stat: 'def', pct: def, turns });
          if (rec) ev.push({ t: 'buff', target: f.key, stat: 'rec', pct: rec, turns });
        }
      } else {
        SKIPPED_PROCS.add(p.id);
      }
    }
  }

  /**
   * Resolve one full turn: the player's chosen actions in order, then every enemy.
   * `orders`: party member key -> 'attack' | 'burst', with an optional target key.
   */
  playTurn(orders: { key: string; action: 'attack' | 'burst'; target?: string }[]): BattleEvent[] {
    const ev: BattleEvent[] = [];
    if (this.over) return ev;
    this.turnDamage = 0;
    for (const o of orders) {
      const a = this.party.find((p) => p.key === o.key);
      if (!a || a.hp <= 0 || !this.alive(this.enemies).length) continue;
      const target = this.enemies.find((e) => e.key === o.target);
      if (o.action === 'burst' && this.canBurst(a)) this.burst(a, ev);
      else this.normalAttack(a, target, ev);
    }
    this.result.maxTurnDamage = Math.max(this.result.maxTurnDamage, this.turnDamage);
    if (this.nextWaveIfCleared(ev)) return ev;
    for (const e of this.alive(this.enemies)) {
      if (!this.alive(this.party).length) break;
      this.normalAttack(e, undefined, ev);
    }
    for (const p of this.party) if (p.buffs.turns > 0 && --p.buffs.turns === 0) p.buffs = { atk: 0, def: 0, rec: 0, turns: 0 };
    if (!this.alive(this.party).length) this.finish(false, ev);
    else this.turn++;
    return ev;
  }

  private nextWaveIfCleared(ev: BattleEvent[]): boolean {
    if (this.alive(this.enemies).length) return false;
    this.wave++;
    if (this.wave >= this.waves.length) { this.finish(true, ev); return true; }
    ev.push({ t: 'wave', wave: this.wave, enemies: this.enemies });
    this.turn++;
    return true;
  }

  private finish(win: boolean, ev: BattleEvent[]) {
    this.result.win = win;
    this.result.turns = this.turn;
    ev.push({ t: 'end', win });
  }

  /** Auto battle: everyone bursts when full, else attacks. */
  autoOrders(): { key: string; action: 'attack' | 'burst' }[] {
    return this.alive(this.party).map((p) => ({ key: p.key, action: this.canBurst(p) ? 'burst' : 'attack' }));
  }
}
