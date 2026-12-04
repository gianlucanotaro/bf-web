// Pure squad rules (work/re/SQUAD_SPEC.md). A deck is five slots by disp_order (party_unit0..4);
// member_type 0 is the leader, 1 a member. Deck type 1 is the normal party.
import type { UserPartyDeckInfo } from '../../api/generated.ts';

export const SLOTS = 5;
export const DECK_TYPE = 1;
export const LEADER = 0;
export const MEMBER = 1;

export interface Deck {
  num: number;
  /** user_unit_id per slot (index = disp_order), null when empty. */
  slots: (string | null)[];
  /** Slot index of the leader, -1 when the deck has none. */
  leader: number;
}

export function readDeck(rows: Iterable<Readonly<UserPartyDeckInfo>>, num: number): Deck {
  const slots: (string | null)[] = Array(SLOTS).fill(null);
  let leader = -1;
  for (const r of rows) {
    if (r.deck_type !== DECK_TYPE || r.deck_num !== num) continue;
    if (r.disp_order < 0 || r.disp_order >= SLOTS || !r.user_unit_id || r.user_unit_id === '0') continue;
    slots[r.disp_order] = String(r.user_unit_id);
    if (r.member_type === LEADER) leader = r.disp_order;
  }
  if (leader < 0 || !slots[leader]) leader = slots.findIndex(s => s !== null);
  return { num, slots, leader };
}

export function deckRows(deck: Deck): UserPartyDeckInfo[] {
  return deck.slots.flatMap((id, i) => id === null ? [] : [{
    user_unit_id: id, deck_type: DECK_TYPE, deck_num: deck.num, member_type: i === deck.leader ? LEADER : MEMBER, disp_order: i,
  }]);
}

/** Put a unit in a slot. A unit already in this deck swaps places with the slot's occupant. */
export function assign(deck: Deck, slot: number, userUnitId: string): Deck {
  const slots = [...deck.slots];
  const from = slots.indexOf(userUnitId);
  if (from === slot) return deck;
  const previous = slots[slot] ?? null;
  slots[slot] = userUnitId;
  if (from >= 0) slots[from] = previous;
  let leader = deck.leader;
  if (from >= 0 && leader === from) leader = slot;
  else if (from >= 0 && leader === slot) leader = from;
  if (leader < 0 || slots[leader] === null) leader = slot;
  return { ...deck, slots, leader };
}

/** The leader cannot be removed (PartyEditListScene2::setupRemoveUnitButton skips it). */
export function canRemove(deck: Deck, slot: number): boolean {
  return deck.slots[slot] !== null && slot !== deck.leader;
}

export function remove(deck: Deck, slot: number): Deck {
  if (!canRemove(deck, slot)) return deck;
  const slots = [...deck.slots];
  slots[slot] = null;
  return { ...deck, slots };
}

export function setLeader(deck: Deck, slot: number): Deck {
  return deck.slots[slot] === null ? deck : { ...deck, leader: slot };
}

export function deckCost(deck: Deck, costOf: (userUnitId: string) => number): number {
  return deck.slots.reduce((sum, id) => sum + (id === null ? 0 : costOf(id)), 0);
}

export type EditCheck = { ok: true; deck: Deck } | { ok: false; reason: 'cost' | 'leader' | 'empty' };

/** Whether a changed deck may be saved: it keeps a leader and stays within the cost cap. */
export function checkDeck(deck: Deck, costOf: (userUnitId: string) => number, cap: number): EditCheck {
  if (deck.slots.every(s => s === null)) return { ok: false, reason: 'empty' };
  if (deck.leader < 0 || deck.slots[deck.leader] === null) return { ok: false, reason: 'leader' };
  if (cap > 0 && deckCost(deck, costOf) > cap) return { ok: false, reason: 'cost' };
  return { ok: true, deck };
}

/** Deck pages wrap like the arrows in PartyEditTopScene2 (getNextDeckNum / getBeforeDeckNum). */
export function stepDeck(num: number, delta: number, count: number): number {
  return ((num + delta) % count + count) % count;
}

/** Cost cap: team deck_cost, else the level table row for the team level. */
export function costCap(team: { deck_cost?: number; level?: number }, levels: readonly { level: number; deck_cost: number }[]): number {
  if (team.deck_cost) return team.deck_cost;
  return levels.find(l => l.level === team.level)?.deck_cost ?? 0;
}

/** Change Position: exchange two slots (the leader stays with its unit). */
export function swapSlots(deck: Deck, a: number, b: number): Deck {
  if (a === b) return deck;
  const slots = [...deck.slots];
  [slots[a], slots[b]] = [slots[b] ?? null, slots[a] ?? null];
  const leader = deck.leader === a ? b : deck.leader === b ? a : deck.leader;
  return { ...deck, slots, leader };
}
