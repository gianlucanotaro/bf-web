/** Frontier Hunter, libgame.so arm64. See work/re/FRONTIER_SCORE.md for counter producers. */
import type { ChallengeMisMst } from '../api/generated.ts';

export type FrontierMission = Pick<ChallengeMisMst, 'score_rate' | 'score_limit' | 'bonus_param' | 'fix_pt'>;
type Wide = bigint | number;
type SumFlag = 'spark' | 'overKill' | 'multiKill' | 'bbKill' | 'weakAtk' | 'totalDmg'
  | 'oneTurn' | 'threeTurn' | 'noItems' | 'battleCrystalBonus' | 'heartCrystalBonus' | 'sgOverkill';

/** Plain, decoded counters for one native result in list order. Absent counters are zero.
 * A cleared wave has winCnt=1. Its ordinary SumFlg values default to the ones set at 0x1807b98.
 * flags can override individual bytes when representing an intermediate result. */
export interface FrontierBattle {
  sparkCnt?: number;
  overKillCnt?: number;
  multiKillCnt?: number;
  bbKillCnt?: number;
  weakAtkCnt?: number;
  totalDmg?: Wide;
  totalRevDmg?: Wide;
  oneTurnWin?: boolean;
  threeTurnWin?: boolean;
  heartCrystalCnt?: number;
  battleCrystalCnt?: number;
  scoreCrystalCnt?: number;
  winCnt?: number;
  itemUseCnt?: number;
  deadCnt?: number;
  turnCnt?: number;
  totalEnemyHp?: number;
  sgIsBoss?: boolean;
  sgSparkDmg?: Wide;
  sgWeakAtkDmg?: Wide;
  flags?: Readonly<Partial<Record<SumFlag, boolean>>>;
}

/** Gate shares the result class. Its settings and mission-specific tiers come from separate masters. */
export interface FrontierGateScoring {
  mode: 'gate' | 'gatePlus';
  nowScore: number;
  lastBonusAddScore: number;
  bonusParam: string;
  sgOverkillDivisor?: number;
  sgBossRate?: number;
}

export interface FrontierRun {
  battles: readonly FrontierBattle[];
  ended: boolean;
  allClear: boolean;
  clearBattleOrder: number;
  /** BattleUseItemLogList order, one entry per native log object. */
  items?: readonly { id: string | number; quantity: number }[];
  gate?: FrontierGateScoring;
  /** MissionInfo::isCheat() && FUNC_ISCHEAT_ENABLE, tested at 0x1036ebc. */
  scoreInvalidated?: boolean;
}

const f32 = Math.fround;
const i64 = (value: bigint) => BigInt.asIntN(64, value);
const decimal = (text: string | undefined) => Number.parseInt(text ?? '', 10) || 0;
const i32 = (value = 0) => value | 0;
const wide = (value: Wide = 0) => {
  if (typeof value === 'number' && !Number.isSafeInteger(value)) {
    throw new RangeError('Pass a bigint for a damage counter outside the safe integer range');
  }
  return i64(BigInt(value));
};

// Native FCVTZS saturates out-of-range results and converts NaN to zero.
function trunc32(value: number): number {
  return Math.trunc(Math.max(-2147483648, Math.min(2147483647, value))) || 0;
}
function trunc64(value: number): bigint {
  if (value >= 2 ** 63) return (1n << 63n) - 1n;
  if (value <= -(2 ** 63)) return -(1n << 63n);
  return BigInt(Math.trunc(value) || 0);
}

// SCVTF S,X rounds i64 directly to binary32. A detour through binary64
// can erase the bit which decides the direction at a binary32 midpoint.
function floatDamage(value: bigint): number {
  const magnitude = value < 0n ? -value : value;
  if (magnitude <= 2n ** 53n) return f32(Number(value));
  const shift = BigInt(magnitude.toString(2).length - 24);
  const unit = 1n << shift;
  let leading = magnitude >> shift;
  const remainder = magnitude % unit;
  if (2n * remainder > unit || (2n * remainder === unit && (leading & 1n) === 1n)) leading++;
  return Number((value < 0n ? -leading : leading) << shift);
}

function product(count: number | undefined, rate: number): number {
  return f32(f32(i32(count)) * rate);
}

// ChallengeBattleResult::checkLimit @0x1032844. getTotalScore converts the selected int through S again.
function limited(score: number, limit: number): number {
  return trunc32(f32(limit >= 0 && score > limit ? limit : score));
}

interface Tier { kind: number; minimum: number; award: number }

