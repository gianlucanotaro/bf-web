import type { UserUnitInfo } from '../../api/generated.ts';
import type { FusionMst } from './viewModel.ts';

export interface SpecialMst extends FusionMst {
  category?: number;
  kind?: number;
  skill_id?: number;
  burst_level_boost?: number;
  param_max?: string | readonly number[];
}
export interface FusionMaterial { unit: Readonly<UserUnitInfo>; mst: SpecialMst | undefined }
type Base = Readonly<UserUnitInfo>;
type Materials = readonly FusionMaterial[];
const stats = ['hp', 'atk', 'def', 'rec'] as const;
type Stat = typeof stats[number];

export type MaterialEffect =
  | { kind: 'typeChange'; targets: { unitType: number; weight: number }[]; resetLevel: 1; rainbowCrystals: 3 }
  | { kind: 'sphereSlot' }
  | { kind: 'impStat'; stat: Stat; amount: number }
  | { kind: 'spLimit' | 'spBonus'; amount: number }
  | { kind: 'burstLevels'; bb: number; sbb: number }
  /** Independent one-point rolls. maxGain is the shared remaining budget across rolls of this kind. */
  | { kind: 'burstChance' | 'spChance'; percent: number; maxGain: number };

const sphereFrog = 20302, omniFrog = 750003, burstQueen = 750004, omniEmperor = 750005;
const emperorSp = 5, emperorMinLevel = 3, emperorLimit = 130;
const maxBurstLevel = 10, burstChanceSameElement = 20, burstChanceOtherElement = 10;

// UnitMix.cpp: unitMix_impBonus, in HP/ATK/DEF/REC order.
const imps: ReadonlyMap<number, readonly number[]> = new Map([
  [40432, [50, 0, 0, 0]], [10452, [0, 20, 0, 0]], [20442, [0, 0, 20, 0]],
  [30432, [0, 0, 0, 20]], [50612, [150, 60, 60, 60]],
]);

function mystery(kind = 0) { return kind >= 10010 && kind <= 10016; }

export function validateMaterials(base: Base, baseMst: SpecialMst | undefined, materials: Materials): string[] {
  if (!base.user_unit_id) return ['UnitMix: no base unit'];
  const ids = new Set(materials.map(m => m.unit.user_unit_id));
  if (!ids.size || ids.has(0) || ids.has(base.user_unit_id) || ids.size !== materials.length)
    return ['Invalid fusion materials'];
  if (materials.some(m => m.unit.user_id !== base.user_id)) return ['Fusion material not owned'];
  if (materials.some(m => mystery(m.mst?.kind)) && (materials.length !== 1 || (baseMst?.max_lv ?? 0) <= 1))
    return ['Use one Mystery Frog on a levelable unit'];
  return [];
}

function sameCategory(base: SpecialMst | undefined, mat: SpecialMst | undefined) {
  return base?.category !== undefined && base.category === mat?.category;
}

// unitMix_materialSp / unitMix_isDoubleSphereTrigger. Only 20302 has the trigger in UnitExtMst.
function materialSp(mat: SpecialMst, copy: boolean, secondSlot: boolean) {
  const boost = mat.burst_level_boost ?? 0;
  let sp = 0;
  if (boost >= 1 && boost <= 4) sp = boost === 2 ? 2 : 1;
  if (boost > 4) sp = boost === 20 && mat.id === burstQueen ? 20 : 5;
  if (secondSlot && mat.id === sphereFrog) sp += 10;
  if (copy) sp += 5;
  if (mat.id === omniFrog) sp += 30;
  return sp;
}

function impEffects(base: Base, mst: SpecialMst | undefined, materials: Materials): MaterialEffect[] {
  // unitMix_impCaps and gme::omniImpBonus (shipped UnitEvoOmniMst cost bands and total stat_award).
  const caps = typeof mst?.param_max === 'string' ? mst.param_max.split(':').map(Number) : mst?.param_max;
  const step = [45, 47, 48, 50, 54, 60].includes(mst?.cost ?? 0) ? [0, 1, 3, 6][base.omni_level] ?? 0 : 0;
  const effects: MaterialEffect[] = [];
  stats.forEach((stat, i) => {
    const gain = materials.reduce((total, m) => total + (imps.get(m.unit.unit_id)?.[i] ?? 0), 0);
    const cap = (caps?.[i] ?? 0) + step * (i === 0 ? 150 : 60);
    const amount = cap > 0 ? Math.min(gain, cap - base[`ext_${stat}`]) : 0;
    if (amount) effects.push({ kind: 'impStat', stat, amount });
  });
  return effects;
}

