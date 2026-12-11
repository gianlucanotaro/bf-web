// Build engine fighters from the player's units (GetUserInfo), the tables and MissionStart's waves.
// Rules referenced as §n are in work/re/BATTLE_SPEC.md.
import { loadTable } from '../data/tables.ts';
import type { UserUnitInfo } from '../api/generated.ts';
import type { UserUnit } from '../game/session.ts';
import { MonsterAi, type AiTable } from './ai.ts';
import { applyPartyPassives, BattleSetupError, disableUnsupportedBurst, num, parseHits, parseLeaderSkill, validateBurst, type BurstDef, type Fighter, type LeaderPassive, type LeaderSkill } from './engine.ts';
import { resolveExtraPassives, type ExtraPassiveSkillRow } from './extra.ts';
import type { MissionWaves } from './protocol.ts';

export interface UnitMst { id: number; unit_name: string; element: number; damage_frame: string; drop_check_count: number; skill_id: number; leader_skill_id?: number; extra_skill_id?: number; extra_passive_skill_id?: number; category?: number; ai_id?: number }
interface SkillMst { id: number; skill_name: string; process_id: string; target_area: string; target_type?: string; damage_frame: string; element: number; drop_check_cnt?: number }
interface SkillLevelMst { skill_id: number; level_info: string }
interface LeaderSkillMst { leader_skill_id: number; process_id: string; process_param: string }
export type RosterUnit = UserUnit & Partial<Pick<UserUnitInfo, 'extra_passive_skill_id' | 'extra_passive_skill_id2' | 'equipitem_id' | 'equipitem_id2'>>;

/**
 * level_info "lv:cost:p1,p2,..@q1,..|lv:...": cost in gauge points, 100 per BC (§3). The cost is kept exact
 * (1550 points = 15.5 BC). Only an absent cost defaults (2000 points); a malformed one (non-numeric or <= 0)
 * throws a BattleSetupError. Blank params are 0; malformed params stay NaN so validateBurst() can reject the
 * burst if an implemented proc uses them (unimplemented procs carry non-numeric data in the real tables).
 */
export function levelEntry(levelInfo: string, lv: number) {
  const rows = levelInfo.split('|').map((r) => r.split(':'));
  const row = rows.find((r) => num(r[0]) === lv) ?? rows[0] ?? [];
  const rawCost = row[1] === undefined || row[1].trim() === '' ? 2000 : num(row[1]);
  if (!Number.isFinite(rawCost) || rawCost <= 0) throw new BattleSetupError(`skill level ${lv}: bad cost "${row[1]}"`);
  const params = (row[2] ?? '').split('@').map((g) => (g.trim() === '' ? [] : g.split(',').map((t) => (t.trim() === '' ? 0 : num(t)))));
  return { cost: rawCost / 100, params };
}

export interface SphereRow { id: number; sphere_type: number; item_type: number; skill_type: string; passive_skill_info: string }

/** An equipped sphere as a condition-free extra skill (skill type 2 skips the SBB-level gate). */
export function sphereSkill(item: SphereRow | undefined): ExtraPassiveSkillRow[] {
  if (!item || (Number(item.item_type) !== 3 && Number(item.item_type) !== 6) || !item.skill_type) return [];
  return [{ id: -item.id, skill_type: 2, term_param: String(item.skill_type).split('@').map(() => '').join('@'), process_id: String(item.skill_type), process_param: String(item.passive_skill_info ?? '') }];
}

