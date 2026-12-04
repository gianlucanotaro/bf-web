// Normal recipe evolution, matching UnitEvo.cpp and the warehouse snapshot.
import type { UnitEvoReq, UserTeamInfo, UserUnitInfo, UserWarehouseInfo } from '../../api/generated.ts';
import { canBeMaterial } from '../fusion/viewModel.ts';

const positions = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
type Position = typeof positions[number];

export type UnitEvoMst = {
  unit_id: number; evo_unit_id: number; zel: number; karma: number;
} & Partial<Record<`material_${Position}` | `material_${Position}_kind`, number>>;

interface RecipeSlot { kind: 'unit' | 'item'; id: number; need: number }

export function evolutionOptions(rows: readonly UnitEvoMst[], unitMstId: number): UnitEvoMst[] {
  return rows.filter(row => row.unit_id === unitMstId);
}

export function recipeSlots(row: UnitEvoMst): RecipeSlot[] {
  const slots: RecipeSlot[] = [];
  for (const position of positions) {
    const id = row[`material_${position}`];
    if (!id) continue;
    const kind = row[`material_${position}_kind`] === 2 ? 'item' : 'unit';
    const existing = slots.find(slot => slot.kind === kind && slot.id === id);
    if (existing) existing.need++;
    else slots.push({ kind, id, need: 1 });
  }
  return slots;
}

interface EvolutionInput {
  base: Readonly<UserUnitInfo>;
  row: UnitEvoMst;
  units: readonly UserUnitInfo[];
  warehouse: readonly UserWarehouseInfo[];
  favorites: ReadonlySet<string>;
  inSquad: ReadonlySet<string>;
  team: Readonly<UserTeamInfo> | null | undefined;
  unitMst: ReadonlyMap<number, { max_lv?: number }>;
}

export function planEvolution({ base, row, units, warehouse, favorites, inSquad, team, unitMst }: EvolutionInput) {
  const reasons: string[] = [];
  const maxLevel = unitMst.get(base.unit_id)?.max_lv;
  const levelOk = maxLevel !== undefined && base.unit_lvl >= maxLevel;
  if (!levelOk) reasons.push('The base unit must be at maximum level.');
  if (row.unit_id !== base.unit_id) reasons.push('This recipe requires a different base unit.');
  if (!units.some(unit => unit.user_unit_id === base.user_unit_id)) reasons.push('The base unit is missing.');
  if (!unitMst.has(row.evo_unit_id)) reasons.push('The target unit is missing from the master table.');

  const zelOk = team != null && Number(team.zel ?? 0) >= row.zel;
  const karmaOk = team != null && Number(team.karma ?? 0) >= row.karma;
  if (!zelOk) reasons.push(`Requires ${row.zel} Zel.`);
  if (!karmaOk) reasons.push(`Requires ${row.karma} Karma.`);

  // Worn spheres appear in the snapshot with quantity one, outside spendable stock.
  const worn = new Set(units.flatMap(unit => [unit.equipitem_frame_id, unit.equipitem_frame_id2]).filter(Boolean));
  const slots = recipeSlots(row).map(({ kind, id, need }) => {
    if (kind === 'unit') {
      const candidates = units.filter(unit => unit.unit_id === id && canBeMaterial(
        String(unit.user_unit_id), String(base.user_unit_id), favorites, inSquad,
      )).sort((a, b) => a.unit_lvl - b.unit_lvl || a.user_unit_id - b.user_unit_id);
      const selected = candidates.slice(0, need).map(unit => unit.user_unit_id);
      return { kind, id, need, have: candidates.length, candidates, selected } as const;
    }
    const candidates = warehouse.filter(item => item.item_id === id && item.item_num > 0 && !worn.has(item.instance_id));
    const selected: number[] = [];
    let have = 0;
    for (const item of candidates) {
      have += item.item_num;
      const take = Math.min(item.item_num, need - selected.length);
      for (let i = 0; i < take; i++) selected.push(item.instance_id);
    }
    return { kind, id, need, have, candidates, selected } as const;
  });
  for (const slot of slots) {
    if (slot.have < slot.need) reasons.push(`Need ${slot.need} of ${slot.kind} #${slot.id}, have ${slot.have}.`);
  }
  const materialUnitIds = slots.flatMap(slot => slot.kind === 'unit' ? slot.selected : []);
  return { base, row, slots, materialUnitIds, levelOk, canAfford: zelOk && karmaOk, possible: !reasons.length, reasons };
}

export function buildEvoRequest(plan: ReturnType<typeof planEvolution>): Omit<UnitEvoReq, 'loginInfo'> {
  if (!plan.possible) throw new Error(plan.reasons.join(' '));
  const base = { role: '1', user_unit_id: plan.base.user_unit_id };
  return {
    units: [base, ...plan.materialUnitIds.map(user_unit_id => ({ role: '2', user_unit_id }))],
    target: [{ target_mst_id: plan.row.evo_unit_id }],
    zel_cost_list: [{ cost: plan.row.zel }],
    elem_units: [{ ...base, material_kind: 1 }, ...plan.slots.flatMap(slot => slot.selected.map(id => ({
      role: '2', material_kind: slot.kind === 'item' ? 2 : 1, user_unit_id: id,
    })))],
  };
}
