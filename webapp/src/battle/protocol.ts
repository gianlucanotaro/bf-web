// MissionStart / MissionEnd with the game server (schemas: net/handlers.kdl, net/mission.kdl).
// The server checks that MissionEnd's serial matches a battle it started; mission_status 2 = win.
import type { BfClient } from '../net/client.ts';
import { decode, encode, schema, type Row } from '../data/schema.ts';
import type { BattleResult } from './engine.ts';

const key = (s: string, f: string) => schema(s).fields[f]![0];

export interface MonsterRow {
  monster_id: number; base_name: string; hp: number; atk: number; def: number; element: number;
  unit_id: number; damage_frame: string; drop_check_count: number; max_zel_drop: number; max_karma_drop: number;
  ai_id: number;
}
export interface MissionStartData {
  serial: number; dropInfo: string;
  groups: { battle_group_id: number; battle_monster_group_id: number; battle_order: number; boss_flag: string }[];
  monsterGroups: { battle_monster_group_id: number; monster_id: number; group_order: number; position: string }[];
  monsters: MonsterRow[];
  raw: Row;
}

export interface Ident { gumiId: string; userId: string }

const loginInfo = (id: Ident) => [encode({ gumi_live_userid: id.gumiId, user_id: id.userId }, 'LoginInfoReq')];

export async function missionStart(c: BfClient, id: Ident, missionId: number, deckNum = 0): Promise<MissionStartData> {
  const body: Row = { IKqx1Cn9: loginInfo(id) };
  body[key('MissionStartReq', 'start_info')] = [encode({ mission_id: missionId, deck_num: deckNum, reinforce_user_id: '', friend_point: 0, reinforce_info: '' }, 'MissionStartInfo')];
  const r = decode<Row & {
    mission_num: { serial_id: number; drop_info: string }[];
    battle_groups: MissionStartData['groups']; battle_monster_groups: MissionStartData['monsterGroups']; monsters: MonsterRow[];
  }>((await c.call('MissionStartRequest', body)) as Row, 'MissionStartResp');
  const num = r.mission_num?.[0];
  if (!num) throw new Error('MissionStart: no battle serial in reply');
  return { serial: num.serial_id, dropInfo: num.drop_info, groups: r.battle_groups ?? [], monsterGroups: r.battle_monster_groups ?? [], monsters: r.monsters ?? [], raw: r };
}

export interface DeckRow { user_unit_id: number; deck_type: number; deck_num: number; member_type: number; disp_order: number }

export async function missionEnd(c: BfClient, id: Ident, start: MissionStartData, res: BattleResult, deck: DeckRow[]) {
  const body: Row = { IKqx1Cn9: loginInfo(id) };
  body[key('MissionEndReq', 'mission_num')] = [encode({ serial_id: start.serial, drop_info: start.dropInfo, mission_status: res.win ? 2 : 1 }, 'MissionNumInfo')];
  body[key('MissionEndReq', 'battle_result')] = [encode({
    use_item_log: '', zel: res.zel, karma: res.karma, clear_turns: String(res.turns), item_rewards: '', unit_rewards: '',
    battle_crystal_num: res.bcCollected, heart_crystal_num: res.hcCollected, max_turn_damage: res.maxTurnDamage,
    max_turn_spark_cnt: 0, spark_cnt: 0, skill_use_cnt: res.burstsUsed, mimic_cnt: 0, one_attack_damage: res.oneAttackDamage,
  }, 'MissionBattleResultInfo')];
  body[key('MissionEndReq', 'party_deck_info')] = deck.map((d) => encode({ ...d }, 'UserPartyDeckInfo'));
  return decode<Row & { reward_info?: Row[] }>((await c.call('MissionEndRequest', body)) as Row, 'MissionEndResp');
}
