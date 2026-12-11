// The subset of typed mission data consumed by battle setup.
import type { BattleGroupMst, BattleMonsterGroupMst, MonsterMst } from '../api/generated.ts';

type MonsterRow = Pick<MonsterMst,
  'monster_id' | 'base_name' | 'hp' | 'atk' | 'def' | 'element' | 'unit_id' |
  'damage_frame' | 'drop_check_count' | 'max_zel_drop' | 'max_karma_drop'
> & Partial<Pick<MonsterMst,
  'zel_drop_count' | 'karma_drop_count' | 'min_act_count' | 'max_act_count' | 'ai_id' | 'act_rate' |
  'monster_skill_id' | 'anm_cgg' | 'img_a' | 'damage_resist'
>>;

export interface MissionWaves {
  groups: readonly Pick<BattleGroupMst, 'battle_monster_group_id' | 'battle_order'>[];
  monsterGroups: readonly Pick<BattleMonsterGroupMst, 'battle_monster_group_id' | 'monster_id' | 'group_order' | 'position'>[];
  monsters: readonly MonsterRow[];
  /** MissionStartResp.battle_skills: skill rows of monster-only skills (absent from the player skill table). */
  skills?: readonly Record<string, unknown>[];
}