// ChallengeBonusMstList::parse @0x1310f50, getBonusScore @0x1310d74.
function tiers(param: string): Tier[] {
  const result: Tier[] = [];
  for (const group of param.split(':')) {
    const values = group.split(',');
    for (let i = 1; i + 1 < values.length; i += 2) {
      result.push({ kind: decimal(values[0]), minimum: decimal(values[i]), award: decimal(values[i + 1]) });
    }
  }
  return result;
}

function bestTier(table: readonly Tier[], kind: number, count: number): number {
  let best = 0;
  for (const tier of table) {
    if (tier.kind === kind && tier.minimum <= count) best = Math.max(best, tier.award);
  }
  return best;
}

/** GameUtils::setNormalChallengeMissionSetting @0x119ec70. Index 17 belongs to server settlement. */
export function decodeFrontierRates(mission: FrontierMission) {
  const fields = mission.score_rate.split(',');
  if (fields.length < 17) throw new RangeError('Challenge score_rate needs fields 0 through 16');
  const rate = (index: number) => f32(Number(fields[index]));
  const pair = (index: number) => {
    const [minimum, points] = fields[index]!.split(':');
    return { minimum: decimal(minimum), points: decimal(points) };
  };
  const limits = mission.score_limit?.split(',');
  return {
    spark: rate(0), overKill: rate(1), multiKill: rate(2), bbKill: rate(3), weakAtk: rate(4),
    damageDivisor: rate(5), oneTurn: trunc32(rate(6)), threeTurn: trunc32(rate(7)),
    battleCrystal: rate(8), heartCrystal: rate(9), win: rate(10),
    noItems: decimal(fields[11]), noDeaths: decimal(fields[12]),
    battleCrystalBonus: pair(13), heartCrystalBonus: pair(14),
    battleCrystalDropPercent: rate(15), heartCrystalDropPercent: rate(16),
    sparkLimit: limits?.[0] ? decimal(limits[0]) : -1, weakLimit: limits?.[1] ? decimal(limits[1]) : -1,
  };
}
type Rates = ReturnType<typeof decodeFrontierRates>;

// @0x103279c uses double, splitting the actual damage once at the enemy HP boundary.
// @0x10368ec repeats this calculation on the run totals for the note.
function sgDamage(damage: bigint, hp: bigint, divisor: number, overkillDivisor: number): number {
  const difference = i64(damage - hp);
  const excess = Number(difference > 0n ? difference : 0n);
  const normal = divisor > 0 ? (Number(damage) - excess) / divisor : 0;
  return normal + (overkillDivisor > 0 ? excess / overkillDivisor : 0);
}

/** ChallengeBattleResult::getTotalScore @0x1032130. The three separate getters
 * returned alongside score are useful for result details. Only win enters the list total. */
export function scoreFrontierBattle(rates: Rates, battle: FrontierBattle, gate?: FrontierGateScoring) {
  const cleared = i32(battle.winCnt) !== 0;
  const enabled = (flag: SumFlag, defaultValue = cleared) => battle.flags?.[flag] ?? defaultValue;
  const damage = wide(battle.totalDmg);
  const sg = gate?.mode === 'gatePlus';
  const scaled = (count: number | undefined, rate: number) => trunc32(product(count, rate));
  const subtotal =
    (enabled('spark') ? limited(scaled(battle.sparkCnt, rates.spark), rates.sparkLimit) : 0)
    + (enabled('overKill') ? scaled(battle.overKillCnt, rates.overKill) : 0)
    + (enabled('multiKill') ? scaled(battle.multiKillCnt, rates.multiKill) : 0)
    + (enabled('bbKill') ? scaled(battle.bbKillCnt, rates.bbKill) : 0)
    + (enabled('weakAtk') ? limited(scaled(battle.weakAtkCnt, rates.weakAtk), rates.weakLimit) : 0)
    + (enabled('oneTurn') && battle.oneTurnWin ? rates.oneTurn : 0)
    + (enabled('threeTurn') && !battle.oneTurnWin && battle.threeTurnWin ? rates.threeTurn : 0)
    + (enabled('noItems') && !i32(battle.itemUseCnt) ? rates.noItems : 0)
    + scaled(battle.heartCrystalCnt, rates.heartCrystal)
    + scaled(battle.battleCrystalCnt, rates.battleCrystal)
    + trunc32(f32(i32(battle.scoreCrystalCnt)));
  const normalDamage = enabled('totalDmg', cleared && !sg) ? trunc64(f32(floatDamage(damage) / rates.damageDivisor)) : 0n;
  const sgPoints = enabled('sgOverkill', cleared && sg)
    ? sgDamage(damage, BigInt(i32(battle.totalEnemyHp)), rates.damageDivisor, f32(gate?.sgOverkillDivisor ?? 0)) : 0;
  const win = product(battle.winCnt, rates.win);
  return {
    score: trunc64(Number(i64(BigInt(subtotal) + normalDamage)) + sgPoints),
    win: trunc32(battle.sgIsBoss ? f32(win * f32(gate?.sgBossRate ?? 1)) : win),
    battleCrystalBonus: enabled('battleCrystalBonus', false) && i32(battle.battleCrystalCnt) >= rates.battleCrystalBonus.minimum
      ? rates.battleCrystalBonus.points : 0,
    heartCrystalBonus: enabled('heartCrystalBonus', false) && i32(battle.heartCrystalCnt) >= rates.heartCrystalBonus.minimum
      ? rates.heartCrystalBonus.points : 0,
  };
}