/** Build fighters in deck order and apply the selected leader skill. The leader defaults to the first unit. */
export async function buildParty(units: readonly RosterUnit[], friend?: RosterUnit, keyPrefix = '',
  { includeSbb = false, leaderIndex = 0, extraPassives, deferPassives = false }: {
    includeSbb?: boolean; leaderIndex?: number; extraPassives?: (index: number) => LeaderPassive[]; deferPassives?: boolean;
  } = {}): Promise<Fighter[]> {
  const [umst, smst, slv, lsmst] = await Promise.all([
    loadTable<UnitMst>('F_UNIT_MST', 'UnitMst'),
    loadTable<SkillMst>('F_SKILL_MST', 'SkillMst'),
    loadTable<SkillLevelMst>('F_SKILL_LEVEL_MST', 'SkillLevelMst'),
    loadTable<LeaderSkillMst>('F_LEADER_SKILL_MST', 'LeaderSkillMst').catch(() => [] as LeaderSkillMst[]),
  ]);
  const U = new Map(umst.map((u) => [u.id, u]));
  const S = new Map(smst.map((s) => [s.id, s]));
  const L = new Map(slv.map((l) => [l.skill_id, l]));
  const own = units.slice(0, 5);
  const roster = friend ? [...own, friend] : own;
  const party: Fighter[] = roster.map((u, i) => {
    const isFriend = friend !== undefined && i === own.length;
    const m = U.get(u.unit_id);
    const hp = u.base_hp + u.add_hp + u.ext_hp;
    const skillId = Number(u.bb_id || m?.skill_id || 0);
    const s = S.get(skillId);
    const burst = s ? makeBurst(s, L.get(skillId)?.level_info ?? '', u.bb_lvl || 1, m?.element ?? 0, `unit ${u.unit_id}`) : undefined;
    const sbbId = Number(u.sbb_id);
    const extra = includeSbb && u.sbb_lvl > 0 ? S.get(sbbId) : undefined;
    const sbb = extra ? makeBurst(extra, L.get(sbbId)?.level_info ?? '', u.sbb_lvl, m?.element ?? 0, `unit ${u.unit_id}`) : undefined;
    if (sbb) sbb.tier = 'sbb';
    return {
      key: isFriend ? `${keyPrefix}p5` : `${keyPrefix}p${i}`, slot: isFriend ? 5 : undefined, side: 'player', unitId: u.unit_id, name: m?.unit_name ?? `Unit ${u.unit_id}`, element: m?.element ?? 0,
      maxHp: hp, hp, atk: u.base_atk + u.add_atk + u.ext_atk, def: u.base_def + u.add_def + u.ext_def, rec: u.base_rec + u.add_rec + u.ext_rec,
      hits: parseHits(m?.damage_frame), dropChecks: m?.drop_check_count ?? 1, bc: 0, burst, ...(sbb && { sbb }),
      buffs: { atk: 0, def: 0, rec: 0, crit: 0, turns: 0 },
    } satisfies Fighter;
  });
  const skillIds = roster.map(u => [u.extra_passive_skill_id || U.get(u.unit_id)?.extra_passive_skill_id, u.extra_passive_skill_id2]);
  const wearsSphere = roster.some(u => u.equipitem_id || u.equipitem_id2);
  if (wearsSphere || skillIds.some(ids => ids.some(id => (id ?? 0) > 0))) {
    const [rows, items] = await Promise.all([
      skillIds.some(ids => ids.some(id => (id ?? 0) > 0))
        ? loadTable<ExtraPassiveSkillRow>('F_EXTRA_PASSIVE_SKILL_MST', 'ExtraPassiveSkillMst') : [],
      wearsSphere ? loadTable<SphereRow>('F_ITEM_MST', 'ItemMst') : [],
    ]);
    const extras = new Map(rows.map(row => [row.id, row]));
    const kinds = new Map(items.map(item => [item.id, item.sphere_type]));
    const itemById = new Map(items.map(item => [item.id, item]));
    const sources = roster.map((u, i) => {
      const master = U.get(u.unit_id);
      const hasSbb = Number(u.sbb_id) > 0 || (master?.extra_skill_id ?? 0) > 0;
      const sphereIds = [u.equipitem_id ?? 0, u.equipitem_id2 ?? 0].filter(id => id > 0);
      return {
        category: master?.category, unitType: u.unit_type_id, sbbLevel: hasSbb ? u.sbb_lvl : 0,
        sphereIds, sphereTypes: sphereIds.flatMap(id => kinds.get(id) ?? []),
        // A sphere's effect is an extra-skill style process list ("id,target@..." + "params@...") with no condition.
        skills: [...skillIds[i]!.flatMap(id => extras.get(id ?? 0) ?? []), ...sphereIds.flatMap(id => sphereSkill(itemById.get(id)))],
      };
    });
    if (deferPassives) {
      for (const [i, source] of sources.entries()) party[i]!.extraPassiveSource = source;
    } else {
      const grants = resolveExtraPassives(sources);
      for (const [i, grant] of grants.entries()) if (grant.length) party[i]!.extraPassives = grant;
    }
  }
  if (extraPassives) {
    for (const [index, fighter] of party.entries()) {
      fighter.extraPassives = [...(fighter.extraPassives ?? []), ...extraPassives(index)];
    }
  }
  // The squad leader's skill and the friend leader's skill both apply; percentages add (§6).
  const skillOf = (u: UserUnit | undefined): LeaderSkill | undefined => {
    if (!u) return undefined;
    const id = Number(u.leader_skill_id || U.get(u.unit_id)?.leader_skill_id || 0);
    const row = lsmst.find((l) => l.leader_skill_id === id);
    return row ? parseLeaderSkill(row.process_id, row.process_param) : undefined;
  };
  if (deferPassives) {
    for (const [i, unit] of roster.entries()) {
      const skill = skillOf(unit);
      if (skill) party[i]!.leaderPassives = skill.passives ?? [skill];
    }
    return party;
  }
  const skills = [skillOf(own[leaderIndex]), skillOf(friend)].filter((x): x is LeaderSkill => x !== undefined);
  // Without a roster leader skill, Battle can still receive one explicitly and combine it with the extras.
  if (skills.length) applyPartyPassives(party, skills.flatMap(k => k.passives ?? [k]));
  return party;
}


