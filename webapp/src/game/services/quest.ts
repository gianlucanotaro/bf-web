import type { Api, HunterScore, LoginInfoReq, MissionEndResp, MissionRewardInfo, ReinforcementInfo } from '../../api/generated.ts';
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

/** A Frontier Gate floor: the run it belongs to (start) and what the floor reports (end). */
export interface FrontierRun { gateId: number; supportId: number; frogateNum: number }
export interface FrontierReport { progress: number; score: number; note: string; /** Frontier Hunter: the client-computed run score and note (frontier/score.ts). */ hunter?: { score: bigint; note: string } }

export interface Ep3TrialQuest {
  summonerDeckNumber: number;
}

export interface Ep3TrialReport {
  summonerOneAttackDamage?: string;
  /** Only scored challenge modes provide a score group. */
  challengeResult?: HunterScore;
}

export interface QuestAttempt {
  readonly waves: MissionWaves;
  /** The MissionEnd reply once finish() has resolved (a Frontier Gate floor reads its floors, result and rewards from it). */
  readonly end?: MissionEndResp;
  /** Frontier Hunter: the best score so far on this quest (MissionStart reply). */
  readonly previousBest?: string;
  finish(result: BattleResult, frontier?: FrontierReport, ep3?: Ep3TrialReport): Promise<MissionRewardInfo>;
  abandon(): Promise<void>;
}

export function createQuestService(getApi: () => Api, getIdentity: () => LoginInfoReq, store: Pick<Store, 'get'>) {
  return {
    async start(missionId: number, helper?: Pick<ReinforcementInfo, 'user_id' | 'friend_point'>, frontier?: FrontierRun, hunterEvent?: number, ep3Trial?: Ep3TrialQuest): Promise<QuestAttempt> {
      const api = getApi();
      const loginInfo = [getIdentity()] as const;
      const { deckNumber, deck } = activeParty(store);
      const start = await api.missionStart({
        loginInfo,
        start_info: [{
          mission_id: missionId,
          deck_num: ep3Trial?.summonerDeckNumber ?? deckNumber,
          ...missionReinforcement(helper),
          ...(ep3Trial ? { ep3_flg: 1 } : {}),
        }],
        ...(hunterEvent ? { hunter_items: [{ set_id: 1 }], hunter_event: [{ frohun_id: hunterEvent }] } : {}),
        ...(frontier ? { frontier_run: [{ frogate_id: frontier.gateId, support_id: String(frontier.supportId), frogate_num: frontier.frogateNum }] } : {}),
      });
      const [mission] = start.mission_num;
      let submission: Promise<MissionRewardInfo> | undefined;
      let abandonment: Promise<void> | undefined;
      let lastEnd: MissionEndResp | undefined;
      return {
        get end() { return lastEnd; },
        previousBest: start.hunter_best?.best,
        waves: { groups: start.battle_groups, monsterGroups: start.battle_monster_groups, monsters: start.monsters, skills: start.battle_skills as never },
        async finish(result, report, ep3) {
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
              ...(ep3Trial && ep3?.summonerOneAttackDamage !== undefined
                ? { summoner_one_attack_damage: ep3.summonerOneAttackDamage } : {}),
            }],
            party_deck_info: ep3Trial ? [] : deck,
            ...(ep3Trial && ep3?.challengeResult ? { hunter_score: [ep3.challengeResult] } : {}),
            ...(hunterEvent && report?.hunter ? {
              hunter_event: [{ frohun_id: hunterEvent }],
              hunter_score: [{ score: String(report.hunter.score), progress: report.progress, set_id: 1, note: report.hunter.note }],
            } : {}),
            ...(frontier && report ? {
              frontier_gate: [{ frogate_id: frontier.gateId }],
              frontier_battle: [{ high_score: '0', note: report.note, progress: report.progress, od_info: '', now_score: String(report.score) }],
            } : {}),
          }).then(end => { lastEnd = end; return end.reward_info[0]; });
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
