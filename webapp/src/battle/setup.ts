// Build engine fighters from the player's units (GetUserInfo), the tables and MissionStart's waves.
// Rules referenced as §n are in work/re/BATTLE_SPEC.md.
import { loadTable } from '../data/tables.ts';
import type { UserUnit } from '../game/session.ts';
import { applyLeaderSkill, parseHits, parseLeaderSkill, type BurstDef, type Fighter } from './engine.ts';
import type { MissionStartData, MonsterRow } from './protocol.ts';

interface UnitMst { id: number; unit_name: string; element: number; damage_frame: string; drop_check_count: number; skill_id: number; leader_skill_id?: number }
interface SkillMst { id: number; skill_name: string; process_id: string; target_area: string; damage_frame: string; element: number; drop_check_cnt?: number }
interface SkillLevelMst { skill_id: number; level_info: string }
interface LeaderSkillMst { leader_skill_id: number; process_id: string; process_param: string }

/** level_info "lv:cost:p1,p2,..@q1,..|lv:...": cost in gauge points, 100 per BC (§3). */
export function levelEntry(levelInfo: string, lv: number) {
  const rows = levelInfo.split('|').map((r) => r.split(':'));
  const row = rows.find((r) => Number(r[0]) === lv) ?? rows[0] ?? [];
  return { cost: Math.max(1, Math.round(Number(row[1] ?? 2000) / 100)), params: (row[2] ?? '').split('@').map((g) => g.split(',').map(Number)) };
}

/**
 * Party in deck order. The first unit is the leader; its leader skill (§6) is applied here,
 * so callers that construct `new Battle(party, waves)` get it without extra arguments.
 */
export async function buildParty(units: UserUnit[]): Promise<Fighter[]> {
  const [umst, smst, slv, lsmst] = await Promise.all([
    loadTable<UnitMst>('F_UNIT_MST', 'UnitMst'),
    loadTable<SkillMst>('F_SKILL_MST', 'SkillMst'),
    loadTable<SkillLevelMst>('F_SKILL_LEVEL_MST', 'SkillLevelMst'),
    loadTable<LeaderSkillMst>('F_LEADER_SKILL_MST', 'LeaderSkillMst').catch(() => [] as LeaderSkillMst[]),
  ]);
  const U = new Map(umst.map((u) => [u.id, u]));
  const S = new Map(smst.map((s) => [s.id, s]));
  const L = new Map(slv.map((l) => [l.skill_id, l]));
  const party = units.slice(0, 6).map((u, i) => {
    const m = U.get(u.unit_id);
    const hp = u.base_hp + u.add_hp + u.ext_hp;
    const skillId = Number(u.bb_id || m?.skill_id || 0);
    const s = S.get(skillId);
    let burst: BurstDef | undefined;
    if (s) {
      const lvl = levelEntry(L.get(skillId)?.level_info ?? '', u.bb_lvl || 1);
      const ids = String(s.process_id).split('@').map(Number);
      burst = {
        id: s.id, name: s.skill_name, cost: lvl.cost,
        procs: ids.map((id, k) => ({ id, params: lvl.params[k] ?? [] })),
        hits: parseHits(s.damage_frame), targetAll: String(s.target_area) === '2', element: s.element || (m?.element ?? 0),
        dropChecks: s.drop_check_cnt || undefined,
      };
    }
    return {
      key: `p${i}`, side: 'player', unitId: u.unit_id, name: m?.unit_name ?? `Unit ${u.unit_id}`, element: m?.element ?? 0,
      maxHp: hp, hp, atk: u.base_atk + u.add_atk + u.ext_atk, def: u.base_def + u.add_def + u.ext_def, rec: u.base_rec + u.add_rec + u.ext_rec,
      hits: parseHits(m?.damage_frame), dropChecks: m?.drop_check_count ?? 1, bc: 0, burst,
      buffs: { atk: 0, def: 0, rec: 0, crit: 0, turns: 0 },
    } satisfies Fighter;
  });
  const leaderUnit = units[0] ? U.get(units[0].unit_id) : undefined;
  const lsId = Number(units[0]?.leader_skill_id || leaderUnit?.leader_skill_id || 0);
  const lsRow = lsmst.find((l) => l.leader_skill_id === lsId);
  const ls = lsRow ? parseLeaderSkill(lsRow.process_id, lsRow.process_param) : undefined;
  if (ls) applyLeaderSkill(party, ls);
  return party;
}

/** MissionStart monsters carry more fields than MonsterRow types (§4, §7). */
type Monster = MonsterRow & { zel_drop_count?: number; karma_drop_count?: number; min_act_count?: number; max_act_count?: number };

export function buildWaves(start: MissionStartData): Fighter[][] {
  const M = new Map((start.monsters as Monster[]).map((m) => [m.monster_id, m]));
  return [...start.groups].sort((a, b) => a.battle_order - b.battle_order).map((g, w) =>
    start.monsterGroups.filter((mg) => mg.battle_monster_group_id === g.battle_monster_group_id)
      .sort((a, b) => a.group_order - b.group_order)
      .map((mg, i) => {
        const m = M.get(mg.monster_id)!;
        const [x = 200, y = 300] = String(mg.position).split(':').map(Number);
        return {
          key: `w${w}e${i}`, side: 'enemy', unitId: m.unit_id, name: m.base_name, element: m.element,
          maxHp: m.hp, hp: m.hp, atk: m.atk, def: m.def, rec: 0, hits: parseHits(m.damage_frame),
          dropChecks: m.drop_check_count, bc: 0, buffs: { atk: 0, def: 0, rec: 0, crit: 0, turns: 0 },
          zel: m.max_zel_drop, karma: m.max_karma_drop,
          zelDrops: m.zel_drop_count ?? 1, karmaDrops: m.karma_drop_count ?? 1,
          minAct: m.min_act_count ?? 1, maxAct: m.max_act_count ?? 1,
          pos: { x, y },
        } satisfies Fighter;
      }));
}
