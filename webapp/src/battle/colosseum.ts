import type { ColosseumBattlePartyInfo, ColosseumBattleStartResp } from '../api/generated.ts';
import { loadTable } from '../data/tables.ts';
import type { ColosseumFightReport, ColosseumMatchReport } from '../game/services/colosseum.ts';
import { applyArenaAi, ArenaBattle, buildSnapshotParty, type ArenaBattleOptions, type ArenaSideCounters } from './arena.ts';
import { BattleSetupError, type Fighter, type LeaderPassive } from './engine.ts';
import { decodePassive } from './passives.ts';
import type { UnitMst } from './setup.ts';

export type ColosseumBattleOptions = Omit<ArenaBattleOptions, 'firstSide' | 'judgeTimeout'>;

export interface ColosseumFormation {
  id: number;
  element: number;
  effect_info: string;
}

interface ColosseumSupport {
  id: number;
  support_type: number;
  process_id: string;
  process_param: string;
}

export interface ColosseumFight {
  battle: ArenaBattle;
  /** The losing formation's bonus and opening BB charge are suppressed. */
  formationAdvantage: Fighter['side'] | 'tie';
}

export interface ColosseumMatch {
  battleId: string;
  attack: ColosseumFight;
  defence: ColosseumFight;
}

export function colosseumFormationAdvantage(player: number, enemy: number): ColosseumFight['formationAdvantage'] {
  if (player < 1 || player > 3 || enemy < 1 || enemy > 3 || player === enemy) return 'tie';
  return player === enemy % 3 + 1 ? 'player' : 'enemy';
}

export function judgeColosseumTimeout(
  party: readonly Fighter[], rivals: readonly Fighter[], counters: Readonly<Record<Fighter['side'], Pick<ArenaSideCounters, 'totalDamage'>>>,
): boolean {
  const survivors = (fighters: readonly Fighter[]) => fighters.filter(f => f.hp > 0).length;
  const hpScore = (fighters: readonly Fighter[]) => fighters.reduce((sum, f) =>
    sum + Math.trunc(f.hp > 0 ? 100 * f.hp / f.maxHp : 0), 0);
  // Remaining HP percentage is two votes. Equality on each measure favours the player.
  const votes = Number(survivors(party) >= survivors(rivals))
    + 2 * Number(hpScore(party) >= hpScore(rivals))
    + Number(counters.player.totalDamage >= counters.enemy.totalDamage);
  return votes > 2;
}

function formationPassives(formation: ColosseumFormation | undefined, slot: number): LeaderPassive[] {
  const packed = formation?.effect_info.split('#')[slot];
  if (!packed) return [];
  const [id, params] = packed.split(':');
  return decodeEffect(Number(id), params ?? '');
}

function decodeEffect(id: number, params: string): LeaderPassive[] {
  const values = params.split(',').map(Number);
  const passive = decodePassive(id, values);
  if (passive) return [passive];

  const base = { elements: [], atk: 0, def: 0, rec: 0, crit: 0, hp: 0 };
  if (id === 26) return [{ ...base, effects: [{ key: 'reflectDamage', value: values[0] ?? 0,
    high: values[1] ?? 0, chance: values[2] ?? 0 }] }];
  if (id === 71) return [{ ...base, effects: values.slice(0, 6).map((chance, index) =>
    ({ key: `counterAilment${index + 1}`, value: chance })) }];
  return [];
}

function squad(snapshot: ColosseumBattlePartyInfo, attack: boolean) {
  return attack ? {
    party: snapshot.atk_party, units: snapshot.units, formationId: snapshot.atk_formation_id, supportId: snapshot.atk_support_id,
  } : {
    party: snapshot.def_party, units: snapshot.units, formationId: snapshot.def_formation_id, supportId: snapshot.def_support_id,
  };
}