/** One skill row + its level row as a BurstDef (player burst or monster skill); undefined when the data is unusable. */
export function makeBurst(s: SkillMst, levelInfo: string, level: number, fallbackElement: number, label: string): BurstDef | undefined {
  try {
    const lvl = levelEntry(levelInfo, level);
    const ids = String(s.process_id).split('@').map(Number);
    const dc = s.drop_check_cnt === undefined || s.drop_check_cnt === null ? undefined : num(s.drop_check_cnt);
    const areas = String(s.target_area).split('@');
    const types = String((s as { target_type?: string }).target_type ?? '').split('@');
    const frames = String(s.damage_frame ?? '').split('@');
    const burst: BurstDef = {
      id: s.id, name: s.skill_name, cost: lvl.cost,
      procs: ids.map((id, k) => ({
        id, params: lvl.params[k] ?? [],
        targetAll: areas[k] === '2', targetType: types[k] ? Number(types[k]) : undefined,
        hits: parseHits(frames[k]),
      })),
      hits: parseHits(frames[0]), targetAll: areas[0] === '2', element: s.element || fallbackElement,
      useCasterElement: !s.element,
      // An explicit 0 means the BB drops no BC (§3); only an absent value falls back to the unit's count.
      dropChecks: dc,
    };
    if (disableUnsupportedBurst(burst, label)) return undefined;
    validateBurst(burst, `${label} skill ${s.id}`);
    return burst;
  } catch (err) {
    if (!(err instanceof BattleSetupError)) throw err;
    // Malformed skill data: the unit fights without a burst rather than with NaN damage or a stuck gauge.
    console.warn(`battle setup: ${err.message}; burst disabled`);
    return undefined;
  }
}

/**
 * Give the monsters their AI and skills: `aiTable` is public/ai.json (scripts/gen_ai_table.py); a monster's
 * monster_skill_id is "skillId[:showName]@..." joining to the ordinary skill table (monster-only skill rows
 * arrive in MissionStart's battle_skills and are passed as `extraSkills`).
 */
