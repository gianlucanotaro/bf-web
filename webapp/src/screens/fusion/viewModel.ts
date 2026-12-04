// Pure fusion rules (work/re/FUSION_SPEC.md). Mirrors the server's UnitMix.cpp: GameUtils::getMixGold
// for the price and the per-material exp formula, so the preview matches what the server grants.
import type { UnitExpPatternMst, UserUnitInfo } from '../../api/generated.ts';
import { expProgress } from '../unitdetail/viewModel.ts';

export const MAX_MATERIALS = 10;
const RARITY_BONUS = [0, 100, 200, 500, 1000, 1500, 3000, 5000, 10000];

export interface FusionMst {
  id: number; unit_name: string; rarity: number; element?: number; cost?: number; max_lv?: number;
  adjust_exp?: number; exp_pattern_id?: number;
}

/** getMixGold: sum((baseLv + matLv) * 100), a quarter when the base is at max level. */
export function mixPrice(baseLv: number, baseMaxLv: number | undefined, materialLevels: readonly number[]): number {
  let gold = 0;
  for (const lv of materialLevels) gold += (baseLv + lv) * 100;
  if (baseMaxLv !== undefined && baseLv >= baseMaxLv) gold *= 0.25;
  return Math.round(gold);
}

/** Exp one material hands over: total_exp/2.5 + cost*2 + adjust_exp + rarity bonus, x1.5 on the base's element. */
export function materialExp(
  material: Pick<UserUnitInfo, 'total_exp'>, mst: FusionMst | undefined, baseElement: number | undefined,
): number {
  let exp = material.total_exp / 2.5 + (mst?.cost ?? 1) * 2 + (mst?.adjust_exp ?? 0);
  const rarity = mst?.rarity ?? 1;
  if (rarity >= 1 && rarity <= 8) exp += RARITY_BONUS[rarity]!;
  if (baseElement && Number(mst?.element ?? 0) === baseElement) exp *= 1.5;
  return Math.trunc(exp);
}

export interface FusionPreview { price: number; gainedExp: number }

export function previewFusion(
  base: Readonly<UserUnitInfo>, baseMst: FusionMst | undefined,
  materials: readonly { unit: Readonly<UserUnitInfo>; mst: FusionMst | undefined }[],
): FusionPreview {
  const element = Number(baseMst?.element ?? base.element ?? 0);
  return {
    price: mixPrice(base.unit_lvl, baseMst?.max_lv, materials.map(m => m.unit.unit_lvl)),
    gainedExp: materials.reduce((sum, m) => sum + materialExp(m.unit, m.mst, element), 0),
  };
}

/** Exp still needed to level the base (0 at max level). */
export function restExp(pattern: readonly UnitExpPatternMst[], base: Readonly<UserUnitInfo>, baseMst: FusionMst | undefined): { next: number; ratio: number } {
  return expProgress(pattern, baseMst?.exp_pattern_id ?? 0, base.unit_lvl, baseMst?.max_lv ?? base.unit_lvl, base.total_exp);
}

/** A unit may be fed in unless it is the base, a favourite, or in any squad. */
export function canBeMaterial(userUnitId: string, baseId: string | null, favorites: ReadonlySet<string>, inSquad: ReadonlySet<string>): boolean {
  return userUnitId !== baseId && !favorites.has(userUnitId) && !inSquad.has(userUnitId);
}