/** Build the two fresh fights from the same Start or Restart reply. */
export async function buildColosseumMatch(
  reply: Pick<ColosseumBattleStartResp, 'enemy_info' | 'party_info' | 'ais'>,
  options: ColosseumBattleOptions = {},
): Promise<ColosseumMatch> {
  const player = reply.party_info[0];
  const enemy = reply.enemy_info[0];
  if (!player || !enemy?.battle_num) throw new BattleSetupError('Colosseum: missing match snapshots');
  if (enemy.extra_flg || enemy.rule_id) throw new BattleSetupError('Colosseum: unsupported extra battle rule');

  const [units, formations, supports] = await Promise.all([
    loadTable<UnitMst>('F_UNIT_MST', 'UnitMst'),
    loadTable<ColosseumFormation>('F_COLOSSEUM_FORMATION_MST', 'ColosseumFormationMst'),
    loadTable<ColosseumSupport>('F_COLOSSEUM_SUPPORT_MST', 'ColosseumSupportMst'),
  ]);
  const masters = new Map(units.map(row => [row.id, row]));
  const battleId = enemy.battle_num;
  // The protocol ID stays a string. Mix both fight numbers into distinct simulation seeds.
  const seed = options.seed ?? [...battleId].reduce((hash, ch) => (Math.imul(hash, 31) + ch.charCodeAt(0)) | 0, 0);

  const fight = async (attack: boolean): Promise<ColosseumFight> => {
    const own = squad(player, attack);
    const rival = squad(enemy, !attack);
    const ownFormation = formations.find(row => row.id === own.formationId);
    const rivalFormation = formations.find(row => row.id === rival.formationId);
    const formationAdvantage = colosseumFormationAdvantage(ownFormation?.element ?? 0, rivalFormation?.element ?? 0);
    const build = async (snapshot: typeof own, side: Fighter['side'], formation: ColosseumFormation | undefined) => {
      const support = supports.find(row => row.id === snapshot.supportId && row.support_type === 1);
      const params = support?.process_param.split('@') ?? [];
      const supportPassives = support?.process_id.split('@').flatMap((id, index) =>
        decodeEffect(Number(id), params[index] ?? '')) ?? [];
      const enabled = formationAdvantage === 'tie' || formationAdvantage === side;
      return buildSnapshotParty(snapshot, masters, side, {
        slotLimit: 5, passives: slot => [...(enabled ? formationPassives(formation, slot) : []), ...supportPassives],
      });
    };
    const [party, rivals] = await Promise.all([build(own, 'player', ownFormation), build(rival, 'enemy', rivalFormation)]);
    applyArenaAi([...party, ...rivals], masters, reply.ais);
    const battle = new ArenaBattle(Number(battleId), party, rivals, {
      ...options, seed: seed + (attack ? 0 : 1), firstSide: attack ? 'player' : 'enemy', judgeTimeout: judgeColosseumTimeout,
    });
    for (const fighter of [...party, ...rivals]) {
      if (formationAdvantage === 'tie' || formationAdvantage === fighter.side) {
        fighter.bc = Math.floor((fighter.burst?.cost ?? 0) * 50) / 100;
      }
    }
    return { battle, formationAdvantage };
  };

  const [attack, defence] = await Promise.all([fight(true), fight(false)]);
  return { battleId, attack, defence };
}

function hpRemainder(fighters: readonly Fighter[]): string {
  return Array.from({ length: 5 }, (_, slot) => {
    const f = fighters.find((f, index) => (f.slot ?? index) === slot);
    return f ? `${f.hp}:${f.maxHp}` : '0:0';
  }).join(',');
}

/** Convert the two finished simulations to the service report, or give up the entire match. */
export function colosseumMatchReport(match: ColosseumMatch, classId: number, giveUp = false): ColosseumMatchReport {
  const forfeited = giveUp || match.attack.battle.result?.surrendered || match.defence.battle.result?.surrendered;
  const report = ({ battle }: ColosseumFight): ColosseumFightReport => {
    if (forfeited) return { won: false, stats: { hp_party_rest: '0,0,0,0,0', hp_enemy_rest: '0,0,0,0,0' } };
    if (!battle.result) throw new BattleSetupError('Colosseum: both fights must finish before settlement');
    const { won, stats } = battle.result;
    return { won, stats: {
      b_crystal_cnt: stats.b_crystal_cnt, h_crystal_cnt: stats.h_crystal_cnt,
      max_turn_damage: stats.max_turn_damage, max_turn_spark: stats.max_turn_spark, defeat_unit_cnt: stats.defeat_unit_cnt,
      hp_party_rest: hpRemainder(battle.party), hp_enemy_rest: hpRemainder(battle.rivals),
    } };
  };
  return { classId, battleId: match.battleId, attack: report(match.attack), defence: report(match.defence) };
}