export interface FusionRules {
  /** unitMix_skillMaxLevel and unitMix_levelFromExp. Defaults suit the shipped ladders and synced roster. */
  bbMax?: number;
  sbbMax?: number;
  levelFromExp?: number;
  spChancePct?: number;
  spChancePerStarPct?: number;
}

export function describeMaterialEffects(base: Base, baseMst: SpecialMst | undefined, materials: Materials, rules: FusionRules = {}): MaterialEffect[] {
  if (validateMaterials(base, baseMst, materials).length) return [];
  const effects = impEffects(base, baseMst, materials);
  const secondSlot = base.equipitem_frame_id2 !== -1;
  if (!secondSlot && materials.some(m => m.unit.unit_id === sphereFrog)) effects.push({ kind: 'sphereSlot' });

  let burst = 0, sp = 0, limitGain = 0;
  const burstRolls: number[] = [], spRolls: number[] = [];
  const eligible = !!baseMst && baseMst.rarity >= 8 && base.sbb_lvl === maxBurstLevel
    && (rules.levelFromExp ?? base.unit_lvl) === baseMst.max_lv;
  for (const { unit, mst } of materials) {
    const id = unit.unit_id, copy = sameCategory(baseMst, mst);
    const kind = mst?.kind ?? 0;
    if (mystery(kind)) {
      const targets = kind === 10010
        ? [1, 2, 3, 4, 5, 6].filter(t => t !== base.unit_type_id).map(t => ({ unitType: t, weight: t === 6 ? 0.25 : 1 }))
        : [{ unitType: kind - 10010, weight: 1 }];
      effects.push({ kind: 'typeChange', targets, resetLevel: 1, rainbowCrystals: 3 });
    }

    const boost = mst?.burst_level_boost ?? 0;
    if (boost > 0) burst += boost;
    else if (id === omniFrog || copy) burst++;
    else if ((mst?.skill_id ?? 0) > 0)
      burstRolls.push(baseMst?.element && baseMst.element === mst?.element ? burstChanceSameElement : burstChanceOtherElement);

    if (!eligible) continue;
    if (id === omniEmperor) {
      if (base.omni_level >= emperorMinLevel && base.fe_max_usable_bp + limitGain < emperorLimit) limitGain += emperorSp;
    } else if (mst) {
      sp += materialSp(mst, copy, secondSlot);
      // unitMix_isSpChance and Forge's default tuning.
      if (mst.kind === 0 && mst.skill_id && !copy) spRolls.push(Math.max(0, Math.min(100,
        (rules.spChancePct ?? 20) + (rules.spChancePerStarPct ?? 1) * Math.max(0, mst.rarity - 1))));
    }
  }

  if (base.bb_id && base.bb_id !== '0') {
    const bbMax = rules.bbMax ?? maxBurstLevel, sbbMax = rules.sbbMax ?? maxBurstLevel;
    const start = Math.max(1, Math.min(base.bb_lvl, bbMax));
    const bb = Math.min(bbMax, start + burst);
    const hasSbb = !!base.sbb_id && base.sbb_id !== '0';
    const sbb = hasSbb && bb === bbMax ? Math.min(sbbMax, Math.max(1, base.sbb_lvl) + burst - (bb - start)) : base.sbb_lvl;
    if (bb !== base.bb_lvl || sbb !== base.sbb_lvl)
      effects.push({ kind: 'burstLevels', bb: bb - base.bb_lvl, sbb: sbb - base.sbb_lvl });
    const room = bbMax - bb + (hasSbb ? Math.max(0, sbbMax - Math.max(1, sbb)) : 0);
    if (room > 0) for (const percent of burstRolls) effects.push({ kind: 'burstChance', percent, maxGain: room });
  }

  if (limitGain) effects.push({ kind: 'spLimit', amount: limitGain });
  const room = Math.max(0, base.fe_max_usable_bp - base.fe_used_bp - base.fe_bp);
  const certain = Math.min(sp, room);
  if (certain + limitGain > 0) effects.push({ kind: 'spBonus', amount: certain + limitGain });
  if (room > certain) for (const percent of spRolls) effects.push({ kind: 'spChance', percent, maxGain: room - certain });
  return effects;
}
