// Equip Sphere rules, mirrored from the server's ItemSphereEqp handler (and the client's ItemSphereSelectScene):
// a unit has one sphere slot and a second one only when it earned it from a Sphere Frog (frame2 !== -1);
// the same sphere / two spheres of one sphere_type cannot share a unit. A request segment is the unit's whole state:
// frame1:frame2:user_unit_id:item1:item2, with frame 0 meaning "pick a free copy" and -1 "no second slot".
import type { UserUnitInfo } from '../../api/generated.ts';

export interface SphereMst { id: number; name: string; thumbnail: string; item_type: number; sphere_type: number; description: string }
type UnitSlots = Pick<UserUnitInfo, 'user_unit_id' | 'equipitem_id' | 'equipitem_id2' | 'equipitem_frame_id' | 'equipitem_frame_id2'>;

export const isSphere = (m: Pick<SphereMst, 'item_type'> | undefined) => m !== undefined && (Number(m.item_type) === 3 || Number(m.item_type) === 6);
export const hasSecondSlot = (u: Pick<UnitSlots, 'equipitem_frame_id2'>) => u.equipitem_frame_id2 !== -1;

export interface Wearer { userUnitId: number; slot: 1 | 2 }

/** Which unit wears each sphere id (first wearer wins), from the units' two slots. */
export function wearers(units: readonly UnitSlots[]): Map<number, Wearer[]> {
  const out = new Map<number, Wearer[]>();
  for (const u of units) {
    for (const [slot, id] of [[1, u.equipitem_id], [2, u.equipitem_id2]] as const) {
      if (id > 0) out.set(id, [...(out.get(id) ?? []), { userUnitId: u.user_unit_id, slot }]);
    }
  }
  return out;
}

const segment = (u: UnitSlots, i1: number, f1: number, i2: number, f2: number) => `${f1}:${f2}:${u.user_unit_id}:${i1}:${i2}`;

/** Slot to put a new sphere into: an empty one first, else slot 1. */
export function targetSlot(u: UnitSlots): 1 | 2 {
  if (u.equipitem_id === 0) return 1;
  if (hasSecondSlot(u) && u.equipitem_id2 === 0) return 2;
  return 1;
}

export type EquipResult = { ok: true; packed: string } | { ok: false; reason: string };

/**
 * Equip `item` on `unit` (and take it off `from` when it is a copy another unit wears). Changed units each get one
 * segment carrying their full resulting state; unchanged slots keep their warehouse frame.
 */
export function equipSphere(unit: UnitSlots, item: number, mst: ReadonlyMap<number, SphereMst>, from?: UnitSlots & Wearer): EquipResult {
  const slot = targetSlot(unit);
  const other = slot === 1 ? unit.equipitem_id2 : unit.equipitem_id;
  if (other === item) return { ok: false, reason: 'This sphere is already equipped on that unit.' };
  const type = mst.get(item)?.sphere_type ?? 0;
  if (other && hasSecondSlot(unit) && type !== 0 && mst.get(other)?.sphere_type === type) {
    return { ok: false, reason: 'A unit cannot equip two spheres of the same type.' };
  }
  const keep1 = slot === 2 ? { i: unit.equipitem_id, f: unit.equipitem_frame_id } : { i: item, f: 0 };
  const keep2 = slot === 1 ? { i: unit.equipitem_id2, f: unit.equipitem_frame_id2 } : { i: item, f: 0 };
  const segs = [segment(unit, keep1.i, keep1.f, keep2.i, keep2.f)];
  if (from && from.user_unit_id !== unit.user_unit_id) {
    const s1 = from.slot === 1 ? { i: 0, f: 0 } : { i: from.equipitem_id, f: from.equipitem_frame_id };
    const s2 = from.slot === 2 ? { i: 0, f: 0 } : { i: from.equipitem_id2, f: from.equipitem_frame_id2 };
    segs.unshift(segment(from, s1.i, s1.f, s2.i, s2.f));
  }
  return { ok: true, packed: segs.join(',') };
}

export function unequipSphere(unit: UnitSlots, slot: 1 | 2): string {
  const s1 = slot === 1 ? { i: 0, f: 0 } : { i: unit.equipitem_id, f: unit.equipitem_frame_id };
  const s2 = slot === 2 ? { i: 0, f: hasSecondSlot(unit) ? 0 : -1 } : { i: unit.equipitem_id2, f: unit.equipitem_frame_id2 };
  return segment(unit, s1.i, s1.f, s2.i, s2.f);
}