export async function attachEnemyBehaviour(waves: Fighter[][], aiTable: AiTable, extraSkills: readonly SkillMst[] = []) {
  const [smst, slv] = await Promise.all([
    loadTable<SkillMst>('F_SKILL_MST', 'SkillMst'),
    loadTable<SkillLevelMst>('F_SKILL_LEVEL_MST', 'SkillLevelMst'),
  ]);
  const S = new Map([...smst, ...extraSkills].map((x) => [x.id, x]));
  const L = new Map(slv.map((l) => [l.skill_id, l]));
  for (const f of waves.flat()) {
    const meta = enemyMeta.get(f);
    if (!meta) continue;
    const rows = aiTable[String(meta.aiId)];
    if (rows) f.ai = new MonsterAi(rows);
    f.actRate = meta.actRate;
    const skills: BurstDef[] = [];
    for (const entry of meta.skills.split('@').filter(Boolean)) {
      const id = Number(entry.split(':')[0]);
      const s = S.get(id);
      const burst = s ? makeBurst(s, L.get(id)?.level_info ?? '', 1, f.element, `monster ${f.name}`) : undefined;
      // A slot that cannot be built stays as an inert placeholder so slot numbers keep matching the AI rows.
      skills.push(burst ?? { id, name: '', cost: 0, procs: [], hits: [], targetAll: false, element: f.element });
    }
    if (skills.length) f.skills = skills;
  }
}

const enemyMeta = new WeakMap<Fighter, { aiId: number; actRate: number; skills: string }>();

export function buildWaves(start: MissionWaves): Fighter[][] {
  const M = new Map(start.monsters.map((m) => [m.monster_id, m]));
  const coord = (v: string | undefined, fallback: number) => { const n = num(v); return Number.isFinite(n) ? n : fallback; };
  const actCount = (v: number | undefined, what: string, ids: string) => {
    if (v === undefined || v === null) return undefined;
    const n = num(v);
    if (!Number.isInteger(n) || n < 0) throw new BattleSetupError(`${ids}: bad ${what} ${String(v)}`);
    return n;
  };
  if (!start.groups.length) throw new BattleSetupError('MissionStart: the mission has no battle groups');
  const waves = [...start.groups].sort((a, b) => a.battle_order - b.battle_order).map((g, w) =>
    start.monsterGroups.filter((mg) => mg.battle_monster_group_id === g.battle_monster_group_id)
      .sort((a, b) => a.group_order - b.group_order)
      .map((mg, i) => {
        const m = M.get(mg.monster_id);
        const ids = `battle_monster_group ${mg.battle_monster_group_id} monster ${mg.monster_id}`;
        if (!m) throw new BattleSetupError(`${ids}: no monsters row in MissionStart`);
        const [px, py] = String(mg.position ?? '').split(':');
        const x = coord(px, 200), y = coord(py, 300);
        const minAct = actCount(m.min_act_count, 'min_act_count', ids) ?? 1;
        const maxAct = actCount(m.max_act_count, 'max_act_count', ids) ?? minAct;
        const hpDamageResist = num(m.damage_resist?.split(',')[0]);
        if (maxAct < minAct) throw new BattleSetupError(`${ids}: act count range ${minAct}..${maxAct}`);
        const fighter: Fighter = {
          key: `w${w}e${i}`, side: 'enemy', unitId: m.unit_id, name: m.base_name, element: m.element,
          maxHp: m.hp, hp: m.hp, atk: m.atk, def: m.def, rec: 0, hits: parseHits(m.damage_frame),
          ...(Number.isFinite(hpDamageResist) && { hpDamageResist }),
          dropChecks: m.drop_check_count, bc: 0, buffs: { atk: 0, def: 0, rec: 0, crit: 0, turns: 0 },
          ...(m.unit_id === 0 && m.anm_cgg && m.img_a ? { art: { cgg: m.anm_cgg, img: m.img_a, cgs: String(m.anm_cgg).replace(/^monster_cgg_/, '').replace(/\.csv$/, '') } } : {}),
          zel: m.max_zel_drop, karma: m.max_karma_drop,
          zelDrops: m.zel_drop_count ?? 1, karmaDrops: m.karma_drop_count ?? 1,
          minAct, maxAct,
          pos: { x, y },
        } satisfies Fighter;
        enemyMeta.set(fighter, { aiId: Number(m.ai_id ?? 0), actRate: Number(m.act_rate ?? 100), skills: String(m.monster_skill_id ?? '') });
        return fighter;
      }));
  if (!waves.some((w) => w.length)) throw new BattleSetupError('MissionStart: the mission has no monsters');
  return waves;
}