/** ChallengeBattleResultList::getTotalScore @0x1036cf0 and getNote @0x1034ec4.
 * score is a signed 64-bit Esteem total. Use score.toString() for MissionEnd. */
export function scoreFrontierRun(mission: FrontierMission, run: FrontierRun) {
  const rates = decodeFrontierRates(mission);
  const { battles, gate } = run;
  const battleScores = battles.map(b => scoreFrontierBattle(rates, b, gate));
  const sum32 = (counter: (battle: FrontierBattle) => number | undefined) =>
    battles.reduce((total, b) => i32(total + i32(counter(b))), 0);
  const sum64 = (counter: (battle: FrontierBattle) => Wide | undefined) =>
    battles.reduce((total, b) => i64(total + wide(counter(b))), 0n);
  const spark = sum32(b => b.sparkCnt), overkill = sum32(b => b.overKillCnt);
  const multikill = sum32(b => b.multiKillCnt), weak = sum32(b => b.weakAtkCnt), dead = sum32(b => b.deadCnt);
  const damage = sum64(b => b.totalDmg), hp = sum64(b => i32(b.totalEnemyHp));
  const sparkDamage = sum64(b => b.sgSparkDmg), weakDamage = sum64(b => b.sgWeakAtkDmg);
  const table = tiers(gate?.bonusParam ?? mission.bonus_param);
  const bonuses = {
    win: battleScores.reduce((total, b) => i32(total + b.win), 0),
    noDeaths: run.allClear && dead === 0 ? rates.noDeaths : 0,
    spark: bestTier(table, 1, spark), overkill: bestTier(table, 2, overkill),
    multikill: bestTier(table, 3, multikill), weak: bestTier(table, 4, weak),
    sgSpark: gate?.mode === 'gatePlus' ? bestTier(table, 1001, Number(BigInt.asIntN(32, sparkDamage))) : 0,
    sgWeak: gate?.mode === 'gatePlus' ? bestTier(table, 1002, Number(BigInt.asIntN(32, weakDamage))) : 0,
  };
  let score = battleScores.reduce((total, b) => total + b.score, 0n);
  if (run.ended) for (const points of Object.values(bonuses)) score += BigInt(points);
  if (gate) score += BigInt(i32(gate.nowScore)) - BigInt(run.ended ? 0 : i32(gate.lastBonusAddScore));
  const sgOverkillScore = trunc64(sgDamage(damage, hp, rates.damageDivisor, f32(gate?.sgOverkillDivisor ?? 0)));
  const note = [
    'battle:' + i32(run.clearBattleOrder), 'spark:' + spark, 'overkill:' + overkill, 'multikill:' + multikill,
    'bbkill:' + sum32(b => b.bbKillCnt), 'weakatk:' + weak, 'totaldmg:' + damage,
    'oneturn:' + sum32(b => Number(!!b.oneTurnWin)), 'threeturn:' + sum32(b => Number(!!b.threeTurnWin)),
    'hcry:' + sum32(b => b.heartCrystalCnt), 'bcry:' + sum32(b => b.battleCrystalCnt),
    'scry:' + sum32(b => b.scoreCrystalCnt), 'itemcnt:' + sum32(b => b.itemUseCnt),
    'dead:' + dead, 'turn:' + sum32(b => b.turnCnt), 'sgoverkillScore:' + sgOverkillScore,
    'sgtotalenemyhp:' + hp, 'sgisboss:' + battles.map(b => b.sgIsBoss ? '1' : '0').join('@'),
    'sgtotalsparkdmg:' + sparkDamage, 'sgtotalweakatkdmg:' + weakDamage,
    'useitem:' + (run.items ?? []).map(item => item.id + '-' + i32(item.quantity)).join('&'),
    'totalrevdmg:' + Number(BigInt.asIntN(32, sum64(b => b.totalRevDmg))),
  ].join(',');
  return { score: run.scoreInvalidated ? 0n : i64(score), note, lastBattleCleared: Math.max(i32(run.clearBattleOrder), 0), battleScores, bonuses };
}
