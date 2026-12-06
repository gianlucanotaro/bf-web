import type { Api, LoginInfoReq, MissionRewardInfo, ReinforcementInfo } from '../../api/generated.ts';
import type { BattleResult } from '../../battle/engine.ts';
import type { MissionWaves } from '../../battle/protocol.ts';
import { loadTable } from '../../data/tables.ts';
import { activeParty } from '../party.ts';
import { missionReinforcement } from './friends.ts';
import type { Store } from '../store.ts';

interface MissionMst {
  id: number;
  name_key: string;
  dungeon_id: number;
  disp_order: number;
  energy_use: number;
  battle_count: number;
  description?: string;
}

export function loadMissions(): Promise<MissionMst[]> {
  return loadTable<MissionMst>('F_MISSION_MST', 'MissionMst');
}

export interface QuestAttempt {
  readonly waves: MissionWaves;
  finish(result: BattleResult): Promise<MissionRewardInfo>;
  abandon(): Promise<void>;
}

export function createQuestService(getApi: () => Api, getIdentity: () => LoginInfoReq, store: Pick<Store, 'get'>) {
  return {
    async start(missionId: number, helper?: Pick<ReinforcementInfo, 'user_id' | 'friend_point'>): Promise<QuestAttempt> {
      const api = getApi();
      const loginInfo = [getIdentity()] as const;
      const { deckNumber, deck } = activeParty(store);
      const start = await api.missionStart({
        loginInfo,
        start_info: [{ mission_id: missionId, deck_num: deckNumber, ...missionReinforcement(helper) }],
      });
      const [mission] = start.mission_num;
      let submission: Promise<MissionRewardInfo> | undefined;
      let abandonment: Promise<void> | undefined;
      return {
        waves: { groups: start.battle_groups, monsterGroups: start.battle_monster_groups, monsters: start.monsters, skills: start.battle_skills as never },
        async finish(result) {
          if (abandonment) throw new Error('This quest was abandoned');
          submission ??= api.missionEnd({
            loginInfo,
            mission_num: [{
              serial_id: mission.serial_id, drop_info: mission.drop_info, mission_status: result.win ? 2 : 1,
            }],
            battle_result: [{
              use_item_log: Object.entries(result.itemsUsed).map(([id, n]) => `${id}:${n}`).join(','), zel: result.zel, karma: result.karma, clear_turns: String(result.turns),
              item_rewards: '', unit_rewards: '', battle_crystal_num: result.bcCollected,
              heart_crystal_num: result.hcCollected, max_turn_damage: result.maxTurnDamage,
              max_turn_spark_cnt: 0, spark_cnt: 0, skill_use_cnt: result.burstsUsed,
              mimic_cnt: 0, one_attack_damage: result.oneAttackDamage,
            }],
            party_deck_info: deck,
          }).then(end => end.reward_info[0]);
          return submission;
        },
        async abandon() {
          if (submission) throw new Error('This quest was already submitted');
          // MissionStart can spend energy without returning team state.
          abandonment ??= api.getUserInfo({ loginInfo }).then(() => {});
          return abandonment;
        },
      };
    },
  };
}

export let quests: ReturnType<typeof createQuestService>;

export function initQuestService(...args: Parameters<typeof createQuestService>): void {
  quests = createQuestService(...args);
}
